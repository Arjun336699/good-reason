import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { z } from "zod";
import { ask } from "@/process/gemini";
import { goWrong, requests, startFake } from "../fake-gemini/server";

let stop: () => Promise<void>;
beforeAll(async () => {
  const fake = await startFake();
  process.env.GOOGLE_GEMINI_BASE_URL = fake.url;
  stop = fake.stop;
});
afterAll(() => stop());
afterEach(() => vi.useRealTimers());

it("asks again when Gemini goes silent, and says so", async () => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout"],
    shouldAdvanceTime: true,
  });
  goWrong("person", "goes_silent");
  const onRetry = vi.fn();
  const answer = ask({
    system: "You make sure",
    prompt: "Nobody we know",
    schema: z.object({ is_private_person: z.boolean() }),
    effort: "low",
    onRetry,
    // The rep could stop it at any time. Then the time limit has to hold as well.
    signal: new AbortController().signal,
  });
  await vi.waitFor(() => expect(requests).toHaveLength(1));
  await vi.advanceTimersByTimeAsync(25_000);
  expect((await answer).value.is_private_person).toBe(true);
  expect(onRetry.mock.calls).toEqual([["Gemini went silent."]]);
  expect(requests).toHaveLength(2);
});
