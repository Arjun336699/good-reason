import { wordsOnly } from "./text";

const DAY_MS = 86_400_000;

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

type Parts = { year: number; month: number | null; day: number | null };

export function parseDate(text: string | null): Parts | null {
  const match = text?.trim().match(/^(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = match[2] ? Number(match[2]) : null;
  const day = match[3] ? Number(match[3]) : null;
  if (month !== null && (month < 1 || month > 12)) return null;
  if (day !== null && (day < 1 || day > 31)) return null;
  return { year, month, day };
}

/**
 * Days between the date and today. A date without a day counts from the start of its
 * month (or year), so a vague date never looks fresher than it can be shown to be.
 */
export function ageInDays(date: string | null, today: Date): number | null {
  const parts = parseDate(date);
  if (!parts) return null;
  const start = Date.UTC(parts.year, (parts.month ?? 1) - 1, parts.day ?? 1);
  return Math.floor((today.getTime() - start) / DAY_MS);
}

/** True when the page itself prints this date, in any common way of writing it. */
export function dateIsOnPage(date: string | null, page: string): boolean {
  const parts = parseDate(date);
  if (!parts) return false;
  const words = ` ${wordsOnly(page)} `;
  const { year, month, day } = parts;
  if (month === null) return words.includes(` ${year} `);

  const long = MONTHS[month - 1];
  const names = [
    long,
    long.slice(0, 3),
    ...(long === "september" ? ["sept"] : []),
  ];
  const two = (n: number) => String(n).padStart(2, "0");

  if (day === null) {
    return names.some(
      (name) =>
        words.includes(` ${name} ${year} `) ||
        new RegExp(` ${name} \\d{1,2}(?:st|nd|rd|th)? ${year} `).test(words) ||
        words.includes(` ${year} ${two(month)} `),
    );
  }
  const numeric = [
    `${year} ${two(month)} ${two(day)}`,
    `${two(month)} ${two(day)} ${year}`,
    `${two(day)} ${two(month)} ${year}`,
    `${month} ${day} ${year}`,
    `${day} ${month} ${year}`,
  ];
  if (numeric.some((form) => words.includes(` ${form} `))) return true;
  if (words.includes(` ${year} ${two(month)} ${two(day)}t`)) return true;
  const dayForms = [
    `${day}`,
    two(day),
    `${day}st`,
    `${day}nd`,
    `${day}rd`,
    `${day}th`,
  ];
  return names.some((name) =>
    dayForms.some(
      (d) =>
        words.includes(` ${name} ${d} ${year} `) ||
        words.includes(` ${d} ${name} ${year} `) ||
        words.includes(` ${d} of ${name} ${year} `),
    ),
  );
}

/** Search engines report a page's age as "April 30, 2026" or "3 days ago". */
export function datesAgree(
  date: string | null,
  pageAge: string | null,
  today: Date,
): boolean {
  const age = ageInDays(date, today);
  if (age === null || !pageAge) return false;
  const ago = pageAge.match(/(\d+)\s+(hour|day|week|month|year)s?\s+ago/i);
  let pageDays: number;
  if (ago) {
    const unit = { hour: 1 / 24, day: 1, week: 7, month: 30.4, year: 365 }[
      ago[2].toLowerCase() as "hour"
    ];
    pageDays = Number(ago[1]) * unit;
  } else {
    const parsed = Date.parse(pageAge);
    if (Number.isNaN(parsed)) return false;
    pageDays = (today.getTime() - parsed) / DAY_MS;
  }
  // A month is close enough: news is often dated a few days after the event.
  return Math.abs(pageDays - age) <= 31;
}

export function addDays(date: Date, days: number): string {
  return new Date(date.getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

/** "12 days ago", "in March 2026". For people, not for sorting. */
export function describeAge(date: string | null, today: Date): string {
  const parts = parseDate(date);
  const age = ageInDays(date, today);
  if (!parts || age === null) return "no date";
  if (parts.day !== null && age >= 0 && age < 45) {
    if (age === 0) return "today";
    if (age === 1) return "yesterday";
    return `${age} days ago`;
  }
  if (parts.month === null) return `in ${parts.year}`;
  const name = MONTHS[parts.month - 1];
  return `in ${name[0].toUpperCase()}${name.slice(1)} ${parts.year}`;
}
