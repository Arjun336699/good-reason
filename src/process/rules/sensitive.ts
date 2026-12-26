import type { OffLimits } from "../types";

/**
 * Signs of bad news that nobody has to interpret. The AI step looks for bad news too, and
 * now and then it misses some. It takes only one of the two to keep it out of an email.
 */
const BAD_NEWS: [OffLimits, RegExp][] = [
  [
    "job_cuts",
    /\b(?:lay-?offs?|laid off|laying off|job cuts?|made redundant|(?:job|staff|voluntary|compulsory|\d+) redundancies|headcount (?:reduction|down)|(?:cut|cuts|cutting|eliminat\w+|slash\w*|shed\w*) (?:\S+ ){0,7}(?:jobs|roles|positions|headcount))\b/i,
  ],
  [
    "security_breach",
    /\b(?:data breach\w*|security (?:breach|incident)|cyber-?\s?attacks?|cyber incident|ransomware|hackers?|hacked)\b/i,
  ],
  [
    "legal_trouble",
    /\b(?:lawsuits?|sued|suing|fined|class[ -]action|indict\w+|subpoena\w*|agree[sd]? to settle|legal settlement)\b/i,
  ],
  [
    "money_trouble",
    /\b(?:bankruptcy|chapter 11|going concern|profit warning|restate\w* (?:its|their) (?:results|financial\w*)|material weakness(?:es)?|net loss)\b/i,
  ],
];

export function badNewsIn(text: string): OffLimits | null {
  return BAD_NEWS.find(([, signs]) => signs.test(text))?.[0] ?? null;
}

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
