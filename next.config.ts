import type { NextConfig } from "next";

// Cache Components is off on purpose: almost every screen in this app is per-user
// and must show live attendance, so standard dynamic rendering is the simpler, safer fit.
const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  poweredByHeader: false,
};

export default nextConfig;
