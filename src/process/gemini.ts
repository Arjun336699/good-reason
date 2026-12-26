import {
  ContinuationInterruptedError,
  GoogleGenAI,
  type Interactions,
} from "@google/genai";
import { EnvHttpProxyAgent } from "undici";
import { z } from "zod";
import { type Cost, costOf, costOfSearches, NOTHING, plus } from "./cost";
import { completeItems } from "./partial-json";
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

type Question<Schema extends z.ZodType> = {
  system: string;
  prompt: string;
  schema: Schema;
  effort: "low" | "medium" | "high";
  /** What it may use besides its own head. Leave out for a question it can answer alone. */
  web?: keyof typeof TOOLS;
  /**
   * Called with each finished item of this top-level list while the answer is still coming
   * in. A second version of the answer starts again at index 0.
   */
  list?: { key: string; onItem: (item: unknown, index: number) => void };
  onActivity?: (activity: Activity) => void;
  /** Called with what went wrong, right before it asks once more. */
  onRetry?: (why: string) => void;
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
  constructor(
    message: string,
    /** What was spent until it came up. */
    public cost = NOTHING,
    readonly worthRetrying = false,
  ) {
    super(message);
    this.name = "GeminiProblem";
  }
}

/** Gemini can't or won't answer this one question. The next one may work. */
export class Unanswered extends GeminiProblem {}

export const model = () => process.env.GEMINI_MODEL || "gemini-3.1-flash-lite";
export const hasKey = () => Boolean(process.env.GEMINI_API_KEY);

const TOOLS = {
  /** Search with Google. Only extracts of the pages come back. */
  search: [{ type: "google_search" }],
  /** Open the page that the question names. */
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
 * About one call in twenty goes silent, and the same question gets an answer in seconds
 * when it is asked again. So this is how long each try waits for the next sign of life.
 */
const SILENCE_MS = [25_000, 40_000, 50_000];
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

/** A dropped connection or half an answer is worth another try. A wrong key isn't. */
export async function ask<Schema extends z.ZodType>(
  question: Question<Schema>,
): Promise<Answer<z.infer<Schema>>> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  let spent = NOTHING;
  for (let attempt = 0; ; attempt++) {
    try {
      const answer = await askOnce(question, SILENCE_MS[attempt], timeout);
      return { ...answer, cost: plus(spent, answer.cost) };
    } catch (error) {
      if (!(error instanceof GeminiProblem)) throw error;
      spent = plus(spent, error.cost);
      error.cost = spent;
      const wait = RETRY_AFTER_MS[attempt];
      if (!error.worthRetrying || wait === undefined) throw error;
      question.onRetry?.(error.message);
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
}

async function askOnce<Schema extends z.ZodType>(
  {
    system,
    prompt,
    schema,
    effort,
    web,
    list,
    onActivity,
    signal,
  }: Question<Schema>,
  silenceMs: number,
  timeout: AbortSignal,
): Promise<Answer<z.infer<Schema>>> {
  client ??= connect();

  const searched: string[] = [];
  const opened: string[] = [];
  /** What it is doing right now, by position. Each step comes in pieces. */
  const steps = new Map<number, Interactions.Step>();
  /** What each search was for, by its id. */
  const queries = new Map<string, string[]>();
  let cost = NOTHING;
  let text = "";
  let sent = 0;
  let status: string | undefined;

  const silence = new AbortController();
  let waiting: NodeJS.Timeout | undefined;
  const listen = () => {
    clearTimeout(waiting);
    waiting = setTimeout(() => silence.abort(), silenceMs);
  };
  // Given a signal, the library forgets its own timeout. So every limit is a signal.
  const limits = [silence.signal, timeout, ...(signal ? [signal] : [])];

  try {
    listen();
    const events = await client.interactions.create(
      {
        model: model(),
        system_instruction: system,
        input: prompt,
        tools: web && TOOLS[web],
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
      { signal: AbortSignal.any(limits) },
    );

    for await (const event of events) {
      listen();
      switch (event.event_type) {
        case "step.start":
          steps.set(event.index, event.step);
          // What it wrote before it looked something up was a first version.
          if (!["model_output", "thought"].includes(event.step.type)) {
            text = "";
            sent = 0;
          }
          break;
        case "step.delta":
          if (event.delta.type === "text") {
            text += event.delta.text;
            if (!list) break;
            const items = completeItems(text, list.key);
            for (; sent < items.length; sent++) list.onItem(items[sent], sent);
          } else {
            Object.assign(steps.get(event.index) ?? {}, event.delta);
          }
          break;
        case "step.stop":
          report(steps.get(event.index), queries, searched, opened, onActivity);
          break;
        case "interaction.completed": {
          const { interaction } = event;
          status = interaction.status;
          cost = plus(
            cost,
            costOf(interaction.model ?? model(), interaction.usage ?? {}),
          );
          break;
        }
        case "error":
          throw new StreamError(event.error);
      }
    }
    if (status === undefined) throw new StreamError();
    if (status === "failed") throw new StreamError({ code: "api_error" });
  } catch (error) {
    // Nobody says what a call cost that broke off. Its searches are most of it.
    if (cost === NOTHING) {
      cost = costOfSearches([...queries.values()].flat().length);
    }
    if (silence.signal.aborted) {
      throw new GeminiProblem("Gemini went silent.", cost, true);
    }
    if (timeout.aborted) {
      throw new GeminiProblem("Gemini takes too long right now.", cost);
    }
    // Google stops an answer that comes too close to published text, and quotes can.
    if (!(error instanceof StreamError) || error.code !== "recitation") {
      throw explain(error, cost);
    }
  } finally {
    clearTimeout(waiting);
  }
  const value = status === "completed" ? readAnswer(text, schema) : undefined;
  if (value === undefined) {
    throw new Unanswered("Gemini's answers came back incomplete.", cost, true);
  }
  return { value, searched, opened, cost };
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
function explain(thrown: unknown, cost: Cost): Error {
  const problem = (text: string, worthRetrying = false) =>
    new GeminiProblem(text, cost, worthRetrying);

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
      true,
    );
  }
  if (says(/safety|prohibited_content|blocklist|content_blocked|spii/i)) {
    return new Unanswered("Gemini declined to answer.", cost);
  }
  if (status >= 500 || says(/api_error|unavailable|deadline|timeout/i)) {
    return problem("Gemini is busy right now.", true);
  }
  if (status === 0 && !says(/"code"/)) {
    return problem("The connection to Gemini dropped.", true);
  }
  console.error("Gemini request failed", status, body);
  if (status === 403) {
    return problem("This Gemini key isn't allowed to do this.");
  }
  if (status === 404) {
    return problem(`There is no Gemini model called ${model()}.`);
  }
  return problem("Gemini didn't accept the request.");
}

/** The library doesn't export its own errors. This is what they have in common. */
function isFromApi(
  error: Error,
): error is Error & { status?: number; body?: string } {
  return "status" in error || error.name.startsWith("Continuation");
}
