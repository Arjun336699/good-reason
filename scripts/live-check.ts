import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EXAMPLES } from "../src/playbook/examples.ts";
import { plus } from "../src/process/cost.ts";
import { siteOf } from "../src/process/rules/text.ts";
import {
  type EventBody,
  type RunEvent,
  type RunSummary,
  STEPS,
} from "../src/process/types.ts";

/**
 * Runs the six examples on a live site, on a desk of its own, and prints what came out, how
 * long it took and what it cost. This is the only check that asks the real Gemini. All six
 * cost about 60 cents, or a few cents while Google's free searches last.
 *
 *   node scripts/live-check.ts https://good-reason.vercel.app
 */

const EVERYTHING = join(tmpdir(), "good-reason-live-check.json");

/** The news changes from day to day, so some of them may end in more than one way. */
const EXPECTED: Record<(typeof EXAMPLES)[number]["id"], string[]> = {
  good_reason: ["ready", "ready, with care"],
  bad_news: ["ready, with care", "no_draft, with care"],
  moved: ["question, moved"],
  same_name: ["question, same_name"],
  nothing_to_say: ["no_draft", "no_draft, with care"],
  do_not_write: ["stopped"],
};

const [site] = process.argv.slice(2);
if (!site) throw new Error("Which site? Give its address.");

const visit = await fetch(site);
const cookie = visit.headers.get("set-cookie")?.split(";")[0] ?? "";

async function call<Answer>(path: string, body?: object): Promise<Answer> {
  const response = await fetch(new URL(path, site), {
    method: body ? "POST" : "GET",
    headers: { cookie, "content-type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const answer = await response.json();
  if (!response.ok) throw new Error(`${path}: ${answer.problem}`);
  return answer;
}

const { ids } = await call<{ ids: string[] }>("/api/runs", {
  prospects: EXAMPLES.map((example) => example.prospect),
});

for (let going = ids.length; going > 0; ) {
  await new Promise((resolve) => setTimeout(resolve, 3000));
  const { runs } = await call<{ runs: RunSummary[] }>("/api/desk");
  going = runs.filter((r) => ["queued", "working"].includes(r.status)).length;
}

type Finished = { summary: RunSummary; events: RunEvent[] };
const finished = await Promise.all(
  ids.map((id) => call<Finished>(`/api/runs/${id}`)),
);
await writeFile(EVERYTHING, JSON.stringify(finished, null, 2));

for (const [index, { id, situation }] of EXAMPLES.entries()) {
  const { summary, events } = finished[index];
  const outcome = outcomeOf(summary, events);
  const surprise = EXPECTED[id].includes(outcome)
    ? ""
    : ` (NOT ${EXPECTED[id].join(" or ")})`;
  console.log(`\n${"─".repeat(80)}\n${situation}: ${summary.prospect.name}`);
  console.log(
    `${outcome}${surprise}, ${seconds(summary.workedMs)}, ${usd(summary.costUsd)}`,
  );
  showSteps(events);
  showOutcome(events);
  showFindings(events);
  showDraft(events);
}

const total = finished.reduce((sum, { summary }) => sum + summary.costUsd, 0);
console.log(`\nAll six cost ${usd(total)}. Every detail is in ${EVERYTHING}.`);

/** Everything of one kind, in the order it happened. */
function all<Kind extends EventBody["kind"]>(events: RunEvent[], kind: Kind) {
  return events
    .map(({ body }) => body)
    .filter(
      (body): body is Extract<EventBody, { kind: Kind }> => body.kind === kind,
    );
}

function outcomeOf({ status }: RunSummary, events: RunEvent[]): string {
  if (status === "question") {
    return `question, ${all(events, "question").at(-1)?.question.kind}`;
  }
  return all(events, "caution").length > 0 ? `${status}, with care` : status;
}

/** What each step that asks Gemini took, what it searched for, and which pages opened. */
function showSteps(events: RunEvent[]): void {
  for (const step of STEPS) {
    const own = events.filter((event) => event.step === step);
    const costs = all(own, "cost").map(({ cost }) => cost);
    if (costs.length === 0) continue;
    const { usd: spent, searches, tokens } = costs.reduce(plus);
    const ms = Date.parse(own[own.length - 1].at) - Date.parse(own[0].at);
    console.log(
      `  ${step}: ${seconds(ms)}, ${usd(spent)}, questions ${costs.length}, searches ${searches}, ` +
        `tokens read ${tokens.read}, reread ${tokens.reread}, written ${tokens.written}`,
    );
    for (const { why } of all(own, "asked_again")) {
      console.log(`    Asked again: ${why}`);
    }
    for (const { query, problem } of all(own, "searched")) {
      console.log(`    “${query}” ${problem ?? ""}`);
    }
    for (const { url, site, problem } of all(own, "page")) {
      console.log(`    ${siteOf(url, site)}: ${problem ?? "opened"}`);
    }
  }
}

/** Who it found, and what it asks or says when there is no draft. */
function showOutcome(events: RunEvent[]): void {
  for (const { person } of all(events, "person")) {
    const { name, role, company, since, source } = person;
    console.log(
      `${name}, ${role}, ${company}, since ${since}, ` +
        `${source?.checked ? "" : "NOT "}confirmed on ${source?.site}`,
    );
  }
  for (const { question } of all(events, "question")) {
    console.log(`${question.title}. ${question.text}`);
    for (const { label, detail } of question.options) {
      console.log(`  ( ) ${label}. ${detail}`);
    }
    if (question.source) {
      const { site, quote, checked } = question.source;
      console.log(`  “${quote}” ${checked ? "" : "NOT "}confirmed on ${site}`);
    }
  }
  for (const { noDraft } of all(events, "no_draft")) {
    console.log(`${noDraft.title}. ${noDraft.text}`);
  }
  for (const { stop } of all(events, "stopped")) {
    console.log(`${stop.title}. ${stop.text}`);
  }
  for (const { trap } of all(events, "trap")) {
    console.log(`Line for AI tools on ${trap.site}: ${trap.quote}`);
  }
}

function showFindings(events: RunEvent[]): void {
  const reason = all(events, "picked").at(-1)?.id;
  for (const { proof } of all(events, "proof")) {
    const { id } = proof;
    const finding = all(events, "finding").findLast(
      (event) => event.finding.id === id,
    )?.finding;
    const judged = all(events, "judged").findLast(
      ({ judgement }) => judgement.id === id,
    )?.judgement;
    if (!finding) continue;
    const verdict = proof.problem ?? judged?.ruledOut ?? "possible";
    console.log(
      `${id === reason ? "*" : " "} ${id} ${finding.title} [${verdict}]`,
    );
    console.log(
      `     “${finding.quote}” ${finding.publisher}, ${finding.date} ` +
        `(date from ${proof.dateFrom}${proof.fromGoogle ? ", checked with Google" : ""})`,
    );
    if (!judged) continue;
    const { story, link, fresh, total: points } = judged.points;
    console.log(
      `     ${points} of 10: story ${story}, link ${link}, fresh ${fresh}. ` +
        `${judged.problemId}, ${judged.why}`,
    );
  }
  for (const { caution } of all(events, "caution")) {
    for (const { what, date } of caution.news) {
      console.log(`  Handle with care: ${what}, ${date}`);
    }
    console.log(`  Avoid: ${caution.avoid.join(", ")}`);
  }
}

function showDraft(events: RunEvent[]): void {
  const draft = all(events, "draft").at(-1)?.draft;
  if (!draft) return;
  console.log(`\nSubject: ${draft.subject}\n${draft.greeting}`);
  for (const { text, source } of draft.sentences) {
    console.log(`${text} ${source ? `[${source}]` : ""}`);
  }
  for (const reason of draft.rewroteBecause) {
    console.log(`  Rewritten: ${reason}`);
  }
  for (const { label, detail } of draft.checks.filter((check) => !check.ok)) {
    console.log(`  Failed: ${label}. ${detail ?? ""}`);
  }
  if (draft.coldRead) {
    console.log(`  Second reader: ${JSON.stringify(draft.coldRead)}`);
  }
}

function seconds(ms: number): string {
  return `${Math.round(ms / 1000)} s`;
}

function usd(amount: number): string {
  return `$${amount.toFixed(3)}`;
}
