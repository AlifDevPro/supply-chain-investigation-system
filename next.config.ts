import type { NextConfig } from "next";

import { existsSync, readFileSync } from "node:fs";
import { features } from "./src/app/docs/content";

// Only explicitly public routes enter the showcase manifest.
const apiPaths = ["signals","mcp","assistant/ask","notifications","activity-flow","auth/google","auth/google/callback",
  "integrations/[provider]/connect","integrations/[provider]/callback","docs-status"];
const endpoints = apiPaths.flatMap(path => {
  const file = "src/app/api/" + path + "/route.ts";
  const source = existsSync(file) ? readFileSync(file, "utf8") : "";
  const verbs = Array.from(source.matchAll(/export async function (GET|POST|DELETE)\(/g), m => m[1]);
  return verbs.length ? [verbs.join(" / ") + " /api/" + path] : [];
});
const available = features.filter(([,path]) => existsSync("src/app/(workspace)/" + path + "/page.tsx")).map(([name])=>name);

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_DOCS_MANIFEST: JSON.stringify({available,endpoints}) },
  reactStrictMode: true,
  poweredByHeader: false,
  // `next dev` otherwise appends a block to the project's AGENTS.md. That file is human-owned.
  agentRules: false,
  experimental: {
    agentUpgrade: "security",
  },
};

export default nextConfig;
