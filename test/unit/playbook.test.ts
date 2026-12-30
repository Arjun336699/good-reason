import { expect, it } from "vitest";
import { DEFAULT_PLAYBOOK } from "@/playbook/default";
import { namesIn } from "@/process/rules/facts";
import { draftSystem } from "@/process/steps/draft";
import { FINANCE_PLAYBOOK } from "../finance-playbook";

it.each([
  DEFAULT_PLAYBOOK,
  FINANCE_PLAYBOOK,
])("ties each proof point of $company to problems it has", ({
  problems,
  proofs,
}) => {
  const known = problems.map((p) => p.id);
  expect(new Set(known).size).toBe(known.length);
  for (const proof of proofs) {
    expect(proof.problemIds.length).toBeGreaterThan(0);
    expect(known).toEqual(expect.arrayContaining(proof.problemIds));
  }
});

it("writes for the seller in the playbook, and for no other", () => {
  const recipe = draftSystem(DEFAULT_PLAYBOOK);
  expect(recipe).toContain(`at ${DEFAULT_PLAYBOOK.company} `);
  expect(recipe).not.toMatch(/invoice|ledger|Zamp/i);
  expect(draftSystem(FINANCE_PLAYBOOK)).not.toContain(DEFAULT_PLAYBOOK.company);
});

it("lets a draft say UAT without a source, but not name a product", () => {
  expect(namesIn("Does the UAT hold up go-live?")).toEqual([]);
  expect(namesIn("Does the move to Oracle hold up go-live?")).toEqual([
    "Oracle",
  ]);
});
