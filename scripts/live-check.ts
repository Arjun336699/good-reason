import { writeFile } from "node:fs/promises";
import { EXAMPLES } from "../src/playbook/examples.ts";
import type { RunStatus, RunSummary } from "../src/process/types.ts";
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

const EXPECTED: Record<(typeof EXAMPLES)[number]["id"], RunStatus> = {
  good_reason: "ready",
  bad_news: "ready",
  moved: "question",
  same_name: "question",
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
for (const [index, { id, situation }] of EXAMPLES.entries()) {
  const run = recordings[index];
  const surprise = run.status === EXPECTED[id] ? "" : `, NOT ${EXPECTED[id]}`;
  console.log(`\n${"─".repeat(80)}\n${situation}: ${run.prospect.name}`);
  console.log(
    `${run.status}${surprise}, ${Math.round(run.workedMs / 1000)} s, $${run.costUsd.toFixed(2)}`,
  );
  console.log(run.headline);
  show(run);
}

const total = recordings.reduce((sum, run) => sum + run.costUsd, 0);
console.log(`\nAll six cost $${total.toFixed(2)}.`);

if (keep === "--keep") {
  await writeFile(RECORDED, `${JSON.stringify(recordings, null, 2)}\n`);
  console.log("Every new desk starts with these runs from the next deploy on.");
}

function show({ state }: Recording): void {
  for (const finding of state.findings) {
    const proof = state.proofs.find((p) => p.id === finding.id);
    const judgement = state.judgements.find((j) => j.id === finding.id);
    const verdict =
      proof?.problem ??
      judgement?.ruledOut ??
      (judgement ? `${judgement.points.total} of 10` : "not judged");
    const mark = finding.id === state.reasonId ? "*" : " ";
    console.log(`${mark} ${finding.id} ${finding.title} [${verdict}]`);
    console.log(
      `     “${finding.quote}” ${finding.publisher}, ${finding.date}`,
    );
  }
  for (const { what, date } of state.caution?.news ?? []) {
    console.log(`  Handle with care: ${what}, ${date}`);
  }
  const draft = state.drafts.at(-1);
  if (!draft) return;
  console.log(`\nSubject: ${draft.subject}\n${draft.greeting}`);
  for (const { text, source } of draft.sentences) {
    console.log(`${text} ${source ? `[${source}]` : ""}`);
  }
  for (const check of draft.checks.filter((c) => !c.ok)) {
    console.log(`  Failed: ${check.label}. ${check.detail ?? ""}`);
  }
  for (const reason of draft.rewroteBecause) {
    console.log(`  Rewritten: ${reason}`);
  }
}
