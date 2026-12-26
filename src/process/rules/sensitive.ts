import type { OffLimits } from "../types";

/**
 * Words that sound harmless in any other week. After job cuts, "do more with fewer people"
 * reads as if we are glad about it. The AI step adds words that fit the case.
 */
export const WORDS_TO_AVOID: Record<OffLimits, string[]> = {
  job_cuts: [
    "headcount",
    "layoff",
    "laid off",
    "job cut",
    "redundanc",
    "restructur",
    "fewer people",
    "smaller team",
    "lean",
    "do more with less",
    "savings",
    "cut cost",
    "reduce cost",
    "efficien",
  ],
  legal_trouble: [
    "lawsuit",
    "sued",
    "court",
    "fine",
    "investigation",
    "regulator",
  ],
  money_trouble: [
    "losses",
    "missed",
    "debt",
    "tough quarter",
    "tough year",
    "turnaround",
    "restate",
    "weakness",
    "savings",
    "cut cost",
    "reduce cost",
  ],
  security_breach: [
    "breach",
    "attack",
    "hack",
    "ransom",
    "leak",
    "secur",
    "protect",
    "incident",
    "outage",
    "offline",
  ],
  accident: ["accident", "incident", "safety"],
  scandal: ["scandal", "allegation", "resign", "investigation", "controversy"],
  health: ["health", "illness", "recover", "leave of absence"],
  family: ["family", "bereave", "wedding", "baby"],
  politics: ["election", "government", "political", "protest"],
};
