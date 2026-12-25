import { describe, expect, it } from "vitest";
import { readList } from "@/process/prospect-list";

const dana = {
  name: "Dana Whitlock",
  company: "Corvane Foods",
  role: "CFO",
  note: "",
};

describe("reading a list of prospects", () => {
  it("reads rows without a header as name, company, role, note", () => {
    expect(readList("Dana Whitlock, Corvane Foods, CFO").prospects).toEqual([
      dana,
    ]);
  });

  it("takes columns in any order when there is a header", () => {
    const { prospects } = readList(
      "Job Title,Company Name,First Name,Last_Name\nCFO,Corvane Foods,Dana,Whitlock",
    );
    expect(prospects).toEqual([dana]);
  });

  it("reads what a spreadsheet pastes, and European CSV files", () => {
    const rows = [
      ["Name", "Company", "Role"],
      ["Dana Whitlock", "Corvane Foods", "CFO"],
    ];
    for (const separator of ["\t", ";"]) {
      const text = rows.map((row) => row.join(separator)).join("\r\n");
      expect(readList(text).prospects).toEqual([dana]);
    }
  });

  it("keeps commas, quotes and line breaks inside a quoted cell", () => {
    const [prospect] = readList(
      'name,company,role,note\nDana Whitlock,"Corvane Foods, Inc.",CFO,"She said ""never again""\nabout last year"',
    ).prospects;
    expect(prospect.company).toBe("Corvane Foods, Inc.");
    expect(prospect.note).toBe('She said "never again"\nabout last year');
  });

  it("names the rows that have no name, and drops doubles", () => {
    const list = readList(
      "name,company\nDana Whitlock,Corvane Foods\n,Nowhere Ltd\ndana whitlock,corvane foods\n\n",
    );
    expect(list.prospects).toHaveLength(1);
    expect(list.withoutName).toEqual([3]);
    expect(list.doubles).toBe(1);
  });

  it("finds nothing in nothing", () => {
    expect(readList("  \n ").prospects).toEqual([]);
  });
});
