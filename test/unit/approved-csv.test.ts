import { expect, it } from "vitest";
import { approvedCsv } from "@/process/approved-csv";
import { newState } from "@/process/state";
import type { Draft, Finding } from "@/process/types";
import type { Run } from "@/store/runs";

const draft = {
  subject: 'the "three-way match", again',
  greeting: "Hi Ada,",
  sentences: [{ text: "One line.", source: "F1" }],
  signOff: "Sam",
} as Draft;

const run = (part: Partial<Run["prospect"]>) =>
  ({
    prospect: { name: "Ada Quill", role: "CFO", company: "Larkfield", ...part },
    state: {
      ...newState(),
      drafts: [draft],
      reasonId: "F1",
      findings: [
        { id: "F1", title: "Says so", url: "https://a.example" } as Finding,
      ],
    },
  }) as Run;

it("writes one row for each approved draft, safe for any spreadsheet", () => {
  const [head, ...rows] = approvedCsv([
    run({}),
    run({ name: "=HYPERLINK(1)", company: "Oak, Ash & Co" }),
  ])
    .replace("\uFEFF", "")
    .split("\r\n");
  expect(head).toBe("name,role,company,email,subject,message,reason,source");
  expect(rows[0]).toBe(
    'Ada Quill,CFO,Larkfield,,"the ""three-way match"", again","Hi Ada,\n\nOne line.\n\nSam",Says so,https://a.example',
  );
  expect(rows[1]).toMatch(/^'=HYPERLINK\(1\),CFO,"Oak, Ash & Co",/);
});
