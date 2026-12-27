import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  it,
  vi,
} from "vitest";
import { z } from "zod";
import { ask } from "@/process/gemini";
import {
  goWrong,
  requests,
  resetFake,
  startFake,
  wakeUp,
} from "../fake-gemini/server";

let stop: () => Promise<void>;
beforeAll(async () => {
  const fake = await startFake();
  process.env.GOOGLE_GEMINI_BASE_URL = fake.url;
  stop = fake.stop;
});
afterAll(() => stop());
beforeEach(() => {
  resetFake();
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout"],
    shouldAdvanceTime: true,
  });
});
afterEach(() => vi.useRealTimers());

const HER_PAGE = "https://corvane.example/about/leadership";
const CLOSED_PAGE = "https://foodbusiness.example/corvane-third-quarter";

/** Asks who somebody is, and gives up after so many silences. */
function who(prompt: string, patience?: number) {
  const [onRetry, onActivity] = [vi.fn(), vi.fn()];
  const answer = ask({
    system: "You make sure",
    prompt,
    schema: z.object({ is_private_person: z.boolean() }),
    effort: "low",
    web: "search",
    patience,
    onRetry,
    onActivity,
    // The rep could stop it at any time. Then the time limit has to hold as well.
    signal: new AbortController().signal,
  });
  return { answer, onRetry, onActivity };
}
const sent = (count: number) =>
  vi.waitFor(() => expect(requests).toHaveLength(count));

it("asks a second time when Gemini goes silent, and says so", async () => {
  goWrong("person", "goes_silent");
  const { answer, onRetry } = who("Nobody we know");
  await sent(1);
  await vi.advanceTimersByTimeAsync(5_000);
  expect((await answer).value.is_private_person).toBe(true);
  expect(onRetry.mock.calls).toEqual([["Gemini went silent."]]);
  expect(requests).toHaveLength(2);
});

it("still takes the answer of a question that had gone silent", async () => {
  goWrong("person", "goes_silent", 2);
  const { answer } = who("Nobody we know");
  await sent(1);
  await vi.advanceTimersByTimeAsync(5_000);
  await sent(2);
  const [wakeTheFirst] = wakeUp;
  wakeTheFirst();
  expect((await answer).value.is_private_person).toBe(true);
  expect(requests).toHaveLength(2);
});

it("gives up on one question after a few silences, and not on the account", async () => {
  goWrong("person", "goes_silent", 2);
  const { answer } = who("Nobody we know", 2);
  const failure = expect(answer).rejects.toMatchObject({
    message: "Gemini went silent.",
    mayWork: "another_question",
  });
  await sent(1);
  await vi.advanceTimersByTimeAsync(5_000);
  await sent(2);
  await vi.advanceTimersByTimeAsync(6_000);
  await failure;
  expect(requests).toHaveLength(2);
});

it("counts the searches of a try that fell silent", async () => {
  const usual = await who("Dana Whitlock").answer;
  goWrong("person", "goes_silent_midway");
  const { answer, onActivity } = who("Dana Whitlock");
  await vi.waitFor(() =>
    expect(onActivity.mock.lastCall).toMatchObject([{ kind: "suggestions" }]),
  );
  await vi.advanceTimersByTimeAsync(5_000);
  const { cost } = await answer;
  expect(cost.searches).toBe(2 * usual.cost.searches);
  expect(cost.usd).toBeGreaterThan(usual.cost.usd);
});

/** Asks about one page. */
function about(page: string, patience?: number) {
  const [onRetry, onActivity] = [vi.fn(), vi.fn()];
  const answer = ask({
    system: "You copy",
    prompt: `Page: ${page}`,
    schema: z.object({ headline: z.string().nullable() }),
    effort: "low",
    web: { page },
    patience,
    onRetry,
    onActivity,
  });
  return { answer, onRetry, onActivity };
}

it("asks about a page again sooner, and tells only when that is no use", async () => {
  goWrong("copy", "goes_silent", 2);
  const { answer, onRetry } = about(HER_PAGE, 3);
  await sent(1);
  await vi.advanceTimersByTimeAsync(3_000);
  await sent(2);
  expect(onRetry).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(4_000);
  expect((await answer).opened).toEqual([HER_PAGE]);
  expect(onRetry.mock.calls).toEqual([["Gemini went silent."]]);
  expect(requests).toHaveLength(3);
});

it("takes an answer from the page it asked about", async () => {
  const { value, opened } = await about(HER_PAGE).answer;
  expect(value.headline).toBe("Leadership team | Corvane Foods");
  expect(opened).toEqual([HER_PAGE]);
});

it("takes none when that page doesn't open, and shows that it tried", async () => {
  const { answer, onActivity } = about(CLOSED_PAGE);
  await expect(answer).rejects.toMatchObject({
    message: "The page didn't open.",
    mayWork: "another_question",
  });
  expect(onActivity.mock.calls).toMatchObject([
    [{ kind: "page", url: CLOSED_PAGE }],
  ]);
  expect(requests).toHaveLength(1);
});

it("asks again when Gemini opens another page, and doesn't show that one", async () => {
  goWrong("copy", "opens_another_page");
  const { answer, onRetry, onActivity } = about(HER_PAGE);
  await vi.waitFor(() => expect(onRetry).toHaveBeenCalled());
  await vi.advanceTimersByTimeAsync(1_500);
  expect((await answer).opened).toEqual([HER_PAGE]);
  expect(onRetry.mock.calls).toEqual([["Gemini went to another page."]]);
  expect(onActivity.mock.calls).toMatchObject([
    [{ kind: "page", url: HER_PAGE, problem: null }],
  ]);
});

it("ends a question when Gemini has read the page and looks for more elsewhere", async () => {
  goWrong("copy", "goes_on_to_another_page");
  await expect(about(HER_PAGE).answer).rejects.toMatchObject({
    message: "Gemini went to another page.",
    mayWork: "another_question",
  });
  expect(requests).toHaveLength(1);
});
