import { describe, expect, it } from "vitest";
import type { Contact } from "@/playbook/types";
import { checkRecords } from "@/process/steps/records";

const TODAY = new Date("2026-12-26T09:00:00Z");

const contact = (part: Partial<Contact>): Contact => ({
  id: "1",
  name: "Ada Quill",
  company: "Larkfield Foods",
  email: null,
  standing: "open",
  owner: null,
  lastTouch: null,
  note: null,
  ...part,
});

const check = (company: string, ...contacts: Contact[]) =>
  checkRecords(
    { name: "Ada Quill", company },
    contacts,
    { rep: "Sam", company: "Zamp" },
    TODAY,
  );

describe("may we write to this person?", () => {
  it("lets a stranger through", () => {
    expect(check("Larkfield Foods").stop).toBeNull();
  });

  it("holds a no against every later job, but lets the rep say it's someone else", () => {
    const no = contact({ standing: "do_not_write" });
    expect(check("Larkfield Foods", no).stop?.canOverride).toBe(false);
    expect(check("Another Company", no).stop?.canOverride).toBe(true);
  });

  it("asks when a nickname might hide a no", () => {
    const no = contact({ name: "Adelaide Quill", standing: "do_not_write" });
    const { stop } = check("Larkfield Foods", no);
    expect(stop?.title).toBe("Adelaide Quill asked us not to write");
    expect(stop?.text).toContain("only if Ada Quill is someone else");
    expect(stop?.canOverride).toBe(true);
    expect(check("Another Company", no).stop).toBeNull();
  });

  it("stops for everyone at a customer", () => {
    const customer = contact({ name: "*", standing: "customer" });
    expect(check("Larkfield Foods, Inc.", customer).stop?.title).toBe(
      "Larkfield Foods is already a customer",
    );
    expect(check("Another Company", customer).stop).toBeNull();
  });

  it("doesn't write a cold email to a colleague", () => {
    const { stop } = check("Zamp, Inc.");
    expect(stop?.title).toBe("Ada Quill works at Zamp, like you");
    expect(stop?.canOverride).toBe(true);
  });

  it("sends the rep to the colleague who wrote, for three months", () => {
    const priya = { owner: "Priya", lastTouch: "2026-12-20" };
    const { stop } = check("Larkfield Foods", contact(priya));
    expect(stop?.title).toBe("Priya wrote to Ada Quill 6 days ago");
    expect(stop?.text).toContain("Check with Priya first");
    const old = contact({ ...priya, lastTouch: "2026-08-01" });
    expect(check("Larkfield Foods", old).stop).toBeNull();
  });

  it("knows the rep's own notes from a colleague's", () => {
    const { stop } = check(
      "Larkfield Foods",
      contact({ owner: "Sam", lastTouch: "2026-12-25" }),
    );
    expect(stop?.title).toBe("You wrote to Ada Quill yesterday");
    expect(stop?.text).toContain("Give them time to answer");
  });
});
