import { startServer } from "./serve.mjs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = dirname(fileURLToPath(import.meta.url));
const { server, port } = await startServer(0);

const child = spawn(process.execPath, [join(root, "smoke.mjs")], {
  stdio: "inherit",
  env: {
    ...process.env,
    SMOKE_BASE_URL: `http://127.0.0.1:${port}`,
    SMOKE_REQUIRE_RELEASE: "1",
  },
});

const code = await new Promise((resolve) => child.on("exit", resolve));
await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
process.exit(code ?? 1);
