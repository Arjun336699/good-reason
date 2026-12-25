import type { Contact } from "@/playbook/types";
import { ageInDays } from "../rules/dates";
import { couldBeSameName, sameCompany, sameName } from "../rules/names";
import type { Stop } from "../types";

/**
 * Step 1. May we write to this person at all? Our own records answer that, before any
 * money is spent on research. Plain code: "do not write" must never depend on a guess.
 */

/** A colleague's note this recent means the rep should talk to the colleague first. */
const COLLEAGUE_DAYS = 90;

export type RecordsAnswer =
  | { stop: Stop; result: string; email: null }
  | { stop: null; result: string; email: string | null };

export function checkRecords(
  prospect: { name: string; company: string },
  contacts: Contact[],
  /** Who the emails come from. */
  us: { rep: string; company: string },
  today: Date,
): RecordsAnswer {
  const forPerson = contacts.filter(
    (c) =>
      sameName(c.name, prospect.name) &&
      (c.standing === "do_not_write" ||
        !prospect.company ||
        sameCompany(c.company, prospect.company)),
  );
  const forCompany = contacts.filter(
    (c) => c.name === "*" && sameCompany(c.company, prospect.company),
  );
  const matches = [...forPerson, ...forCompany];

  const optedOut =
    matches.find((c) => c.standing === "do_not_write") ??
    contacts.find(
      (c) =>
        c.standing === "do_not_write" &&
        sameCompany(c.company, prospect.company) &&
        couldBeSameName(c.name, prospect.name),
    );
  if (optedOut) {
    const everyone = optedOut.name === "*";
    const sameJob = sameCompany(optedOut.company, prospect.company);
    const certain = everyone || sameName(optedOut.name, prospect.name);
    return stop("On the do-not-write list", {
      title: everyone
        ? `${optedOut.company} asked us not to write`
        : `${optedOut.name} asked us not to write`,
      text: `${on(optedOut.lastTouch)}${optedOut.note ?? ""} ${
        !certain
          ? `Carry on only if ${prospect.name} is someone else.`
          : sameJob
            ? "The process stops here and looks nothing up."
            : `They were at ${optedOut.company} then, and a no still counts after a change of job. Carry on only if this is someone else with the same name.`
      }`,
      canOverride: !(certain && sameJob),
    });
  }

  if (sameCompany(prospect.company, us.company)) {
    return stop("One of us", {
      title: `${prospect.name} works at ${us.company}, like you`,
      text: "Nobody needs a cold email from a colleague. Carry on only to see what it would find.",
      canOverride: true,
    });
  }

  const customer = matches.find((c) => c.standing === "customer");
  if (customer) {
    return stop("Already a customer", {
      title: `${customer.company} is already a customer`,
      text: `${customer.note ?? ""} A cold email would look as if we don't know them.`,
      canOverride: true,
    });
  }

  const recent = matches.find((c) => {
    const age = ageInDays(c.lastTouch, today);
    return c.owner !== null && age !== null && age <= COLLEAGUE_DAYS;
  });
  if (recent) {
    const age = ageInDays(recent.lastTouch, today) ?? 0;
    const when =
      age === 0 ? "today" : age === 1 ? "yesterday" : `${age} days ago`;
    const who =
      recent.owner === us.rep ? "You" : (recent.owner ?? "A colleague");
    return stop(`${who} wrote ${when}`, {
      title: `${who} wrote to ${recent.name === "*" ? recent.company : recent.name} ${when}`,
      text: `${recent.note ?? ""} ${
        who === "You"
          ? "Give them time to answer before you write again."
          : `Check with ${who === "A colleague" ? "them" : who} first, so that two of us don't write to the same person.`
      }`,
      canOverride: true,
    });
  }

  const email = forPerson.find((c) => c.email)?.email ?? null;
  return {
    stop: null,
    result: matches.length
      ? "In our records, and free to write to"
      : "Not on the do-not-write list, and nobody here is in touch",
    email,
  };
}

function stop(result: string, detail: Stop): RecordsAnswer {
  return {
    stop: { ...detail, text: detail.text.replace(/\s+/g, " ").trim() },
    result,
    email: null,
  };
}

function on(date: string | null): string {
  if (!date) return "";
  const day = new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  return `${day}: `;
}
