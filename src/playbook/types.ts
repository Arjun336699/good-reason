/** What a sales team would hand a new rep on day one. Everything the process knows about "us". */

export type Problem = {
  id: string;
  name: string;
  /** What someone who has this problem says or does in public. */
  signs: string;
};

export type ProofPoint = {
  id: string; // P1, P2, …
  problemIds: string[];
  /** The claim as a rep may make it. */
  text: string;
  /** The words on our own site that back it up. */
  quote: string;
  url: string;
};

export type Playbook = {
  company: string;
  whatWeDo: string;
  problems: Problem[];
  proofs: ProofPoint[];
  voice: string;
  neverSay: string[];
  sender: { name: string; title: string };
};

/** One row of our own records. Stands in for the CRM a real team would have. */
export type Contact = {
  id: string;
  name: string; // "*" means everyone at the company
  company: string;
  email: string | null;
  standing: "open" | "do_not_write" | "customer";
  /** Who at our company wrote to them last. */
  owner: string | null;
  lastTouch: string | null; // ISO date
  note: string | null;
};
