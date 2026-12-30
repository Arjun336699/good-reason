import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach } from "vitest";
import { act } from "@/process/actions";
import { workOnDesk } from "@/process/engine";
import type { Prospect } from "@/process/types";
import { buildView } from "@/process/view";
import { createRun, eventsAfter, loadRun } from "@/store/runs";
import { openWorkspace, savePlaybook } from "@/store/workspace";
import { resetFake, startFake } from "../fake-gemini/server";
import { FINANCE_PLAYBOOK } from "../finance-playbook";

/** Every test gets a desk of its own, and a stand-in for Gemini that starts afresh. */
export let desk: string;

export function withDesk(): void {
  let stop: () => Promise<void>;
  beforeAll(async () => {
    const fake = await startFake();
    process.env.GOOGLE_GEMINI_BASE_URL = fake.url;
    stop = fake.stop;
  });
  afterAll(() => stop());
  beforeEach(async () => {
    resetFake();
    desk = randomUUID();
    await openWorkspace(desk);
    await savePlaybook(desk, FINANCE_PLAYBOOK);
  });
}

export const prospect = (
  name: string,
  company = "",
  role = "",
  note = "",
): Prospect => ({ name, company, role, note });

export async function start(who: Prospect) {
  const id = await createRun(desk, who);
  return go(id);
}

/** Lets the engine work, then reads the run the way the screen does. */
export async function go(id: string) {
  await workOnDesk(desk);
  const run = await loadRun(id);
  if (!run) throw new Error("The run is gone");
  return { id, run, view: buildView(await eventsAfter(id, 0)) };
}

export async function decide(id: string, action: Parameters<typeof act>[1]) {
  const run = await loadRun(id);
  if (!run) throw new Error("The run is gone");
  await act(run, action);
  return go(id);
}
