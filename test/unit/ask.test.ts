import { afterAll, beforeAll, expect, it, vi } from "vitest";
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

it("asks again when no answer comes in time", async () => {
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  vi.spyOn(AbortSignal, "timeout").mockImplementationOnce(() => timeout(50));
  goWrong("person", "never_ends");
  const { value } = await ask({
    system: "You make sure",
    prompt: "Nobody we know",
    schema: z.object({ is_private_person: z.boolean() }),
    effort: "low",
    // The rep could stop it at any time. Then the time limit has to hold as well.
    signal: new AbortController().signal,
  });
  expect(value.is_private_person).toBe(true);
  expect(requests).toHaveLength(2);
}, 20_000);
