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

/** US dollars per million tokens, checked December 2026. */
type Price = {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
};

const PRICES: Record<string, Price> = {
  "claude-opus-5-6": { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  // Two that may step in when a safety check stops the first one.
  "claude-opus-5": { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
  "claude-opus-4-8": { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
  "claude-sonnet-5-6": {
    input: 2,
    output: 10,
    cacheRead: 0.1,
    cacheWrite: 2.5,
  },
  "claude-haiku-5-5": {
    input: 0.1,
    output: 0.5,
    cacheRead: 0.01,
    cacheWrite: 0.125,
  },
};
/** Dearer than any of these, so that a budget never runs over because of a new model. */
const UNKNOWN: Price = {
  input: 10,
  output: 50,
  cacheRead: 1,
  cacheWrite: 12.5,
};
const PER_SEARCH = 10 / 1000;

export type Usage = {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens: number | null;
  cache_read_input_tokens: number | null;
  server_tool_use: { web_search_requests: number } | null;
};

export function costOf(model: string, usage: Usage): Cost {
  const price = PRICES[model] ?? UNKNOWN;
  const cached = usage.cache_creation_input_tokens ?? 0;
  const reread = usage.cache_read_input_tokens ?? 0;
  const written = usage.output_tokens;
  const searches = usage.server_tool_use?.web_search_requests ?? 0;
  const forTokens =
    usage.input_tokens * price.input +
    cached * price.cacheWrite +
    reread * price.cacheRead +
    written * price.output;
  return {
    usd: forTokens / 1_000_000 + searches * PER_SEARCH,
    searches,
    tokens: { read: usage.input_tokens + cached, reread, written },
  };
}
