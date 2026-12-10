import { spawnSync } from "node:child_process";

const target = new URL(process.env.DATABASE_URL ?? "");
if (!/^\/kours_fr_vtc(?:_test_[a-z0-9]+)?$/.test(target.pathname)) {
  throw new Error("La migration France doit cibler la base kours_fr_vtc.");
}
const result = spawnSync(process.execPath, [
  "node_modules/prisma/build/index.js", "migrate", "deploy", "--schema=packages/db/france/schema.prisma",
], { stdio: "inherit" });
process.exitCode = result.status ?? 1;
