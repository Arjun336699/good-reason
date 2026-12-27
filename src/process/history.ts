import { MOST_POINTS } from "./rules/score";
import { siteOf } from "./rules/text";
import type { Finding, RunEvent, Step } from "./types";

/**
 * A run as a list of who did what, for anyone who wants to check it afterwards. "Gemini"
 * read or wrote something, "Code" followed a fixed rule, and "You" is the rep.
 */
export type Entry = {
  seq: number;
  at: string;
  who: "Gemini" | "Code" | "You";
  what: string;
  /** The page it is about, and what to call it. */
  page: { url: string; site: string } | null;
};

type Line = Pick<Entry, "who" | "what"> & Partial<Pick<Entry, "page">>;
/** A page, as the events name it. */
type Place = { url: string | null; site?: string } | null;

export function historyOf(events: RunEvent[]): Entry[] {
  const findings = new Map<string, Finding>();
  return events.flatMap((event, index) => {
    const { seq, at, body } = event;
    if (body.kind === "finding") findings.set(body.finding.id, body.finding);
    // What comes right after an answer only carries it out.
    const answered = events[index - 1]?.body.kind === "answer";
    const line = describe(event, findings, answered);
    return line ? [{ seq, at, page: null, ...line }] : [];
  });
}

/** What each step cost in US dollars, in the order of the run. */
export function costsOf(events: RunEvent[]): [Step, number][] {
  const costs = new Map<Step, number>();
  for (const { step, body } of events) {
    if (body.kind !== "cost") continue;
    costs.set(step, (costs.get(step) ?? 0) + body.cost.usd);
  }
  return [...costs];
}

/** How many searches those costs hold. Google charges for them one by one. */
export function searchesIn(events: RunEvent[]): number {
  return events.reduce(
    (sum, { body }) => sum + (body.kind === "cost" ? body.cost.searches : 0),
    0,
  );
}

const gemini = (what: string, place: Place = null): Line => ({
  who: "Gemini",
  what,
  page: place?.url
    ? { url: place.url, site: siteOf(place.url, place.site) }
    : null,
});
const code = (what: string): Line => ({ who: "Code", what });
const you = (what: string): Line => ({ who: "You", what });

function describe(
  { step, body }: RunEvent,
  findings: Map<string, Finding>,
  answered: boolean,
): Line | null {
  const title = (id: string) => quoted(findings.get(id)?.title ?? id);

  switch (body.kind) {
    case "asked":
      return you(`Asked for ${listed(body.prospect)}`);
    case "answer":
      return you(ANSWERS[step]?.(body.text) ?? `Answered ${quoted(body.text)}`);
    case "searched":
      return gemini(
        body.problem
          ? `Couldn't search for ${quoted(body.query)}. ${body.problem}`
          : `Searched for ${quoted(body.query)}`,
      );
    case "page":
      return gemini(
        body.problem ? `Couldn't read a page. ${body.problem}` : "Read a page",
        body,
      );
    case "asked_again":
      return code(`Asked again. ${body.why}`);
    case "person":
      return answered
        ? null
        : gemini(`Found ${listed(body.person)}`, body.person.source);
    case "prospect":
      return body.why
        ? code(`Went on with ${listed(body.prospect)}. ${body.why}`)
        : null;
    case "question":
      return code(`Stopped to ask. ${body.question.title}`);
    case "finding": {
      const { id, url, publisher } = body.finding;
      return step === "proof"
        ? code(`Put “…” where the quote for ${title(id)} skips a sentence`)
        : gemini(`Found ${title(id)}`, { url, site: publisher });
    }
    case "proof": {
      const { id, ok, problem, fromGoogle } = body.proof;
      return code(
        ok
          ? `Found the quote for ${title(id)} again, word for word${fromGoogle ? ", in what Google shows of the page" : ""}`
          : `Dropped ${title(id)}. ${problem}`,
      );
    }
    case "trap": {
      return body.trap.url
        ? gemini("Left out a line for AI tools", body.trap)
        : code("Left out a line for AI tools in the pasted text");
    }
    case "judged": {
      const { id, points, ruledOut } = body.judgement;
      return code(
        ruledOut
          ? `Ruled out ${title(id)}. ${ruledOut}`
          : `Gave ${title(id)} ${points.total} of ${MOST_POINTS} points`,
      );
    }
    case "caution":
      return code(
        `Asked for care because of ${body.caution.news.map((n) => quoted(n.what)).join(" and ")}`,
      );
    case "picked":
      return answered
        ? null
        : code(`Picked ${title(body.id)} as the reason to write`);
    case "no_draft":
      return code(`Wrote nothing. ${body.noDraft.text}`);
    case "writing": {
      if (body.problems.length === 0) return gemini("Started on a draft");
      const why = body.problems.join(" ");
      return body.byReader
        ? gemini(`Read it as the person who gets it. ${why}`)
        : code(`Turned the draft down. ${why}`);
    }
    case "draft": {
      const { version, subject, editedByRep } = body.draft;
      return editedByRep
        ? you(`Edited the draft, which made version ${version}`)
        : gemini(`Finished version ${version}, ${quoted(subject)}`);
    }
    case "step_finished":
      if (step === "records" && body.tone === "good") {
        return code(`Checked our records. ${body.result}`);
      }
      if (step === "news") return gemini(`Finished looking. ${body.result}`);
      return step === "draft" ? code(body.result) : null;
    case "stopped":
      if (answered) return null;
      return body.stop.byRep
        ? you("Stopped the run")
        : code(`Stopped. ${body.stop.title}`);
    case "decision":
      if (body.decision === "skipped") {
        return you(["Skipped it", body.reason].filter(Boolean).join(". "));
      }
      return you(body.edited ? "Approved it" : "Approved it as written");
    case "failed":
      return code(`Broke off. ${body.message}`);
    case "retry":
      return you("Started it again");
    default:
      return null;
  }
}

const MOST_OF_A_NOTE = 160;

const ANSWERS: Partial<Record<Step, (text: string) => string>> = {
  reason: (text) => text,
  review: (text) => `Asked for a change: ${quoted(text)}`,
  news: (text) =>
    `Added ${quoted(text.length > MOST_OF_A_NOTE ? `${text.slice(0, MOST_OF_A_NOTE).trimEnd()}…` : text)}`,
};

/** Some titles come with quotation marks of their own. */
function quoted(text: string): string {
  return `“${text.trim().replace(/^[“"]|[”"]$/g, "")}”`;
}

function listed(who: { name: string; role: string; company: string }): string {
  return [who.name, who.role, who.company].filter(Boolean).join(", ");
}
