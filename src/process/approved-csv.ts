import type { Run } from "@/store/runs";
import { emailText } from "./letter";

/** The approved drafts as a file that a mail merge or a sequencing tool can read. */

const COLUMNS = [
  "name",
  "role",
  "company",
  "email",
  "subject",
  "message",
  "reason",
  "source",
] as const;

export function approvedCsv(runs: Run[]): string {
  const rows = runs.flatMap(({ prospect, state }) => {
    const draft = state.drafts.at(-1);
    if (!draft) return [];
    const reason = state.findings.find((f) => f.id === state.reasonId);
    return [
      [
        prospect.name,
        prospect.role,
        prospect.company,
        state.email ?? "",
        draft.subject,
        emailText(draft),
        reason?.title ?? "",
        reason?.url ?? "",
      ],
    ];
  });
  // The mark in front tells Excel that this is UTF-8.
  return `\uFEFF${[COLUMNS, ...rows].map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`;
}

/** Words from the web end up in here, and a spreadsheet would run "=…" as a formula. */
function cell(text: string): string {
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}
