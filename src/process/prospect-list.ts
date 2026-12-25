import type { Prospect } from "./types";

/**
 * Reads a list of prospects that was pasted from a spreadsheet or came from a CSV file.
 * With a header row the columns may stand in any order. Without one they are read as
 * name, company, role, note.
 */
export type ProspectList = {
  prospects: Prospect[];
  /** Rows without a name, by their row number in the file. */
  withoutName: number[];
  /** Rows that say the same as an earlier one. */
  doubles: number;
};

type Column = keyof Prospect | "first" | "last";

const HEADERS: Record<string, Column> = {
  name: "name",
  "full name": "name",
  prospect: "name",
  contact: "name",
  person: "name",
  "first name": "first",
  firstname: "first",
  "last name": "last",
  lastname: "last",
  surname: "last",
  company: "company",
  "company name": "company",
  account: "company",
  organization: "company",
  organisation: "company",
  employer: "company",
  role: "role",
  title: "role",
  "job title": "role",
  position: "role",
  note: "note",
  notes: "note",
  comment: "note",
  comments: "note",
  "anything you know": "note",
};

const WITHOUT_HEADER: Column[] = ["name", "company", "role", "note"];

export function readList(text: string): ProspectList {
  const rows = splitRows(text);
  const header = rows[0]?.map(
    (cell) => HEADERS[cell.toLowerCase().replace(/[_-]+/g, " ").trim()],
  );
  const hasHeader =
    header?.some((column) => column === "name" || column === "first") ?? false;
  const columns = hasHeader ? header : WITHOUT_HEADER;

  const list: ProspectList = { prospects: [], withoutName: [], doubles: 0 };
  const seen = new Set<string>();
  rows.slice(hasHeader ? 1 : 0).forEach((row, index) => {
    const cell = (column: Column) => row[columns.indexOf(column)]?.trim() ?? "";
    const prospect: Prospect = {
      name:
        cell("name") || [cell("first"), cell("last")].filter(Boolean).join(" "),
      company: cell("company"),
      role: cell("role"),
      note: cell("note"),
    };
    if (!prospect.name) {
      list.withoutName.push(index + (hasHeader ? 2 : 1));
      return;
    }
    const key = `${prospect.name}|${prospect.company}`.toLowerCase();
    if (seen.has(key)) {
      list.doubles += 1;
      return;
    }
    seen.add(key);
    list.prospects.push(prospect);
  });
  return list;
}

/** Splits into rows and cells. A cell in quotes may hold commas, line breaks and "". */
function splitRows(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const separator = separatorOf(clean);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;

  const endCell = () => {
    row.push(cell);
    cell = "";
  };
  const endRow = () => {
    endCell();
    if (row.some((c) => c.trim())) rows.push(row);
    row = [];
  };

  for (let i = 0; i < clean.length; i++) {
    const char = clean[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (clean[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else quoted = false;
    } else if (char === '"' && cell.trim() === "") {
      cell = "";
      quoted = true;
    } else if (char === separator) endCell();
    else if (char === "\n") endRow();
    else cell += char;
  }
  endRow();
  return rows;
}

/** Spreadsheets paste tabs, and European CSV files use semicolons. */
function separatorOf(text: string): string {
  const firstLine = text.split("\n").find((line) => line.trim()) ?? "";
  return ["\t", ";"].find((mark) => firstLine.includes(mark)) ?? ",";
}
