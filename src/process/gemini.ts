import {
  ContinuationInterruptedError,
  GoogleGenAI,
  type Interactions,
} from "@google/genai";
import { EnvHttpProxyAgent } from "undici";
import { z } from "zod";
import { type Cost, costOf, costOfSearches, NOTHING, plus } from "./cost";
import { completeItems } from "./partial-json";
import { pageKey } from "./rules/text";
import type { EventBody } from "./types";

/**
 * The only file that talks to Gemini. Every AI step asks one question and gets back JSON
 * that fits its schema. Searches run and pages open on Google's side. What comes back from
 * that is which searches worked and which pages opened, and never what they said.
 */

export type Activity = Extract<
  EventBody,
  { kind: "search" | "searched" | "suggestions" | "page" }
>;

/** Names the site of a page. Google's links to what it found don't show where they lead. */
export const onSite =
  (site: string | undefined, tell: (activity: Activity) => void) =>
  (activity: Activity): void =>
    tell(activity.kind === "page" ? { ...activity, site } : activity);

type Question<Schema extends z.ZodType> = {
  system: string;
  prompt: string;
  schema: Schema;
  effort: "low" | "medium" | "high";
  /**
   * What it may use besides its own head: Google's search, or one page and no other. Leave
   * out for a question it can answer alone.
   */
  web?: "search" | { page: string };
  /**
   * Called with each finished item of the answer's lists while the rest is still coming in.
   * A second version of the answer starts again at index 0.
   */
  onItem?: (item: unknown, index: number) => void;
  onActivity?: (activity: Activity) => void;
  /** Called with what went wrong, right before it asks once more. */
  onRetry?: (why: string) => void;
  /** How many silences it sits out before it gives up. */
  patience?: number;
  signal?: AbortSignal;
};

export type Answer<T> = {
  value: T;
  /** The searches that worked, and the addresses of the pages that opened. */
  searched: string[];
  opened: string[];
  cost: Cost;
};

/** A problem the rep should read, in plain words. */
export class GeminiProblem extends Error {
  /** What was spent until it came up. */
  cost = NOTHING;
  constructor(
    message: string,
    /** "Nothing" when it's about the account, and someone has to look after that first. */
    readonly mayWork:
      | "another_try"
      | "another_question"
      | "nothing" = "nothing",
  ) {
    super(message);
    this.name = "GeminiProblem";
  }
}

/** True when only this question got no answer. The account is fine, so others may go on. */
export const isAboutOneQuestion = (error: unknown): boolean =>
  error instanceof GeminiProblem && error.mayWork !== "nothing";

export const model = () => process.env.GEMINI_MODEL || "gemini-3.1-flash-lite";
export const hasKey = () => Boolean(process.env.GEMINI_API_KEY);

const TOOLS = {
  /** Search with Google. Only extracts of the pages come back. */
  search: [{ type: "google_search" }],
  /** Opens pages by their address, and that can be any address. */
  page: [{ type: "url_context" }],
} satisfies Record<string, Interactions.Tool[]>;

/** Thinking counts too. */
const MAX_TOKENS = 32_000;
/**
 * The most that one question may take, with every try. Together with HAND_OVER_AFTER_MS
 * this stays under the five minutes a server gets.
 */
const TIMEOUT_MS = 140_000;
/**
 * Depending on the hour, one call in ten or one in three goes silent, and the same question
 * gets an answer in seconds when it is asked again. Hardly any of the others makes anybody
 * wait 5 seconds for its next sign of life. So after a silence the question goes out once
 * more, next to what is still open, and the first answer counts. The last silence is the one
 * that ends it. Searches are what costs money, so a question without any goes out again sooner.
 */
const SILENCE_MS = {
  search: [5_000, 6_000, 10_000, 30_000],
  other: [3_000, 4_000, 5_000, 30_000],
};
/** After half an answer, a dropped connection or a busy moment. */
const RETRY_AFTER_MS = [1_500, 5_000];

/** A connection for each question, so that one that hangs can't hold up the others. */
const dispatcher = new EnvHttpProxyAgent({ allowH2: false, pipelining: 0 });

let client: GoogleGenAI | undefined;
const connect = () =>
  new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      // Node's fetch takes a dispatcher. The types only know the browser's.
      fetch: (input, init) =>
        fetch(input, { ...init, dispatcher } as RequestInit),
    },
  });

/**
 * Asks until there is an answer. Silence, half an answer or a dropped connection is worth
 * another try. A wrong key isn't.
 */
export function ask<Schema extends z.ZodType>(
  question: Question<Schema>,
): Promise<Answer<z.infer<Schema>>> {
  const isSearch = question.web === "search";
  const silenceMs = isSearch ? SILENCE_MS.search : SILENCE_MS.other;
  const { patience = silenceMs.length, onRetry, signal } = question;
  const over = new AbortController();
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  // Given a signal, the library forgets its own timeout. So every limit is a signal.
  const limits = [over.signal, timeout, ...(signal ? [signal] : [])];
  const costs: Cost[] = [];
  const show = furthestOf(question.onItem);
  let open = 0;
  let silences = 0;
  let failures = 0;
  let next: NodeJS.Timeout | undefined;

  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(next);
      over.abort();
      return costs.reduce(plus, NOTHING);
    };
    const giveUp = (error: unknown) => {
      const cost = stop();
      if (error instanceof GeminiProblem) error.cost = cost;
      reject(error);
    };
    /** Every sign of life, from any of the tries, starts the clock afresh. */
    const listen = () => {
      clearTimeout(next);
      next = setTimeout(() => {
        const why = "Gemini went silent.";
        if (++silences === patience) {
          return giveUp(new GeminiProblem(why, "another_question"));
        }
        // After 3 seconds it only makes sure, and that isn't worth telling.
        if (isSearch || silences > 1) onRetry?.(why);
        send();
      }, silenceMs[silences]);
    };
    const send = () => {
      const number = costs.push(NOTHING) - 1;
      open++;
      listen();
      askOnce(question, {
        signal: AbortSignal.any(limits),
        onSign: listen,
        onCost: (cost) => {
          costs[number] = cost;
        },
        onItems: (items) => show(number, items),
      }).then(
        (answer) => resolve({ ...answer, cost: stop() }),
        (error) => {
          open--;
          if (over.signal.aborted) return;
          if (timeout.aborted) {
            const why = "Gemini takes too long right now.";
            return giveUp(new GeminiProblem(why, "another_question"));
          }
          const again =
            error instanceof GeminiProblem && error.mayWork === "another_try";
          if (!again) return giveUp(error);
          // Another try is still at it.
          if (open > 0) return;
          const wait = RETRY_AFTER_MS[failures++];
          if (wait === undefined) return giveUp(error);
          onRetry?.(error.message);
          clearTimeout(next);
          next = setTimeout(send, wait);
        },
      );
    };
    send();
  });
}

/** Two answers can come in side by side. Only the one that is further along is passed on. */
function furthestOf(onItem: Question<z.ZodType>["onItem"] = () => {}) {
  let ahead = 0;
  let shown = 0;
  return (number: number, items: unknown[]) => {
    if (number !== ahead) {
      if (items.length <= shown) return;
      ahead = number;
      shown = 0;
    }
    for (; shown < items.length; shown++) onItem(items[shown], shown);
    shown = items.length;
  };
}

type Try = {
  signal: AbortSignal;
  onSign: () => void;
  /** Called with what this try has cost so far. */
  onCost: (cost: Cost) => void;
  /** Called with every finished item so far, also when the answer starts afresh. */
  onItems: (items: unknown[]) => void;
};

async function askOnce<Schema extends z.ZodType>(
  { system, prompt, schema, effort, web, onActivity }: Question<Schema>,
  { signal, onSign, onCost, onItems }: Try,
): Promise<Omit<Answer<z.infer<Schema>>, "cost">> {
  client ??= connect();

  const searched: string[] = [];
  const opened: string[] = [];
  /** What it is doing right now, by position. Each step comes in pieces. */
  const steps = new Map<number, Interactions.Step>();
  /** What each search was for, by its id. */
  const queries = new Map<string, string[]>();
  let cost = NOTHING;
  let text = "";
  let status: string | undefined;

  try {
    const events = await client.interactions.create(
      {
        model: model(),
        system_instruction: system,
        input: prompt,
        tools: web && TOOLS[web === "search" ? web : "page"],
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: z.toJSONSchema(schema),
        },
        generation_config: {
          thinking_level: effort,
          max_output_tokens: MAX_TOKENS,
        },
        stream: true,
        // Google would otherwise keep the question and the answer.
        store: false,
      },
      { signal },
    );

    for await (const event of events) {
      signal.throwIfAborted();
      onSign();
      switch (event.event_type) {
        case "step.start":
          steps.set(event.index, event.step);
          // What it wrote before it looked something up was a first version.
          if (!["model_output", "thought"].includes(event.step.type)) {
            text = "";
            onItems([]);
          }
          break;
        case "step.delta":
          if (event.delta.type === "text") {
            text += event.delta.text;
            onItems(completeItems(text));
          } else {
            Object.assign(steps.get(event.index) ?? {}, event.delta);
          }
          break;
        case "step.stop": {
          const step = steps.get(event.index);
          const isPage = step?.type === "url_context_result";
          if (isPage) holdTo(web, step, opened);
          report(step, queries, searched, opened, onActivity);
          // Nobody says what a call cost that breaks off. Its searches are most of it.
          if (cost === NOTHING) {
            onCost(costOfSearches([...queries.values()].flat().length));
          }
          if (isPage && opened.length === 0) {
            const why = "The page didn't open.";
            throw new GeminiProblem(why, "another_question");
          }
          break;
        }
        case "interaction.completed": {
          const { interaction } = event;
          status = interaction.status;
          cost = plus(
            cost,
            costOf(interaction.model ?? model(), interaction.usage ?? {}),
          );
          onCost(cost);
          break;
        }
        case "error":
          throw new StreamError(event.error);
      }
    }
    if (status === undefined) throw new StreamError();
    if (status === "failed") throw new StreamError({ code: "api_error" });
  } catch (error) {
    // Google stops an answer that comes too close to published text, and quotes can.
    if (!(error instanceof StreamError) || error.code !== "recitation") {
      throw explain(error);
    }
  }
  const value = status === "completed" ? readAnswer(text, schema) : undefined;
  if (value === undefined) {
    throw new GeminiProblem(
      "Gemini's answers came back incomplete.",
      "another_try",
    );
  }
  return { value, searched, opened };
}

/** Why a page didn't open, by the status that the API gives. */
const PAGE_PROBLEMS: Record<string, string> = {
  error: "The page didn't open",
  paywall: "The page is behind a paywall",
  unsafe: "Google's safety check stopped the page",
};

function report(
  step: Interactions.Step | undefined,
  queries: Map<string, string[]>,
  searched: string[],
  opened: string[],
  tell: Question<z.ZodType>["onActivity"],
) {
  if (step?.type === "google_search_call") {
    const asked = step.arguments.queries ?? [];
    queries.set(step.id, asked);
    for (const query of asked) tell?.({ kind: "search", query });
  } else if (step?.type === "google_search_result") {
    const problem = step.is_error ? "The search didn't work" : null;
    for (const query of queries.get(step.call_id) ?? []) {
      if (!problem) searched.push(query);
      tell?.({ kind: "searched", query, problem });
    }
    for (const { search_suggestions: html } of step.result ?? []) {
      if (html) tell?.({ kind: "suggestions", html });
    }
  } else if (step?.type === "url_context_result") {
    for (const { url, status = "error" } of step.result ?? []) {
      if (!url) continue;
      const problem =
        status === "success"
          ? null
          : (PAGE_PROBLEMS[status] ?? PAGE_PROBLEMS.error);
      if (!problem) opened.push(url);
      tell?.({ kind: "page", url, problem });
    }
  }
}

/**
 * A small model now and then opens an address that it makes up. It does so in place of the
 * page it was asked about, or because that page doesn't have enough for it. Nothing it finds
 * there counts, so this try is over.
 */
function holdTo(
  web: Question<z.ZodType>["web"],
  { result = [] }: Partial<Interactions.URLContextResultStep>,
  opened: string[],
) {
  if (typeof web !== "object") return;
  const { page } = web;
  if (result.every(({ url = page }) => pageKey(url) === pageKey(page))) return;
  throw new GeminiProblem(
    "Gemini went to another page.",
    // Once it has read the page, asking again would only end the same way.
    opened.length > 0 ? "another_question" : "another_try",
  );
}

function readAnswer<Schema extends z.ZodType>(
  text: string,
  schema: Schema,
): z.infer<Schema> | undefined {
  try {
    return schema.safeParse(JSON.parse(text)).data;
  } catch {
    return undefined;
  }
}

/** The answer had begun, and then the API said what went wrong, or nothing more at all. */
class StreamError extends Error {
  readonly status = undefined;
  readonly code: string | undefined;
  readonly body: string;
  constructor(error: { code?: string; message?: string } = {}) {
    super(error.message);
    this.code = error.code;
    this.body = JSON.stringify(error);
  }
}

/**
 * What a rep should read when no answer comes. Google puts the cause in the HTTP status, in
 * a code or only in a sentence, so this looks at all three.
 */
function explain(thrown: unknown): Error {
  const problem = (...about: ConstructorParameters<typeof GeminiProblem>) =>
    new GeminiProblem(...about);

  const error =
    thrown instanceof ContinuationInterruptedError ? thrown.cause : thrown;
  if (!(error instanceof Error)) return new Error(String(error));
  // The rep stopped the run, or this isn't about the API at all.
  if (error.name === "APIUserAbortError" || !isFromApi(error)) return error;

  const { status = 0, body = "" } = error;
  const says = (words: RegExp) => words.test(body);

  if (status === 401 || says(/API_KEY_INVALID|"authentication"/)) {
    return problem("The Gemini API key isn't valid.");
  }
  if (status === 402 || says(/payment_required/)) {
    return problem("The Gemini account is out of credit.");
  }
  if (says(/free.?tier|limit: 0\b|failed_precondition/i)) {
    return problem(
      "This Gemini key can't search the web. That needs billing, which is set up in Google AI Studio.",
    );
  }
  if (says(/quota_exceeded|per ?day/i)) {
    return problem("The Gemini account has used up its limit for today.");
  }
  if (status === 429 || says(/rate_limit_exceeded|too_many_requests/)) {
    return problem(
      "The Gemini account has used up its limit for this minute.",
      "another_try",
    );
  }
  if (says(/safety|prohibited_content|blocklist|content_blocked|spii/i)) {
    return problem("Gemini declined to answer.", "another_question");
  }
  if (status >= 500 || says(/api_error|unavailable|deadline|timeout/i)) {
    return problem("Gemini is busy right now.", "another_try");
  }
  if (status === 0 && !says(/"code"/)) {
    return problem("The connection to Gemini dropped.", "another_try");
  }
  console.error("Gemini request failed", status, body);
  if (status === 403) {
    return problem("This Gemini key isn't allowed to do this.");
  }
  if (status === 404) {
    return problem(`There is no Gemini model called ${model()}.`);
  }
  // Often it is about the page that the question names, and the next one is fine.
  return problem("Gemini didn't accept the request.", "another_question");
}

/** The library doesn't export its own errors. This is what they have in common. */
function isFromApi(
  error: Error,
): error is Error & { status?: number; body?: string } {
  return "status" in error || error.name.startsWith("Continuation");
}
