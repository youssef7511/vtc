import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const [command, ...options] = process.argv.slice(2);
if (!/^\/kours_fr_vtc(?:_test_[a-z0-9]+)?$/.test(new URL(process.env.DATABASE_URL ?? "").pathname)) {
  throw new Error("Kours France doit cibler une base France dédiée.");
}
const webPackage = createRequire(new URL("../apps/web/package.json", import.meta.url));
const args = [webPackage.resolve("next/dist/bin/next"), command];
if (command !== "build") args.push("--hostname", process.env.KOURS_BIND_HOST || "127.0.0.1");
const server = spawn(process.execPath, [...args, ...options], {
  cwd: fileURLToPath(new URL("../apps/web/", import.meta.url)),
  stdio: "inherit",
  env: command === "dev" ? { ...process.env, KOURS_DEMO: "1" } : process.env,
});
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => server.kill(signal));
}
server.on("close", (code) => { process.exitCode = code ?? 1; });
