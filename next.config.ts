import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // The local database loads its own WebAssembly file, which must stay outside the bundle.
  serverExternalPackages: ["@electric-sql/pglite"],
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        // Runs name real people, so no search engine should list them.
        { key: "X-Robots-Tag", value: "noindex" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
      ],
    },
  ],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
