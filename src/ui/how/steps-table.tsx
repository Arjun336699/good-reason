import { ENOUGH_POINTS, MOST_POINTS } from "@/process/rules/score";
import { STEPS, type Step } from "@/process/types";
import { STEP_NAMES } from "../words";

const WHAT_HAPPENS: Record<Step, { does: string; by: string }> = {
  records: {
    does: "Did they ask us not to write? Are they a customer, or does a colleague already write to them? Then it stops, before it looks anything up.",
    by: "Code",
  },
  person: {
    does: "Finds out who this is, and if they still work there. If they moved on, or if several people fit, it asks you.",
    by: "Claude",
  },
  news: {
    does: "Reads news, interviews, job ads and company pages of the last 12 months, and copies out the words that matter.",
    by: "Claude",
  },
  proof: {
    does: "Looks for each quote on the page it came from, word for word. What isn't there is struck out.",
    by: "Code",
  },
  reason: {
    does: `Claude says what each finding is about. Code turns that into points and picks the best one. Under ${ENOUGH_POINTS} of ${MOST_POINTS}, nothing gets written.`,
    by: "Claude and code",
  },
  draft: {
    does: "Claude writes 50 to 80 words around that one reason. Code checks each name and number against the sources, and a second Claude reads it as the person who would get it.",
    by: "Claude and code",
  },
  review: {
    does: "You read it next to its sources, change what you like, and approve or skip it. Nothing is ever sent from here.",
    by: "You",
  },
};

/** The whole process on one sheet: what each step does, and who does it. */
export function StepsTable() {
  return (
    <ol className="divide-y divide-rule rounded-sheet bg-sheet shadow-sheet">
      {STEPS.map((step, index) => {
        const { does, by } = WHAT_HAPPENS[step];
        return (
          <li
            key={step}
            className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3 gap-y-0.5 px-5 py-3.5 sm:px-6 md:grid-cols-[1.25rem_8rem_minmax(0,1fr)_8.5rem]"
          >
            <span aria-hidden className="text-ink-3 tabular-nums">
              {index + 1}
            </span>
            <h3 className="font-semibold">{STEP_NAMES[step]}</h3>
            <p className="max-w-[44rem] text-ink-2 max-md:col-start-2">
              {does}
            </p>
            <p
              className={`text-small leading-[1.4375rem] max-md:col-start-2 md:text-right ${by === "You" ? "font-semibold text-you" : "text-ink-3"}`}
            >
              {by}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
