/** What one or more calls used, and what that came to. */
export type Cost = {
  usd: number;
  searches: number;
  /** `reread` came from the cache, at a fraction of the price. */
  tokens: { read: number; reread: number; written: number };
};

export const NOTHING: Cost = {
  usd: 0,
  searches: 0,
  tokens: { read: 0, reread: 0, written: 0 },
};

export function plus(a: Cost, b: Cost): Cost {
  return {
    usd: a.usd + b.usd,
    searches: a.searches + b.searches,
    tokens: {
      read: a.tokens.read + b.tokens.read,
      reread: a.tokens.reread + b.tokens.reread,
      written: a.tokens.written + b.tokens.written,
    },
  };
}

/** US dollars per million tokens, checked December 2026. Thinking counts as output. */
type Price = { input: number; cached: number; output: number };

const PRICES: Record<string, Price> = {
  "gemini-3.1-flash-lite": { input: 0.25, cached: 0.025, output: 1.5 },
  "gemini-3.5-flash-lite": { input: 0.3, cached: 0.03, output: 2.5 },
  "gemini-4-hydrogen": { input: 1.5, cached: 0.075, output: 7.5 },
  "gemini-4-neon": { input: 3, cached: 0.15, output: 15 },
  "gemini-4-carbon": { input: 4, cached: 0.2, output: 20 },
};
/** Dearer than any of these, so that a budget never runs over because of a new model. */
const UNKNOWN: Price = { input: 10, cached: 1, output: 50 };
/** The first 5,000 searches a month are free. Counting them all keeps the budget safe. */
const PER_SEARCH = 14 / 1000;

export const costOfSearches = (searches: number): Cost => ({
  ...NOTHING,
  usd: searches * PER_SEARCH,
  searches,
});

/** What Google reports for one answer. A count that is missing is zero. */
export type Usage = {
  total_input_tokens?: number;
  /** The part of the input that came from the cache. */
  total_cached_tokens?: number;
  /** What searches and pages put in front of it. */
  total_tool_use_tokens?: number;
  total_output_tokens?: number;
  total_thought_tokens?: number;
  grounding_tool_count?: { type?: string; count?: number }[];
};

export function costOf(model: string, usage: Usage): Cost {
  const price = PRICES[model] ?? UNKNOWN;
  const reread = usage.total_cached_tokens ?? 0;
  const read =
    (usage.total_input_tokens ?? 0) -
    reread +
    (usage.total_tool_use_tokens ?? 0);
  const written =
    (usage.total_output_tokens ?? 0) + (usage.total_thought_tokens ?? 0);
  const searches =
    usage.grounding_tool_count?.find(({ type }) => type === "google_search")
      ?.count ?? 0;
  const forTokens =
    read * price.input + reread * price.cached + written * price.output;
  return {
    usd: forTokens / 1_000_000 + searches * PER_SEARCH,
    searches,
    tokens: { read, reread, written },
  };
}
