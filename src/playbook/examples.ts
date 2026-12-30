import type { Prospect } from "@/process/types";

/**
 * Prospects to try, one for each way a run can go.
 * All but the last are real people, picked from the news in December 2026.
 */
export const EXAMPLES: {
  id:
    | "good_reason"
    | "bad_news"
    | "moved"
    | "same_name"
    | "nothing_to_say"
    | "do_not_write";
  situation: string;
  prospect: Prospect;
}[] = [
  {
    id: "good_reason",
    situation: "Someone with something to say",
    prospect: {
      name: "Kevin Johnson",
      company: "Sikich",
      role: "Microsoft Dynamics 365 consulting",
      note: "",
    },
  },
  {
    id: "bad_news",
    situation: "A company in bad news",
    prospect: {
      name: "Julie Haase",
      company: "Liberty Mutual",
      role: "CFO",
      note: "",
    },
  },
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
    prospect: { name: "David Johnson", company: "", role: "CFO", note: "" },
  },
  {
    id: "nothing_to_say",
    situation: "News that has nothing to do with us",
    prospect: {
      name: "Don Janezic",
      company: "Bigelow Tea",
      role: "Executive Vice President",
      note: "",
    },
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
