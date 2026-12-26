import type {
  About,
  Finding,
  Judgement,
  Link,
  OffLimits,
  Points,
} from "../types";
import { ageInDays } from "./dates";

/**
 * How a finding earns its place. AI says what a finding is about and whether it touches a
 * problem we solve. This table turns those labels into points, so the same labels always
 * give the same choice, and a rep can see why one reason beat another.
 */
export const STORY_POINTS: Record<About, number> = {
  said_it: 4,
  about_them: 3,
  their_team: 2,
  their_company: 1,
};

export const LINK_POINTS: Record<Link, number> = {
  names_it: 3,
  makes_it_likely: 2,
  none: 0,
};

export const FRESH_POINTS = [
  { days: 30, points: 3 },
  { days: 90, points: 2 },
  { days: 180, points: 1 },
  { days: 365, points: 0 },
] as const;

/** Older than this is not news. */
export const MAX_AGE_DAYS = 365;
/** Below this, the process writes nothing. */
export const ENOUGH_POINTS = 5;
export const MOST_POINTS = 10;
/** Bad news this recent asks the rep to look before approving. */
export const CAUTION_DAYS = 90;
/** Without a good reason today, this is when it's worth looking again. */
export const LOOK_AGAIN_DAYS = 60;

/** Nobody checked the age of something the rep pasted, so it gets the middle score. */
const PASTED_POINTS = 2;

export function freshPoints(
  finding: Pick<Finding, "date" | "url">,
  dateConfirmed: boolean,
  today: Date,
): number {
  if (finding.url === null) return PASTED_POINTS;
  const age = ageInDays(finding.date, today);
  if (age === null || !dateConfirmed) return 0;
  return FRESH_POINTS.find((step) => age <= step.days)?.points ?? 0;
}

export function score(
  finding: Finding,
  labels: { about: About; link: Link },
  dateConfirmed: boolean,
  today: Date,
): Points {
  const story = STORY_POINTS[labels.about];
  const link = LINK_POINTS[labels.link];
  const fresh = freshPoints(finding, dateConfirmed, today);
  return { story, link, fresh, total: story + link + fresh };
}

/** The findings that are the person's own public words. Only of those an email may say so. */
export const ownWordsIn = (judgements: Judgement[]): string[] =>
  judgements
    .filter(({ points }) => points.story === STORY_POINTS.said_it)
    .map(({ id }) => id);

export const OFF_LIMITS_WORDS: Record<OffLimits, string> = {
  job_cuts: "job cuts",
  legal_trouble: "legal trouble",
  money_trouble: "money trouble",
  security_breach: "a security breach",
  accident: "an accident",
  scandal: "a scandal",
  health: "someone's health",
  family: "someone's family",
  politics: "politics",
};

/** Why a finding can't be the reason to write, or null when it can. */
export function ruledOut(
  points: Points,
  {
    link,
    offLimits,
    saysWho,
    longAgo,
  }: {
    link: Link;
    offLimits: OffLimits | null;
    saysWho: boolean;
    longAgo: boolean;
  },
): string | null {
  if (offLimits)
    return `Never a reason to write: ${OFF_LIMITS_WORDS[offLimits]}`;
  if (!saysWho) return "The quote doesn't say who it is about";
  if (longAgo) return "A story from years ago";
  if (link === "none") return "Nothing to do with what we sell";
  if (points.total < ENOUGH_POINTS) {
    return `Too weak: ${points.total} of ${MOST_POINTS} points, and ${ENOUGH_POINTS} is the least`;
  }
  return null;
}

/** Best first. A tie goes to the more personal story, then to the fresher one. */
export function byStrength(
  a: { points: Points },
  b: { points: Points },
): number {
  return (
    b.points.total - a.points.total ||
    b.points.story - a.points.story ||
    b.points.fresh - a.points.fresh
  );
}
