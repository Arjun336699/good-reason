import type { Points, RunStatus, Step } from "@/process/types";

/** What the screens call things. One place, so that one thing never has two names. */

export const STEP_NAMES: Record<Step, string> = {
  records: "Our records",
  person: "The person",
  news: "What's new",
  proof: "Proof",
  reason: "The reason",
  draft: "The draft",
  review: "Your call",
};

export const STEP_AT_WORK: Record<Step, string> = {
  records: "Checking if we may write…",
  person: "Finding out who this is…",
  news: "Reading what's out there…",
  proof: "Opening each page again, to compare the words…",
  reason: "Choosing the best reason…",
  draft: "Writing…",
  review: "Waiting for you",
};

export const STATUS_WORDS: Record<RunStatus, string> = {
  queued: "In line",
  working: "At work",
  question: "Has a question",
  ready: "Draft to review",
  no_draft: "No good reason",
  stopped: "Stopped",
  approved: "Approved",
  skipped: "Skipped",
  failed: "Broke off",
};

/** The three things a finding earns points for, in words. */
export function explainPoints({ story, link }: Points): string[] {
  return [
    ["", "Their company", "Their team", "About them", "In their own words"][
      story
    ],
    ["Nothing we solve", "", "Likely a problem we solve", "A problem we solve"][
      link
    ],
  ];
}

export const POINTS_POSSIBLE = { story: 4, link: 3, fresh: 3 } as const;
