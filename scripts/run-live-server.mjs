import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outfile = path.join(root, ".next", "live-server.mjs");
const production = process.argv.includes("--production");

mkdirSync(path.dirname(outfile), { recursive: true });

await esbuild.build({
  absWorkingDir: root,
  entryPoints: ["server.ts"],
  outfile,
  bundle: true,
  platform: "node",
  format: "esm",
  packages: "external",
  alias: { "@": path.join(root, "src") },
  plugins: [
    {
      name: "server-only-noop",
      setup(build) {
        build.onResolve({ filter: /^server-only$/ }, () => ({ path: "server-only", namespace: "server-only-noop" }));
        build.onLoad({ filter: /.*/, namespace: "server-only-noop" }, () => ({ contents: "export {};", loader: "js" }));
      },
    },
  ],
});

const args = [];
if (!production) args.push("--env-file-if-exists=.env.local");
args.push(outfile);

const child = spawn(process.execPath, args, {
  cwd: root,
  stdio: "inherit",
  env: {
    ...process.env,
    NODE_ENV: production ? "production" : process.env.NODE_ENV ?? "development",
  },
});

child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 1);
});
