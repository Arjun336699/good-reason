import { expect, it } from "vitest";
import { costOf } from "@/process/cost";

it("counts what Google charges for", () => {
  const cost = costOf("gemini-4-hydrogen", {
    total_input_tokens: 10_000,
    total_cached_tokens: 4_000,
    total_tool_use_tokens: 20_000,
    total_output_tokens: 1_000,
    total_thought_tokens: 2_000,
    grounding_tool_count: [{ type: "google_search", count: 3 }],
  });
  expect(cost.tokens).toEqual({ read: 26_000, reread: 4_000, written: 3_000 });
  expect(cost.usd).toBeCloseTo(0.039 + 0.0003 + 0.0225 + 0.042, 6);
});

it("counts a model it doesn't know as a dear one", () => {
  const usage = { total_input_tokens: 1_000_000 };
  expect(costOf("gemini-9", usage).usd).toBeGreaterThan(
    costOf("gemini-4-carbon", usage).usd,
  );
});
