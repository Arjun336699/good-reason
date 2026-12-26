import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EXAMPLES } from "../src/playbook/examples.ts";
import { plus } from "../src/process/cost.ts";
import { type RunSummary, STEPS } from "../src/process/types.ts";
import type { Recording } from "../src/store/recordings.ts";

/**
 * Runs the six examples on a live site, on a desk of its own, and prints what came out, how
 * long it took and what it cost. This is the only check that asks the real Claude, so it
 * costs a few dollars each time.
 *
 *   node scripts/live-check.ts https://good-reason.vercel.app
 *
 * With --keep, these runs also become the ones that every new desk starts with.
 */

const RECORDED = new URL("../src/playbook/recorded/runs.json", import.meta.url);
const EVERYTHING = join(tmpdir(), "good-reason-live-check.json");

const EXPECTED: Record<(typeof EXAMPLES)[number]["id"], string> = {
  good_reason: "ready",
  bad_news: "ready, with care",
  moved: "question, moved",
  same_name: "question, same_name",
  nothing_to_say: "no_draft",
  do_not_write: "stopped",
};

const [site, keep] = process.argv.slice(2);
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

const recordings = await Promise.all(
  ids.map((id) => call<Recording>(`/api/runs/${id}/recording`)),
);
await writeFile(EVERYTHING, JSON.stringify(recordings, null, 2));

for (const [index, { id, situation }] of EXAMPLES.entries()) {
  const run = recordings[index];
  const outcome = outcomeOf(run);
  const surprise = outcome === EXPECTED[id] ? "" : ` (NOT ${EXPECTED[id]})`;
  console.log(`\n${"─".repeat(80)}\n${situation}: ${run.prospect.name}`);
  console.log(
    `${outcome}${surprise}, ${seconds(run.workedMs)}, ${usd(run.costUsd)}`,
  );
  showSteps(run);
  showOutcome(run);
  showFindings(run);
  showDraft(run);
}

const total = recordings.reduce((sum, run) => sum + run.costUsd, 0);
console.log(`\nAll six cost ${usd(total)}. Every detail is in ${EVERYTHING}.`);

if (keep === "--keep") {
  await writeFile(RECORDED, `${JSON.stringify(recordings, null, 2)}\n`);
  console.log("Every new desk starts with these runs from the next deploy on.");
}

function outcomeOf({ status, state, events }: Recording): string {
  if (status === "ready" && state.caution) return "ready, with care";
  if (status !== "question") return status;
  const asked = events.findLast(({ body }) => body.kind === "question")?.body;
  return `question, ${asked?.kind === "question" && asked.question.kind}`;
}

/** What each step that asks Claude took, what it searched for, and which pages opened. */
function showSteps({ events }: Recording): void {
  for (const step of STEPS) {
    const own = events.filter((event) => event.step === step);
    const costs = own.flatMap(({ body }) =>
      body.kind === "cost" ? [body.cost] : [],
    );
    if (costs.length === 0) continue;
    const { usd: spent, tokens } = costs.reduce(plus);
    const ms = Date.parse(own[own.length - 1].at) - Date.parse(own[0].at);
    console.log(
      `  ${step}: ${seconds(ms)}, ${usd(spent)}, questions ${costs.length}, ` +
        `tokens read ${tokens.read}, reread ${tokens.reread}, written ${tokens.written}`,
    );
    for (const { body } of own) {
      if (body.kind === "searched") {
        console.log(`    “${body.query}” ${body.problem ?? body.hits}`);
      }
      if (body.kind === "page") {
        console.log(`    ${body.url} ${body.problem ?? "opened"}`);
      }
    }
  }
}

/** Who it found, and what it asks or says when there is no draft. */
function showOutcome({ headline, state, events }: Recording): void {
  if (state.person) {
    const { name, role, company, since, source } = state.person;
    console.log(
      `${name}, ${role}, ${company}, since ${since}, ` +
        `${source?.checked ? "confirmed" : "NOT confirmed"} on ${source?.url}`,
    );
  }
  console.log(`Headline: ${headline}`);
  for (const { body } of events) {
    if (body.kind === "question") {
      console.log(body.question.text);
      for (const { label, detail } of body.question.options) {
        console.log(`  ( ) ${label}. ${detail}`);
      }
    }
    if (body.kind === "no_draft") console.log(body.noDraft.text);
    if (body.kind === "stopped") console.log(body.stop.text);
    if (body.kind === "trap") {
      console.log(`Line for AI tools on ${body.trap.url}: ${body.trap.quote}`);
    }
  }
}

function showFindings({ state }: Recording): void {
  for (const finding of state.findings) {
    const proof = state.proofs.find((p) => p.id === finding.id);
    const judged = state.judgements.find((j) => j.id === finding.id);
    const verdict = proof?.problem ?? judged?.ruledOut ?? "possible";
    console.log(
      `${finding.id === state.reasonId ? "*" : " "} ${finding.id} ${finding.title} [${verdict}]`,
    );
    console.log(
      `     “${finding.quote}” ${finding.publisher}, ${finding.date} ` +
        `(date from ${proof?.dateFrom}), ${finding.url}`,
    );
    if (!judged) continue;
    const { story, link, fresh, total: points } = judged.points;
    console.log(
      `     ${points} of 10: story ${story}, link ${link}, fresh ${fresh}. ` +
        `${judged.problemId}, ${judged.why}`,
    );
  }
  const { news = [], avoid = [] } = state.caution ?? {};
  for (const { what, date } of news) {
    console.log(`  Handle with care: ${what}, ${date}`);
  }
  if (avoid.length > 0) console.log(`  Avoid: ${avoid.join(", ")}`);
}

function showDraft({ state }: Recording): void {
  const draft = state.drafts.at(-1);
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
