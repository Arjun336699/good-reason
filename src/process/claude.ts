import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type {
  BetaContentBlock,
  BetaMessage,
  BetaMessageParam,
  BetaToolUnion,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";
import type { z } from "zod";
import { type Cost, costOf, NOTHING, plus } from "./cost";
import { completeItems } from "./partial-json";
import { plainText } from "./rules/text";

/**
 * The only file that talks to Claude. Every AI step asks one question and gets back JSON
 * that fits its schema, plus the pages Claude opened on the way. Those pages are what
 * lets plain code check a quote afterwards.
 */

/** A redirect can make `url` another address than the one Claude asked for. */
export type Page = {
  url: string;
  askedFor: string;
  title: string | null;
  text: string;
};
export type Hit = { url: string; title: string; age: string | null };

export type Activity =
  | { kind: "search"; query: string }
  | { kind: "searched"; query: string; hits: Hit[]; problem: string | null }
  | { kind: "page"; page: Page }
  | { kind: "page_failed"; url: string; problem: string };

type Question<Schema extends z.ZodType> = {
  system: string;
  prompt: string;
  schema: Schema;
  effort: "low" | "medium" | "high";
  /** How often Claude may search and open pages. Leave out for a question it can answer alone. */
  web?: { searches: number; pages: number };
  /**
   * Called with each finished item of this top-level list while the answer is still coming
   * in. A second version of the answer starts again at index 0.
   */
  list?: { key: string; onItem: (item: unknown, index: number) => void };
  onActivity?: (activity: Activity) => void;
  signal?: AbortSignal;
};

export type Answer<T> = {
  value: T;
  pages: Page[];
  hits: Hit[];
  cost: Cost;
};

/** A problem the rep should read, in plain words. */
export class ClaudeProblem extends Error {
  constructor(
    message: string,
    readonly cost = NOTHING,
    readonly worthRetrying = false,
  ) {
    super(message);
    this.name = "ClaudeProblem";
  }
}

export const model = () => process.env.CLAUDE_MODEL || "claude-opus-5-6";
export const hasKey = () => Boolean(process.env.ANTHROPIC_API_KEY);

/** Thinking counts too, and so does everything Claude writes between searches. */
const MAX_TOKENS = 32_000;
const TOKENS_PER_PAGE = 9_000;
const TIMEOUT_MS = 170_000;
/** Claude pauses long searches. Each pause is resumed, up to this many times. */
const MAX_PAUSES = 5;

let client: Anthropic | undefined;

export async function ask<Schema extends z.ZodType>(
  question: Question<Schema>,
): Promise<Answer<z.infer<Schema>>> {
  let spent = NOTHING;
  // The rare answer that never fits the schema, or runs out of room, is worth one more try.
  for (let attempt = 1; ; attempt++) {
    const answer = await askOnce(question);
    spent = plus(spent, answer.cost);
    if (answer.value !== undefined) {
      return { ...answer, value: answer.value, cost: spent };
    }
    if (attempt === 2) {
      throw new ClaudeProblem(
        "Claude's answer came back incomplete twice.",
        spent,
        true,
      );
    }
  }
}

async function askOnce<Schema extends z.ZodType>(
  question: Question<Schema>,
): Promise<
  Omit<Answer<z.infer<Schema>>, "value"> & { value?: z.infer<Schema> }
> {
  client ??= new Anthropic({ maxRetries: 3, timeout: TIMEOUT_MS });

  const pages: Page[] = [];
  const hits: Hit[] = [];
  /** What each search or page was asked for, by its id. Results may come after a pause. */
  const asked = new Map<string, string>();
  const messages: BetaMessageParam[] = [
    { role: "user", content: question.prompt },
  ];
  let cost = NOTHING;
  let container: string | undefined;

  try {
    for (let pauses = 0; pauses <= MAX_PAUSES; pauses++) {
      const stream = client.beta.messages.stream(
        {
          model: model(),
          max_tokens: MAX_TOKENS,
          system: question.system,
          messages,
          output_config: {
            effort: question.effort,
            // Only the schema: the helper's own parser would trip over notes between searches.
            format: {
              type: "json_schema",
              schema: betaZodOutputFormat(question.schema).schema,
            },
          },
          ...(question.web && {
            tools: webTools(question.web),
            cache_control: { type: "ephemeral" },
          }),
          ...(container && { container }),
          // If a safety check stops Opus, another Claude model answers instead.
          fallbacks: "default",
          betas: ["server-side-fallback-2026-07-01"],
        },
        { signal: question.signal },
      );

      stream.on("contentBlock", (block) =>
        report(block, asked, pages, hits, question.onActivity),
      );
      if (question.list) {
        const { key, onItem } = question.list;
        let sent = 0;
        stream.on("text", (added, soFar) => {
          // Claude may write a first version before its last search. A new text starts over.
          if (soFar === added) sent = 0;
          const items = completeItems(soFar, key);
          for (; sent < items.length; sent++) onItem(items[sent], sent);
        });
      }

      const message = await stream.finalMessage();
      cost = plus(cost, costOf(message.model, message.usage));

      if (message.stop_reason === "pause_turn") {
        messages.push({ role: "assistant", content: message.content });
        container = message.container?.id;
        continue;
      }
      if (message.stop_reason === "refusal") {
        throw new ClaudeProblem(
          "Claude declined to research this prospect.",
          cost,
        );
      }
      const value =
        message.stop_reason === "end_turn"
          ? readAnswer(message, question.schema)
          : undefined;
      return { value, pages, hits, cost };
    }
    return { pages, hits, cost };
  } catch (error) {
    throw explain(error, cost);
  }
}

function webTools(limits: {
  searches: number;
  pages: number;
}): BetaToolUnion[] {
  return [
    {
      type: "web_search_20260318",
      name: "web_search",
      max_uses: limits.searches,
      // "direct" keeps each search and page visible, so the live view can show them.
      allowed_callers: ["direct"],
    },
    {
      type: "web_fetch_20260318",
      name: "web_fetch",
      // A page that doesn't open counts too, so there is room for a few of those.
      max_uses: limits.pages + 2,
      max_content_tokens: TOKENS_PER_PAGE,
      allowed_callers: ["direct"],
      // A page can't send Claude to an address of its choosing: only links from the rep
      // and from search results may be opened.
      url_sources: {
        user_input: { type: "all" },
        server_tool_results: {
          type: "only",
          tools: [{ type: "tool_reference", name: "web_search" }],
        },
      },
    },
  ];
}

/** Why a search or a page didn't work, by the code that the API gives. */
const PROBLEMS: Record<string, string> = {
  max_uses_exceeded: "Reached the limit for this step",
  too_many_requests: "Too many requests",
  url_not_accessible: "The site didn't let us in",
  url_not_allowed: "The site doesn't allow this",
  url_not_in_prior_context: "The address didn't come from a search",
  url_too_long: "The address is too long",
  unsupported_content_type: "Not a page we can read",
  content_too_large: "The page is too big",
};

function report(
  block: BetaContentBlock,
  asked: Map<string, string>,
  pages: Page[],
  hits: Hit[],
  tell: Question<z.ZodType>["onActivity"],
) {
  if (block.type === "server_tool_use") {
    const input = block.input as { query?: string; url?: string };
    asked.set(block.id, input.query ?? input.url ?? "");
    if (block.name === "web_search" && input.query) {
      tell?.({ kind: "search", query: input.query });
    }
  } else if (block.type === "web_search_tool_result") {
    const query = asked.get(block.tool_use_id) ?? "";
    const { content } = block;
    if (!Array.isArray(content)) {
      const problem = PROBLEMS[content.error_code] ?? "The search didn't work";
      tell?.({ kind: "searched", query, hits: [], problem });
      return;
    }
    const found = content.map(({ url, title, page_age }) => ({
      url,
      title,
      age: page_age,
    }));
    hits.push(...found);
    tell?.({ kind: "searched", query, hits: found, problem: null });
  } else if (block.type === "web_fetch_tool_result") {
    const askedFor = asked.get(block.tool_use_id) ?? "";
    const { content } = block;
    if (content.type === "web_fetch_tool_result_error") {
      const problem = PROBLEMS[content.error_code] ?? "The page didn't open";
      tell?.({ kind: "page_failed", url: askedFor, problem });
      return;
    }
    const { source, title } = content.content;
    if (source.type !== "text") {
      tell?.({
        kind: "page_failed",
        url: content.url,
        problem: "A PDF, so its words can't be checked",
      });
      return;
    }
    const text = plainText(source.data);
    const page = { url: content.url, askedFor, title, text };
    pages.push(page);
    tell?.({ kind: "page", page });
  }
}

/** The JSON is in the last text block. Notes between searches come before it. */
function readAnswer<Schema extends z.ZodType>(
  message: BetaMessage,
  schema: Schema,
): z.infer<Schema> | undefined {
  const text = message.content.findLast((block) => block.type === "text")?.text;
  if (!text) return undefined;
  try {
    return schema.safeParse(JSON.parse(text)).data;
  } catch {
    return undefined;
  }
}

/**
 * What a rep should read when no answer comes. This goes by the kind of error, not only by
 * its HTTP status, because an answer that is already coming in can still break off.
 */
function explain(error: unknown, cost: Cost): Error {
  const problem = (text: string, worthRetrying = false) =>
    new ClaudeProblem(text, cost, worthRetrying);

  if (error instanceof ClaudeProblem) return error;
  if (error instanceof Anthropic.APIUserAbortError) return error;
  if (error instanceof Anthropic.APIConnectionError) {
    return problem("The connection to Claude dropped.", true);
  }
  if (error instanceof Anthropic.APIError) {
    const { status, type, message } = error;
    if (type === "authentication_error" || status === 401) {
      return problem("The Claude API key isn't valid.");
    }
    if (type === "billing_error" || /credit balance/i.test(message)) {
      return problem("The Claude account is out of credit.");
    }
    if (/usage limits|spend limit/i.test(message)) {
      return problem("The Claude account has reached its spending limit.");
    }
    if (/web (search|fetch).*not enabled/i.test(message)) {
      return problem(
        "Web search is switched off in the Claude Console, under Capabilities.",
      );
    }
    if (type === "rate_limit_error" || status === 429) {
      return problem(
        "The Claude account has used up its limit for this minute.",
        true,
      );
    }
    if (BUSY.has(type ?? "") || (status ?? 0) >= 500) {
      return problem("Claude is busy right now.", true);
    }
    console.error("Claude request failed", status, message);
    return problem("Claude didn't accept the request.");
  }
  if (error instanceof Anthropic.AnthropicError) {
    console.error("Claude stream failed", error.message);
    return problem("The connection to Claude dropped.", true);
  }
  return error instanceof Error ? error : new Error(String(error));
}

const BUSY = new Set(["overloaded_error", "api_error", "timeout_error"]);
