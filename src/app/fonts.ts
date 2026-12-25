import localFont from "next/font/local";

/**
 * Schibsted Grotesk is ours: the interface and the emails. Newsreader is the outside world:
 * only words quoted from someone else's page are set in it. The second file of each covers
 * names like Łukasz, and is only loaded when one shows up.
 */
const sans = localFont({
  src: "../../node_modules/@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2",
  weight: "400 900",
  variable: "--font-sans-latin",
});

const sansMore = localFont({
  src: "../../node_modules/@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-ext-wght-normal.woff2",
  weight: "400 900",
  variable: "--font-sans-more",
  preload: false,
  adjustFontFallback: false,
});

const quote = localFont({
  src: "../../node_modules/@fontsource-variable/newsreader/files/newsreader-latin-opsz-normal.woff2",
  weight: "200 800",
  variable: "--font-quote-latin",
  preload: false,
  adjustFontFallback: "Times New Roman",
});

const quoteMore = localFont({
  src: "../../node_modules/@fontsource-variable/newsreader/files/newsreader-latin-ext-opsz-normal.woff2",
  weight: "200 800",
  variable: "--font-quote-more",
  preload: false,
  adjustFontFallback: false,
});

export const fonts = [sans, sansMore, quote, quoteMore]
  .map((font) => font.variable)
  .join(" ");
