import { spawn } from "node:child_process";
import { readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const files = (await readdir(root))
  .filter((name) => name.endsWith(".test.mjs"))
  .map((name) => join(root, name));

if (files.length === 0) {
  console.error("No hay pruebas en tests/.");
  process.exit(1);
}

const child = spawn(process.execPath, ["--test", ...files], { stdio: "inherit" });
child.on("exit", (code) => {
  process.exit(code ?? 1);
});
