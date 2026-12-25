import type { Prospect } from "@/process/types";

/** Prospects to try, one for each way a run can go. */
export const EXAMPLES: {
  id: "moved" | "same_name" | "do_not_write";
  situation: string;
  prospect: Prospect;
}[] = [
  {
    id: "moved",
    situation: "Someone who changes jobs",
    prospect: {
      name: "David Elkins",
      company: "Bristol Myers Squibb",
      role: "CFO",
      note: "",
    },
  },
  {
    id: "same_name",
    situation: "A name that many share",
    prospect: { name: "John Murphy", company: "", role: "CFO", note: "" },
  },
  {
    id: "do_not_write",
    situation: "Someone who asked us not to write",
    prospect: {
      name: "Tomas Reyes",
      company: "Halden Freight",
      role: "",
      note: "",
    },
  },
];
