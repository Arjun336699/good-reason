import type { Contact, Playbook } from "./types";

/**
 * The seller the app starts with is Lab0, described only with what its public site says.
 * Each proof point carries the exact words and the page they come from (read 30 December 2026).
 * Another team would replace this one file, or edit it on the Playbook page.
 */
export const DEFAULT_PLAYBOOK: Playbook = {
  company: "Lab0",
  whatWeDo:
    "Lab0 gives consulting firms and system integrators AI agents that draft requirements, configure business software such as Oracle and Dynamics, and run tests. The firm's own consultants approve every change and keep the client.",
  problems: [
    {
      id: "senior",
      name: "Projects wait for a few senior consultants",
      signs:
        "Talks about project start dates, mobilization, utilization, hiring or freeing senior consultants, a full backlog, or delivery teams that are stretched.",
    },
    {
      id: "late",
      name: "Issues in an implementation found too late",
      signs:
        "Talks about rework, missed requirements, conflicting answers from stakeholders, discovery workshops, scope changes, or issues discovered during testing.",
    },
    {
      id: "testing",
      name: "Testing that holds up go-live",
      signs:
        "Talks about user acceptance testing, UAT, regression tests, test scripts, quarterly updates or delayed go-lives in ERP projects.",
    },
    {
      id: "margin",
      name: "Fixed-price projects that squeeze the margin",
      signs:
        "Talks about fixed-price or fixed-bid projects, overruns, gross margin, lower prices for implementations, hours and rates, or keeping the gains from AI.",
    },
    {
      id: "bids",
      name: "Bids and scoping that take too much effort",
      signs:
        "Talks about proposals, RFPs, scoping, statements of work or win rates for ERP projects.",
    },
    {
      id: "migration",
      name: "Old ERP systems that have to move",
      signs:
        "Talks about migration from Oracle E-Business Suite, older SAP or older Dynamics versions, cloud ERP moves, or data migration.",
    },
  ],
  proofs: [
    {
      id: "P1",
      problemIds: ["testing", "late", "senior"],
      text: "On one Adobe project for a large bank, Lab0 cut user testing from three months to two weeks.",
      quote: "Lab0 cut journey UAT from three months to two weeks.",
      url: "https://lab0.ai/case-study-adobe-aem",
    },
    {
      id: "P2",
      problemIds: ["margin", "bids", "migration", "senior"],
      text: "With Lab0, the firm's own consultants approve every change before it goes live.",
      quote: "Your consultants approve every change before it goes live.",
      url: "https://lab0.ai",
    },
  ],
  voice:
    "Plain and short, like a note between people who run projects. Their work first, ours second. No praise and no hype. Never suggest that consultants will be replaced.",
  neverSay: [
    "I hope this finds you well",
    "I hope this email",
    "touch base",
    "circle back",
    "reaching out",
    "reach out",
    "came across",
    "quick question",
    "quick call",
    "pick your brain",
    "love what you",
    "impressed",
    "impressive",
    "congrats",
    "congratulations",
    "game-changer",
    "game changer",
    "cutting-edge",
    "revolutionize",
    "revolutionise",
    "streamline",
    "leverage",
    "unlock",
    "supercharge",
    "seamless",
    "synergy",
    "best-in-class",
    "world-class",
    "pain point",
    "thought leader",
    "replace your consultants",
    "10x",
    "I noticed",
    "I saw that",
    "I just read",
  ],
  sender: {
    name: "Sam",
    title: "Go-to-market",
  },
};

/** Made-up records, so that the first step has something to say no to. */
export function defaultContacts(today: Date): Omit<Contact, "id">[] {
  const daysAgo = (days: number) =>
    new Date(today.getTime() - days * 86_400_000).toISOString().slice(0, 10);
  return [
    {
      name: "Tomas Reyes",
      company: "Halden Freight",
      email: null,
      standing: "do_not_write",
      owner: null,
      lastTouch: daysAgo(74),
      note: "Answered our first email with “please take me off your list”.",
    },
    {
      name: "Ingrid Solberg",
      company: "Norfjord Shipping",
      email: "ingrid.solberg@norfjord.example",
      standing: "open",
      owner: "Priya",
      lastTouch: daysAgo(6),
      note: "Waiting for an answer to a first email.",
    },
    {
      name: "*",
      company: "Calder & Rowe",
      email: null,
      standing: "customer",
      owner: "Daniel",
      lastTouch: daysAgo(12),
      note: "Since March. Daniel looks after them.",
    },
  ];
}
