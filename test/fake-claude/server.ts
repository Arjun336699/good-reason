import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { PAGES, SCENARIOS, type Scenario } from "./scenarios.ts";

/**
 * Stands in for api.anthropic.com in tests. It speaks the same streaming format, so the
 * real SDK and the real engine run against it, but every answer comes from scenarios.ts.
 * FAKE_DELAY_MS stretches a run out, to see the live view at work.
 */

const DELAY = Number(process.env.FAKE_DELAY_MS ?? 0);

type Block = Record<string, unknown> & { type: string };
type Request = {
  system: string;
  messages: { role: string; content: unknown }[];
  tools?: { name: string }[];
};
type Step = "person" | "news" | "pasted" | "reason" | "draft" | "cold_read";

/** Requests in the order they came in, for tests that want to look at a prompt. */
export const requests: { step: Step; prompt: string; body: Request }[] = [];

/**
 * Problems to act out, by a word in the prospect's name or note. Each is used up as it
 * happens, one for each request.
 */
const troubles = new Map<string, string[]>([
  [
    "Busy",
    ["overloaded", "overloaded", "overloaded", "overloaded", "overloaded"],
  ],
  ["Paused", ["pause"]],
  ["Garbled", ["schema"]],
  ["Refused", ["refusal"]],
  ["Dropped", ["drop"]],
  ["Flooded", ["overloaded_midway"]],
  ["Hasty", ["none", "early_answer"]],
  ["Penniless", ["no_credit"]],
  ["Searchless", ["no_search"]],
  ["Curious", ["search_limit"]],
  ["Endless", ["no_end"]],
  ["Redirected", ["none", "redirect"]],
  ["Shut out", ["none", "shut_out"]],
]);

/** The API's own words for a request it turns down. */
const REFUSALS: Record<string, string> = {
  no_credit:
    "Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.",
  no_search: "Web search is not enabled for this organization.",
};

const calls = new Map<string, number>();

export function resetFake(): void {
  requests.length = 0;
  calls.clear();
}

function stepOf(body: Request): Step {
  const { system } = body;
  if (system.startsWith("You make sure")) return "person";
  if (system.startsWith("You research")) return body.tools ? "news" : "pasted";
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

function contentFor(step: Step, scenario: Scenario): Block[] {
  switch (step) {
    case "person":
      return research(scenario.person);
    case "news":
      return scenario.news ? research(scenario.news) : [];
    case "pasted":
      return [json(scenario.pasted ?? { findings: [], text_for_ai: [] })];
    case "reason":
      return [json(scenario.reason)];
    case "draft":
      return [json(last(scenario.drafts, nth(scenario, step)))];
    case "cold_read":
      return [
        json(
          last(scenario.coldReads, nth(scenario, step)) ?? {
            could_go_to_anyone: false,
            reads_as: "homework",
            goes_too_far: null,
            to_fix: null,
          },
        ),
      ];
  }
}

const json = (value: unknown): Block => ({
  type: "text",
  text: JSON.stringify(value),
});

let ids = 0;
const direct = { type: "direct" };

function research(plan: {
  searches: string[];
  pages: string[];
  answer: unknown;
}): Block[] {
  const blocks: Block[] = [];
  for (const query of plan.searches) {
    const id = `srvtoolu_${++ids}`;
    blocks.push({
      type: "server_tool_use",
      id,
      name: "web_search",
      input: { query },
      caller: direct,
    });
    blocks.push({
      type: "web_search_tool_result",
      tool_use_id: id,
      caller: direct,
      content: plan.pages.map((url) => {
        const found = PAGES.find((p) => p.url === url);
        return {
          type: "web_search_result",
          url,
          title: found?.title ?? url,
          page_age: found?.age ?? null,
          encrypted_content: "x",
        };
      }),
    });
  }
  for (const url of plan.pages) {
    const id = `srvtoolu_${++ids}`;
    const found = PAGES.find((p) => p.url === url);
    blocks.push({
      type: "server_tool_use",
      id,
      name: "web_fetch",
      input: { url },
      caller: direct,
    });
    blocks.push({
      type: "web_fetch_tool_result",
      tool_use_id: id,
      caller: direct,
      content: found
        ? {
            type: "web_fetch_result",
            url,
            retrieved_at: new Date().toISOString(),
            content: {
              type: "document",
              title: found.title,
              citations: null,
              source: {
                type: "text",
                media_type: "text/plain",
                data: found.text,
              },
            },
          }
        : {
            type: "web_fetch_tool_result_error",
            error_code: "url_not_accessible",
          },
    });
  }
  blocks.push(json(plan.answer));
  return blocks;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function stream(
  response: ServerResponse,
  blocks: Block[],
  stopReason: string,
  options: { dropAfter?: number; overloadedAfter?: number } = {},
): Promise<void> {
  response.writeHead(200, { "content-type": "text/event-stream" });
  const send = (type: string, data: object) =>
    response.write(
      `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`,
    );
  const usage = {
    input_tokens: 9000,
    output_tokens: 1,
    cache_creation_input_tokens: 0,
    cache_read_input_tokens: 0,
    server_tool_use: null,
    service_tier: "standard",
  };
  send("message_start", {
    message: {
      id: `msg_${++ids}`,
      type: "message",
      role: "assistant",
      model: "claude-opus-5-6",
      content: [],
      stop_reason: null,
      stop_sequence: null,
      usage,
    },
  });
  for (const [index, block] of blocks.entries()) {
    if (options.dropAfter === index) {
      response.destroy();
      return;
    }
    if (options.overloadedAfter === index) {
      send("error", {
        error: { type: "overloaded_error", message: "Overloaded" },
      });
      response.end();
      return;
    }
    if (block.type === "server_tool_use") {
      send("content_block_start", {
        index,
        content_block: { ...block, input: {} },
      });
      send("content_block_delta", {
        index,
        delta: {
          type: "input_json_delta",
          partial_json: JSON.stringify(block.input),
        },
      });
      send("content_block_stop", { index });
      await sleep(DELAY);
    } else if (block.type === "text") {
      send("content_block_start", {
        index,
        content_block: { type: "text", text: "" },
      });
      const text = String(block.text);
      for (let i = 0; i < text.length; i += 120) {
        send("content_block_delta", {
          index,
          delta: { type: "text_delta", text: text.slice(i, i + 120) },
        });
        await sleep(DELAY / 4);
      }
      send("content_block_stop", { index });
    } else {
      send("content_block_start", { index, content_block: block });
      send("content_block_stop", { index });
      await sleep(DELAY / 4);
    }
  }
  const searches = blocks.filter(
    (b) => b.type === "web_search_tool_result",
  ).length;
  send("message_delta", {
    delta: { stop_reason: stopReason, stop_sequence: null },
    usage: {
      ...usage,
      output_tokens: 700,
      server_tool_use: { web_search_requests: searches, web_fetch_requests: 0 },
    },
  });
  send("message_stop", {});
  response.end();
}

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
  const prompt = String(body.messages[0].content);
  requests.push({ step, prompt, body });

  const [word, queue] =
    [...troubles].find(([name]) => prompt.includes(name)) ?? [];
  const trouble = queue?.shift();
  // Troubled prospects otherwise get the happy path, under their own name.
  const scenario =
    SCENARIOS.find((s) => prompt.includes(s.match)) ??
    (word ? SCENARIOS[0] : undefined);
  if (!scenario) {
    // Nobody by that name: that is an answer too.
    await stream(
      response,
      [json({ people: [], move: null, is_private_person: true })],
      "end_turn",
    );
    return;
  }

  if (trouble === "no_end") {
    await new Promise((resolve) => response.on("close", resolve));
    return;
  }
  if (trouble === "overloaded") {
    response.writeHead(529, {
      "content-type": "application/json",
      "retry-after": "0",
    });
    response.end(
      JSON.stringify({
        type: "error",
        error: { type: "overloaded_error", message: "Overloaded" },
      }),
    );
    return;
  }
  if (trouble && REFUSALS[trouble]) {
    response.writeHead(400, { "content-type": "application/json" });
    response.end(
      JSON.stringify({
        type: "error",
        error: { type: "invalid_request_error", message: REFUSALS[trouble] },
      }),
    );
    return;
  }
  const blocks = contentFor(step, scenario);
  if (trouble === "refusal") return stream(response, [], "refusal");
  if (trouble === "schema") {
    return stream(
      response,
      [{ type: "text", text: '{"people": [' }],
      "schema_enforcement_failed",
    );
  }
  if (trouble === "drop")
    return stream(response, blocks, "end_turn", { dropAfter: 2 });
  if (trouble === "overloaded_midway")
    return stream(response, blocks, "end_turn", { overloadedAfter: 2 });
  // It pauses while a search is still going on, so the result comes after the pause.
  if (trouble === "pause")
    return stream(response, blocks.slice(0, 1), "pause_turn");
  if (body.messages.length > 1) {
    const [{ id }] = body.messages[1].content as Block[];
    blocks.shift();
    blocks[0].tool_use_id = id;
  }
  if (trouble === "early_answer") {
    const { findings } = scenario.news?.answer as { findings: unknown[] };
    const early = [...findings, findings[0]].reverse();
    blocks.unshift(json({ findings: early, text_for_ai: [] }));
  }
  if (trouble === "search_limit") {
    const search = blocks.findLast((b) => b.type === "web_search_tool_result");
    if (search) {
      search.content = {
        type: "web_search_tool_result_error",
        error_code: "max_uses_exceeded",
      };
    }
  }
  if (trouble === "shut_out") {
    const page = blocks.find((b) => b.type === "web_fetch_tool_result");
    if (page) {
      page.content = {
        type: "web_fetch_tool_result_error",
        error_code: "url_not_allowed",
      };
    }
  }
  if (trouble === "redirect") {
    for (const { content } of blocks as { content?: { url?: string } }[]) {
      if (content?.url) content.url = content.url.replace("://", "://new.");
    }
  }
  await sleep(DELAY);
  return stream(response, blocks, "end_turn");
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

if (process.argv[1]?.endsWith("fake-claude/server.ts")) {
  const { url } = await startFake(Number(process.env.FAKE_PORT ?? 4010));
  console.log(`Fake Claude listens on ${url}`);
}
