import type { Prospect } from "@/process/types";

/** Prospects to try, one for each way a run can go. */
export const EXAMPLES: { situation: string; prospect: Prospect }[] = [
  {
    situation: "Someone who changes jobs",
    prospect: {
      name: "David Elkins",
      company: "Bristol Myers Squibb",
      role: "CFO",
      note: "",
    },
  },
  {
    situation: "A name that many share",
    prospect: { name: "John Murphy", company: "", role: "CFO", note: "" },
  },
  {
    situation: "Someone who asked us not to write",
    prospect: {
      name: "Tomas Reyes",
      company: "Halden Freight",
      role: "",
      note: "",
    },
  },
];
