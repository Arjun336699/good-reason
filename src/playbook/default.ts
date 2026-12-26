import type { Contact, Playbook } from "./types";

/**
 * The seller in the demo is Zamp, described only with what its public site says.
 * Each proof point carries the exact words and the page they come from (read 26 December 2026).
 * Another team would replace this one file, or edit it on the Playbook page.
 */
export const DEFAULT_PLAYBOOK: Playbook = {
  company: "Zamp",
  whatWeDo:
    "Zamp gives finance and operations teams AI employees that run a process from start to finish, and bring in a person when a decision needs one.",
  problems: [
    {
      id: "invoices",
      name: "Invoices handled by hand",
      signs:
        "Talks about accounts payable, invoice entry, matching, approvals or late payments. Many suppliers or several ERP systems. Hiring for accounts payable or shared services.",
    },
    {
      id: "close",
      name: "A slow, manual month-end close",
      signs:
        "Talks about closing the books, journal entries, reconciliations, reclassifications, inventory calculations, spreadsheets or audit work. Many legal entities, often after acquisitions.",
    },
    {
      id: "purchasing",
      name: "Purchase requests that wait for checks",
      signs:
        "Talks about slow buying, purchase requisitions, supplier onboarding or buying rules that people skip.",
    },
    {
      id: "disputes",
      name: "Card disputes and chargebacks piling up",
      signs:
        "Card or payment volume is growing. Talks about disputes, chargebacks or fraud operations. Hiring dispute analysts.",
    },
    {
      id: "compliance",
      name: "Compliance checks that need many analysts",
      signs:
        "Talks about anti-money-laundering, know-your-customer checks, regulatory reporting or alert backlogs at a bank or payments company.",
    },
    {
      id: "growth",
      name: "More work landing on the same back office",
      signs:
        "Just bought a company, opened new markets, is bringing finance work into one team, or is changing its finance system. Wants to grow without the back office growing at the same speed.",
    },
  ],
  proofs: [
    {
      id: "P1",
      problemIds: ["invoices", "growth"],
      text: "At a grocery technology company, getting an invoice from the inbox into Oracle went from one to two weeks to one or two days.",
      quote:
        "Before Zamp, an invoice took one to two weeks to move from the AP inbox into Oracle. It now takes roughly 1-2 days.",
      url: "https://www.zamp.ai/case-studies/grocery-tech-ap-invoice-processing",
    },
    {
      id: "P2",
      problemIds: ["close", "growth"],
      text: "At a Fortune 500 fintech, fewer than 10% of the close items Zamp handled needed a person, and every SOX check passed.",
      quote:
        "Fewer than 10% of items required human review, and every SOX check passed.",
      url: "https://www.zamp.ai/case-studies/fortune-500-fintech-accounting-monthly-close",
    },
    {
      id: "P3",
      problemIds: ["purchasing"],
      text: "At a Fortune 500 biotech, checking a purchase request went from days to about 35 minutes.",
      quote:
        "A validation that used to take days now takes 30 to 35 minutes per PR",
      url: "https://www.zamp.ai/case-studies/fortune-500-biotech-purchase-requisition-validation",
    },
    {
      id: "P4",
      problemIds: ["disputes"],
      text: "At a digital bank, looking into a card dispute went from 10 to 15 minutes to under 2.",
      quote:
        "Dispute investigation drops from 10 to 15 minutes to under 2 minutes.",
      url: "https://www.zamp.ai/case-studies/digital-bank-card-chargebacks",
    },
    {
      id: "P5",
      problemIds: ["compliance"],
      text: "An American multinational bank made its AML investigations six times more efficient.",
      quote:
        "An American multinational bank made AML investigations 6x more efficient with Zamp",
      url: "https://www.zamp.ai/case-studies/multinational-bank-l2-aml-investigations",
    },
    {
      id: "P6",
      problemIds: ["compliance"],
      text: "A UK bank now fixes regulatory reporting errors nearly six times faster.",
      quote:
        "We helped a UK bank resolve regulatory reporting errors nearly 6x faster",
      url: "https://www.zamp.ai/case-studies/uk-bank-emir-regulatory-reporting-exceptions",
    },
  ],
  voice:
    "Plain and short, like a note to a colleague you respect. Their work first, ours second. No praise and no hype.",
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
    "I noticed",
    "I saw that",
    "I just read",
  ],
  sender: { name: "Sam", title: "Account executive" },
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
