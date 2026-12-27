import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "@/process/actions";
import { workOnDesk } from "@/process/engine";
import { costsOf, historyOf } from "@/process/history";
import { buildView } from "@/process/view";
import { db } from "@/store/db";
import { createRun, eventsAfter, HEARTBEAT_MS, loadRun } from "@/store/runs";
import { BROKEN_OFF_USD } from "@/store/spend";
import { goWrong, requests } from "../fake-gemini/server";
import { decide, desk, prospect, start, withDesk } from "./setup";

withDesk();

describe("when Gemini has a bad day", () => {
  const dana = prospect("Dana Whitlock", "Corvane Foods");

  it("puts an answer together that comes in two parts", async () => {
    goWrong("person", "comes_in_two_parts");
    const { run, view } = await start(dana);
    expect(run.status).toBe("ready");
    expect(view.person?.since).toBe("2023-04");
    // Both parts are paid for.
    const usual = await start(dana);
    const [[, inTwoParts], [, inOne]] = await Promise.all(
      [run.id, usual.id].map(
        async (id) => costsOf(await eventsAfter(id, 0))[0],
      ),
    );
    expect(inTwoParts).toBeGreaterThan(inOne);
  });

  it("goes by the last version of an answer, not by an earlier one", async () => {
    const usual = await start(dana);
    goWrong("news", "has_a_first_version");
    const hasty = await start(dana);
    expect(hasty.view.findings).toEqual(usual.view.findings);
  });

  it("finds on a second look whom the first one missed", async () => {
    goWrong("person", "finds_nobody");
    const { run } = await start(dana);
    expect(run.status).toBe("ready");
    expect(requests.filter((r) => r.step === "person")).toHaveLength(2);
  });

  it("says when a search didn't work", async () => {
    goWrong("news", "search_fails");
    const { run, view } = await start(dana);
    expect(run.status).toBe("ready");
    expect(view.activity).toContainEqual(
      expect.objectContaining({
        kind: "search",
        ok: false,
        note: "The search didn't work",
      }),
    );
  });

  it.each([
    ["half an answer", "stops_halfway"],
    ["a dropped connection", "connection_drops"],
    ["a busy moment in the middle of an answer", "busy_midway"],
  ] as const)("asks again after %s", async (_, trouble) => {
    goWrong("person", trouble);
    const { run, view } = await start(dana);
    expect(run.status).toBe("ready");
    expect(requests.filter((r) => r.step === "person")).toHaveLength(2);
    // A search that broke off isn't left waiting, and none is listed twice.
    expect(view.activity.every((a) => a.ok !== null)).toBe(true);
    const listed = view.activity.map((a) => `${a.step}, ${a.text}, ${a.url}`);
    expect(listed).toHaveLength(new Set(listed).size);
  });

  it("tells the rep why it asks again, until the next sign of life", async () => {
    goWrong("person", "connection_drops");
    const { id } = await start(dana);
    const events = await eventsAfter(id, 0);
    const again = events.findIndex(({ body }) => body.kind === "asked_again");
    const troubleAfter = (n: number) =>
      buildView(events.slice(0, n)).steps[1].trouble;
    expect(troubleAfter(again)).toBeNull();
    expect(troubleAfter(again + 1)).toBe("The connection to Gemini dropped.");
    expect(troubleAfter(again + 2)).toBeNull();
  });

  it("asks again when it was too busy to start", async () => {
    goWrong("person", "busy", 5);
    const { run } = await start(dana);
    expect(run.status).toBe("ready");
  });

  it.each([
    ["declined", 1, "Gemini declined to answer."],
    ["not_accepted", 1, "Gemini didn't accept the request."],
    ["no_credit", 1, "The Gemini account is out of credit."],
    ["wrong_key", 1, "The Gemini API key isn't valid."],
    [
      "no_search",
      5,
      "This Gemini key can't search the web. That needs billing, which is set up in Google AI Studio.",
    ],
  ] as const)("says so in plain words, and can be tried again: %s", async (trouble, times, words) => {
    goWrong("person", trouble, times);
    const { id, run, view } = await start(dana);
    expect(run.status).toBe("failed");
    expect(view.failure).toBe(words);
    const again = await decide(id, { do: "try_again" });
    expect(again.run.status).toBe("ready");
    expect(again.view.failure).toBeNull();
  });
});

describe("the second reading of a page", () => {
  const dana = prospect("Dana Whitlock", "Corvane Foods");

  it("doesn't know the quote it is there to check", async () => {
    await start(dana);
    const prompt = requests.find(
      (r) => r.step === "copy" && r.prompt.includes("treasuryweekly"),
    )?.prompt;
    expect(prompt).toContain('- "We still key in", ');
    expect(prompt).not.toContain("nine thousand");
  });

  it("is tried once more when Google stops it", async () => {
    goWrong("copy", "recited");
    const { view } = await start(dana);
    expect(view.person?.source?.checked).toBe(true);
    expect(requests.slice(0, 4).map((r) => r.step)).toEqual([
      "person",
      "copy",
      "copy",
      "news",
    ]);
  });

  it("asks Google when a site keeps AI tools out, and tells the rep", async () => {
    const { id, view } = await start(dana);
    const { proof } = view.findings.find((f) => f.finding.id === "F3") ?? {};
    expect(proof).toMatchObject({ ok: true, fromGoogle: true });
    expect(view.activity).toContainEqual(
      expect.objectContaining({
        text: "foodbusiness.example",
        ok: false,
        note: "The page is behind a paywall",
      }),
    );
    const { prompt = "" } =
      requests.find((r) => r.step === "copy_from_search") ?? {};
    expect(prompt).toContain(
      "- Corvane Foods Food Business Corvane Foods raised",
    );
    expect(prompt).not.toContain("private-label");
    const record = historyOf(await eventsAfter(id, 0));
    expect(record.map(({ what }) => what)).toContain(
      "Found the quote for “Raised its outlook for the year” again, word for word, in what Google shows of the page",
    );
  });

  it.each([
    "declined",
    "not_accepted",
  ] as const)("does without when Google doesn't have the page either: %s", async (trouble) => {
    goWrong("copy", trouble);
    goWrong("copy_from_search", trouble);
    const { run, view } = await start(dana);
    expect(run.status).toBe("ready");
    expect(view.person?.source?.checked).toBe(false);
  });

  it("starts again with the pages, and not with the search", async () => {
    const { id } = await start(prospect("John Murphy", "", "CFO"));
    goWrong("copy", "no_credit");
    const broken = await decide(id, {
      do: "answer",
      option: "person-0",
      text: "",
    });
    expect(broken.run.status).toBe("failed");
    const again = await decide(id, { do: "try_again" });
    expect(again.run.status).toBe("ready");
    expect(requests.filter((r) => r.step === "news")).toHaveLength(1);
  });
});

describe("an interview that doesn't open", () => {
  it("goes by what Google shows of it, without the stories from years ago", async () => {
    goWrong("read", "not_accepted");
    const { id } = await start(prospect("Marcus Oyelaran", "Brightline Rail"));
    const { run, view } = await decide(id, {
      do: "answer",
      option: "person-0",
      text: "",
    });
    expect(run.status).toBe("ready");
    expect(
      view.findings.map(({ finding, judgement }) => [
        finding.title,
        judgement?.ruledOut,
      ]),
    ).toEqual([
      ["Bringing 40 billing teams together", null],
      ["Cut the close from nine days to four", "A story from years ago"],
    ]);
    // Whoever writes the email doesn't even get to see it.
    const { prompt = "" } = requests.find((r) => r.step === "draft") ?? {};
    expect(prompt).toContain("40 clinics");
    expect(prompt).not.toContain("nine days");
  });
});

describe("the daily budget", () => {
  const spent = async () => {
    const database = await db();
    const [{ usd }] = await database.query<{ usd: number }>(
      "select coalesce(sum(usd), 0) as usd from day_cost",
    );
    return Number(usd);
  };

  afterEach(() => {
    process.env.DAILY_BUDGET_USD = "1000";
  });

  it("holds money back while a run works, and only keeps what it cost", async () => {
    const before = await spent();
    const { run } = await start(prospect("Dana Whitlock", "Corvane Foods"));
    expect((await spent()) - before).toBeCloseTo(run.costUsd, 5);
  });

  it("counts a little for what is broken off when a run is stopped", async () => {
    vi.useFakeTimers({ toFake: ["setInterval"] });
    const before = await spent();
    goWrong("person", "goes_silent");
    const id = await createRun(desk, prospect("Dana Whitlock"));
    const work = workOnDesk(desk);
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    const run = await loadRun(id);
    if (run) await act(run, { do: "stop" });
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);
    await work;
    vi.useRealTimers();

    expect((await loadRun(id))?.status).toBe("stopped");
    expect(buildView(await eventsAfter(id, 0)).failure).toBeNull();
    expect((await spent()) - before).toBeCloseTo(BROKEN_OFF_USD, 5);
  });

  it("starts nothing when there is no room left for a whole run", async () => {
    process.env.DAILY_BUDGET_USD = String((await spent()) + 0.4);
    const { run, view } = await start(
      prospect("Dana Whitlock", "Corvane Foods"),
    );
    expect(run.status).toBe("failed");
    expect(view.failure).toContain("There's no room for another run");
    expect(requests).toEqual([]);
  });
});
