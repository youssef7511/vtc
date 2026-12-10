import path from "node:path";
import type { NextConfig } from "next";

const root = path.resolve(process.cwd(), "../..");

const config: NextConfig = {
  agentRules: false,
  devIndicators: false,
  transpilePackages: ["@kours/pricing", "@kours/ride-fsm"],
  turbopack: { root },
  outputFileTracingRoot: root,
};

export default config;
