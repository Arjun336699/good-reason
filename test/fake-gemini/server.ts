import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import type { Interactions } from "@google/genai";
import {
  type FakePage,
  NO_NEWS,
  PAGES,
  SCENARIOS,
  type Scenario,
} from "./scenarios.ts";

/**
 * Stands in for Google's API in tests. It speaks the same streaming format, so the real
 * library and the real engine run against it, but every answer comes from scenarios.ts.
 * FAKE_DELAY_MS stretches a run out, to see the live view at work.
 */

const DELAY = Number(process.env.FAKE_DELAY_MS ?? 0);

type Request = {
  system_instruction: string;
  input: string;
  tools?: { type: string }[];
  /** Set when the library asks for the rest of a long answer. */
  continuation_token?: string;
};
type Step =
  | "person"
  /** Copies from the page itself. */
  | "copy"
  /** Copies from what Google shows of it. */
  | "copy_from_search"
  | "news"
  /** Reads a whole interview. */
  | "read"
  | "pasted"
  | "reason"
  | "draft"
  | "cold_read";

type Trouble =
  /** Turned down before there is any answer. */
  | "busy"
  | "no_credit"
  | "no_search"
  | "wrong_key"
  | "not_accepted"
  /** Turned down on the way. */
  | "busy_midway"
  | "declined"
  | "recited"
  /** The answer itself is odd. */
  | "connection_drops"
  | "goes_silent"
  | "goes_silent_midway"
  | "comes_in_two_parts"
  | "stops_halfway"
  | "has_a_first_version"
  | "finds_nobody"
  | "opens_another_page"
  | "goes_on_to_another_page"
  | "search_fails"
  | "bad_news_page_is_gone";

/** Requests in the order they came in, for tests that want to look at a prompt. */
export const requests: { step: Step; prompt: string }[] = [];
const calls = new Map<string, number>();
const troubles: { step: Step; trouble: Trouble }[] = [];
const gone = new Set<string>();
/** Lets the first, second, … request that went silent answer after all. */
export const wakeUp: (() => void)[] = [];

/** Lets something go wrong the next time this step asks, or the next few times. */
export function goWrong(step: Step, trouble: Trouble, times = 1): void {
  for (let i = 0; i < times; i++) troubles.push({ step, trouble });
}

export function resetFake(): void {
  requests.length = 0;
  calls.clear();
  troubles.length = 0;
  gone.clear();
  wakeUp.length = 0;
}

function stepOf({ system_instruction: system, tools }: Request): Step {
  if (system.startsWith("You make sure")) return "person";
  if (system.startsWith("You copy")) {
    return tools?.[0].type === "url_context" ? "copy" : "copy_from_search";
  }
  if (system.startsWith("You research")) return tools ? "news" : "pasted";
  if (system.startsWith("You read one page")) return "read";
  if (system.startsWith("You judge")) return "reason";
  if (system.startsWith("You write")) return "draft";
  if (system.startsWith("You are the person")) return "cold_read";
  throw new Error(`Unknown step: ${system.slice(0, 40)}`);
}

function nth(scenario: Scenario, step: Step): number {
  const key = `${scenario.match}/${step}`;
  const n = calls.get(key) ?? 0;
  calls.set(key, n + 1);
  return n;
}

const last = <T>(list: T[] | undefined, n: number): T | undefined =>
  list?.[Math.min(n, list.length - 1)];

const NOBODY = { people: [], move: null, is_private_person: true };
const FINE = {
  could_go_to_anyone: false,
  reads_as: "homework",
  goes_too_far: null,
  to_fix: null,
};

function answerTo(step: Step, prompt: string): Interactions.Step[] {
  if (step === "copy") return open(prompt, (page) => copyOf(page, prompt));
  if (step === "copy_from_search") return copyFromSearch(prompt);
  if (step === "read") return open(prompt, quotesOf);
  const scenario = SCENARIOS.find((s) => prompt.includes(s.match));
  if (!scenario) return [says(NOBODY)];
  switch (step) {
    case "person":
      return research(scenario.person);
    case "news":
      return scenario.news ? research(scenario.news) : [];
    case "pasted":
      return [says(scenario.pasted ?? NO_NEWS)];
    case "reason":
      return [says(labels(prompt, scenario))];
    case "draft":
      return [says(last(scenario.drafts, nth(scenario, step)))];
    case "cold_read":
      return [says(last(scenario.coldReads, nth(scenario, step)) ?? FINE)];
  }
}

/** One label for each finding in the prompt, also for those that a test adds. */
function labels(prompt: string, { reason }: Scenario) {
  const ids = [...prompt.matchAll(/^(F\d+) \(/gm)].map(([, id]) => id);
  return {
    words_to_avoid: [],
    ...reason,
    findings: Object.fromEntries(
      ids.map((id) => [
        id,
        { when: "today", ...(reason?.findings[id] ?? NO_PROBLEM_OF_OURS) },
      ]),
    ),
  };
}

const NO_PROBLEM_OF_OURS = {
  bad_news: null,
  about: "their_company",
  problem_id: "none",
  words: null,
  event: null,
  why: "",
};

const says = (value: unknown): Interactions.ModelOutputStep => ({
  type: "model_output",
  content: [{ type: "text", text: JSON.stringify(value) }],
});

let ids = 0;

const pageThat = (fits: (page: FakePage) => boolean): FakePage | undefined =>
  PAGES.find((page) => fits(page) && !gone.has(page.url));

/** Google hands out ready-made HTML: one line of links to more searches. */
const suggestions = (queries: string[]) =>
  `<style>body{white-space:nowrap}a{display:inline-block;margin:4px;padding:6px 14px;border:1px solid #747775;border-radius:16px;color:#1f1f1f;font:14px sans-serif;text-decoration:none}</style>${queries
    .map(
      (query) =>
        `<a href="https://www.google.com/search?q=${encodeURIComponent(query)}">${query}</a>`,
    )
    .join("")}`;

function research({
  searches,
  answer,
}: Scenario["person"]): Interactions.Step[] {
  const id = `search_${++ids}`;
  return [
    { type: "thought", signature: "x" },
    {
      type: "google_search_call",
      id,
      arguments: { queries: searches },
    },
    {
      type: "google_search_result",
      call_id: id,
      result: [{ search_suggestions: suggestions(searches) }],
    },
    says(answer),
  ];
}

/** Opens the page that the prompt names, and answers from it. */
function open(
  prompt: string,
  answer: (page: FakePage | undefined) => unknown,
): Interactions.Step[] {
  const url = prompt.match(/^Page: (.+)$/m)?.[1] ?? "";
  const page = pageThat((page) => page.url === url && !page.closed);
  return [...tryToOpen(url, page ? "success" : "paywall"), says(answer(page))];
}

function tryToOpen(
  url: string,
  status: Interactions.URLContextResult["status"],
): Interactions.Step[] {
  const id = `page_${++ids}`;
  return [
    { type: "url_context_call", id, arguments: { urls: [url] } },
    { type: "url_context_result", call_id: id, result: [{ url, status }] },
  ];
}

/** What the whole page brings up. Most pages here hold no more than Google showed of them. */
function quotesOf(page: FakePage | undefined) {
  if (!page) return { publisher: "", they_say: [], reporter_says: [] };
  const [interview] = SCENARIOS.flatMap(
    ({ news }) => news?.answer.said_in_public ?? [],
  ).filter(({ url }) => url === page.url);
  const shown = (interview?.quotes ?? []) as { quote: string }[];
  const { own = [], told = [] } = Object.groupBy(
    page.quotes ?? shown.map((quote) => ({ ...quote, when: "today" })),
    ({ quote }) => (/\b(?:I|we|our)\b/i.test(quote) ? "own" : "told"),
  );
  return { publisher: page.site, they_say: own, reporter_says: told };
}

function copyFromSearch(prompt: string): Interactions.Step[] {
  const site = prompt.match(/^Page: the one from (.+)$/m)?.[1];
  const [, list = ""] = prompt.match(/word for word:\n((?:- .+\n)+)/) ?? [];
  return research({
    searches: list.match(/(?<=^- ).+/gm) ?? [],
    answer: copyOf(
      pageThat((page) => page.site === site),
      prompt,
    ),
  });
}

/** Copies from the page what the prompt asks for, and leaves out what isn't there. */
function copyOf(page: FakePage | undefined, prompt: string) {
  const text = page?.text ?? "";
  const names = [...prompt.matchAll(/^- ([^"\n]+)$/gm)].flatMap(([, line]) =>
    line
      .split(", or ")
      .filter((name) => text.includes(name))
      .slice(0, 1),
  );
  const passages = [...prompt.matchAll(/^- "(.+)", (\d+) words$/gm)].flatMap(
    ([, opening, words]) => {
      const at = text.indexOf(opening);
      if (at === -1) return [];
      const copied = text.slice(at).split(/\s+/).slice(0, Number(words));
      return [{ text: copied.join(" "), said_by: page?.speaker ?? null }];
    },
  );
  return {
    headline: page?.title ?? null,
    date: page?.published ?? null,
    names,
    passages,
    text_for_ai: page?.forAi ?? [],
  };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Events = Interactions.InteractionSSEEvent;

/** A step the way it comes in: an empty shell first, and then what belongs in it. */
function inPieces(index: number, step: Interactions.Step): Events[] {
  const start = (shell: Interactions.Step): Events => ({
    event_type: "step.start",
    index,
    step: shell,
  });
  const delta = (data: Interactions.StepDelta["delta"]): Events => ({
    event_type: "step.delta",
    index,
    delta: data,
  });
  const stop: Events = { event_type: "step.stop", index };
  switch (step.type) {
    case "google_search_call":
      return [start({ ...step, arguments: {} }), delta(step), stop];
    case "url_context_call":
      return [start({ ...step, arguments: {} }), delta(step), stop];
    case "google_search_result":
    case "url_context_result":
      return [start({ ...step, result: [] }), delta(step), stop];
    case "model_output": {
      const text = textOf(step);
      const parts = text.match(/[\s\S]{1,120}/g) ?? [];
      return [
        start({ type: step.type }),
        ...parts.map((part) => delta({ type: "text", text: part })),
        stop,
      ];
    }
    default:
      return [start(step), stop];
  }
}

function textOf(step: Interactions.ModelOutputStep): string {
  const [content] = step.content ?? [];
  return content?.type === "text" ? content.text : "";
}

type Ending = {
  status?: Interactions.Interaction["status"];
  /** The answer breaks off, or ends with this error code. */
  breaks?: { after: number; by: "silence" | "hanging_up" | (string & {}) };
};

async function stream(
  response: ServerResponse,
  steps: Interactions.Step[],
  { status = "completed", breaks }: Ending = {},
): Promise<void> {
  response.writeHead(200, { "content-type": "text/event-stream" });
  const send = (event: Events) =>
    response.write(
      `event: ${event.event_type}\ndata: ${JSON.stringify(event)}\n\n`,
    );
  const interaction = { id: `int_${++ids}`, model: "gemini-3.1-flash-lite" };
  send({
    event_type: "interaction.created",
    interaction: { ...interaction, status: "in_progress" },
  });
  for (const [index, step] of steps.entries()) {
    if (breaks?.after === index) {
      if (breaks.by === "silence") return;
      if (breaks.by === "hanging_up") return void response.destroy();
      const error = { code: breaks.by, message: "It ends here." };
      send({ event_type: "error", error });
      return void response.end();
    }
    for (const event of inPieces(index, step)) {
      send(event);
      await sleep(DELAY / 4);
    }
    if (step.type.endsWith("_call")) await sleep(DELAY);
  }
  const searches = steps.flatMap((step) =>
    step.type === "google_search_call" ? (step.arguments.queries ?? []) : [],
  );
  send({
    event_type: "interaction.completed",
    interaction: {
      ...interaction,
      status,
      ...(status === "requires_continuation" && { continuation_token: "more" }),
      usage: {
        total_input_tokens: 9000,
        total_output_tokens: 500,
        total_thought_tokens: 200,
        grounding_tool_count: [
          { type: "google_search", count: searches.length },
        ],
      },
    },
  });
  response.write("event: done\ndata: [DONE]\n\n");
  response.end();
}

/** How Google turns a request down: the HTTP status, and its own words for it. */
const REFUSALS: Partial<Record<Trouble, [number, object]>> = {
  busy: [
    503,
    { error: { code: "service_unavailable", message: "Overloaded." } },
  ],
  no_credit: [
    402,
    { error: { code: "payment_required", message: "Prepaid credit is used." } },
  ],
  no_search: [
    429,
    {
      error: {
        code: "rate_limit_exceeded",
        message:
          "You exceeded your current quota. Quota exceeded for metric: free_tier_search_requests, limit: 0",
      },
    },
  ],
  wrong_key: [
    400,
    [
      {
        error: {
          code: 400,
          message: "API key not valid. Please pass a valid API key.",
          status: "INVALID_ARGUMENT",
          details: [{ reason: "API_KEY_INVALID" }],
        },
      },
    ],
  ],
  not_accepted: [
    400,
    { error: { code: "invalid_request", message: "Can't process this page." } },
  ],
};

const BREAKS: Partial<Record<Trouble, Ending["breaks"]>> = {
  busy_midway: { after: 2, by: "service_unavailable" },
  declined: { after: 0, by: "prohibited_content" },
  recited: { after: 2, by: "recitation" },
  connection_drops: { after: 2, by: "hanging_up" },
  goes_silent_midway: { after: 3, by: "silence" },
};

/** An address that nobody gave it. */
const MADE_UP = tryToOpen("https://corvane.example/made-up", "error");

async function read(request: IncomingMessage): Promise<Request> {
  let text = "";
  for await (const chunk of request) text += chunk;
  return JSON.parse(text);
}

async function handle(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const body = await read(request);
  const step = stepOf(body);
  requests.push({ step, prompt: body.input });

  const next = troubles.findIndex((planned) => planned.step === step);
  const trouble = next === -1 ? null : troubles.splice(next, 1)[0].trouble;
  if (trouble === "goes_silent") {
    await new Promise<void>((resolve) => {
      wakeUp.push(resolve);
      response.on("close", resolve);
    });
    if (response.destroyed) return;
  }
  const refusal = trouble && REFUSALS[trouble];
  if (refusal) {
    response.writeHead(refusal[0], {
      "content-type": "application/json",
      "retry-after-ms": "1",
    });
    response.end(JSON.stringify(refusal[1]));
    return;
  }

  if (trouble === "bad_news_page_is_gone") {
    const scenario = SCENARIOS.find((s) => body.input.includes(s.match));
    gone.add(String(scenario?.news?.answer.bad_news[0].url));
  }
  const steps = answerTo(step, body.input);
  const answer = steps.at(-1);
  const text = answer?.type === "model_output" ? textOf(answer) : "";
  const part = (from: number, to?: number): Interactions.Step => ({
    type: "model_output",
    content: [{ type: "text", text: text.slice(from, to) }],
  });
  const middle = Math.floor(text.length / 2);
  await sleep(DELAY);

  if (body.continuation_token) return stream(response, [part(middle)]);
  switch (trouble) {
    case "comes_in_two_parts":
      return stream(response, [...steps.slice(0, -1), part(0, middle)], {
        status: "requires_continuation",
      });
    case "stops_halfway":
      return stream(response, [part(0, middle)], { status: "incomplete" });
    case "has_a_first_version": {
      const last = JSON.parse(text);
      const mixed = [...last.changed, ...last.said_in_public];
      const early = { ...last, said_in_public: mixed, changed: mixed };
      return stream(response, [says(early), ...steps]);
    }
    case "finds_nobody":
      return stream(response, [says(NOBODY)]);
    case "opens_another_page":
      return stream(response, [...MADE_UP, ...steps.slice(-1)]);
    case "goes_on_to_another_page":
      return stream(response, [
        ...steps.slice(0, -1),
        ...MADE_UP,
        ...steps.slice(-1),
      ]);
    case "search_fails":
      return stream(
        response,
        steps.map((step) =>
          step.type === "google_search_result"
            ? { ...step, is_error: true, result: [] }
            : step,
        ),
      );
    default:
      return stream(response, steps, {
        breaks: (trouble && BREAKS[trouble]) ?? undefined,
      });
  }
}

export function startFake(
  port = 0,
): Promise<{ url: string; stop: () => Promise<void> }> {
  const server = createServer((request, response) => {
    handle(request, response).catch((error) => {
      console.error(error);
      response.writeHead(500).end(String(error));
    });
  });
  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => {
      const address = server.address();
      const actual =
        typeof address === "object" && address ? address.port : port;
      resolve({
        url: `http://127.0.0.1:${actual}`,
        stop: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

if (process.argv[1]?.endsWith("fake-gemini/server.ts")) {
  const { url } = await startFake(Number(process.env.FAKE_PORT ?? 4010));
  console.log(`The stand-in for Gemini listens on ${url}`);
}
