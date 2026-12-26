import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "@/process/actions";
import { workOnDesk } from "@/process/engine";
import { costsOf } from "@/process/history";
import { buildView } from "@/process/view";
import { db } from "@/store/db";
import { createRun, eventsAfter, HEARTBEAT_MS, loadRun } from "@/store/runs";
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
    // A search that broke off isn't left waiting.
    expect(view.activity.every((a) => a.ok !== null)).toBe(true);
  });

  it("asks again when it was too busy to start", async () => {
    goWrong("person", "busy", 5);
    const { run } = await start(dana);
    expect(run.status).toBe("ready");
  });

  it.each([
    ["declined", 1, "Gemini declined to answer."],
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

  it("is tried once more when Google stops it, and then goes without", async () => {
    goWrong("copy", "recited");
    const once = await start(dana);
    expect(once.view.person?.source?.checked).toBe(true);

    goWrong("copy", "declined");
    const never = await start(dana);
    expect(never.run.status).toBe("ready");
    expect(never.view.person?.source?.checked).toBe(false);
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

describe("the daily budget", () => {
  const spent = async () => {
    const database = await db();
    const [{ usd }] = await database.query<{ usd: number }>(
      "select coalesce(sum(usd), 0) as usd from spend",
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

  it("counts what it held when a run is stopped in the middle of an answer", async () => {
    vi.useFakeTimers({ toFake: ["setInterval"] });
    const before = await spent();
    goWrong("person", "never_ends");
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
    expect((await spent()) - before).toBeCloseTo(0.5, 5);
  });

  it("starts nothing when there is no room left for a whole run", async () => {
    process.env.DAILY_BUDGET_USD = String((await spent()) + 0.4);
    const { run, view } = await start(
      prospect("Dana Whitlock", "Corvane Foods"),
    );
    expect(run.status).toBe("failed");
    expect(view.failure).toContain("Today's budget for research is used up");
    expect(requests).toEqual([]);
  });
});
