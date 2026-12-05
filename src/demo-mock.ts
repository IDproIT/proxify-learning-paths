#!/usr/bin/env node
import { createMockServer, MOCK_API_KEY, MOCK_MODES } from "./mock-llm.js";
import type { MockMode, MockProvider } from "./mock-llm.js";

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i === -1 ? undefined : args[i + 1];
};
const port = Number(flag("--port") ?? 8787);
const mode = (flag("--mode") ?? "ok") as MockMode;
const provider = (flag("--provider") ?? "openai") as MockProvider;
if (!MOCK_MODES.includes(mode) || (provider !== "openai" && provider !== "anthropic") || !Number.isInteger(port)) {
  console.error(
    `Usage: demo:mock [--port 8787] [--mode ${MOCK_MODES.join("|")}] [--provider openai|anthropic]`,
  );
  process.exit(1);
}

const server = createMockServer({ mode });
server.on("error", (err: NodeJS.ErrnoException) => {
  console.error(
    err.code === "EADDRINUSE"
      ? `Port ${port} is already in use. Try: npm run demo:mock -- --port ${port + 1}`
      : `Could not start the mock server: ${err.message}`,
  );
  process.exit(1);
});
server.listen(port, "127.0.0.1", () => {
  const kind = provider === "anthropic" ? "Anthropic Messages API" : "OpenAI-compatible";
  console.log(`MOCK LLM server (${kind}) - NOT a real model. Replies come from keyword rules and templates.`);
  console.log(`Listening on http://127.0.0.1:${port}/v1  (mode: ${mode}, provider: ${provider})`);
  console.log("");
  console.log("In another terminal:");
  if (provider === "anthropic") {
    console.log(`  export LP_LLM_PROVIDER=anthropic`);
    console.log(`  export ANTHROPIC_API_KEY=${MOCK_API_KEY}`);
  } else {
    console.log(`  export LP_LLM_API_KEY=${MOCK_API_KEY}`);
  }
  console.log(`  export LP_LLM_BASE_URL=http://127.0.0.1:${port}/v1`);
  console.log("  npm start -- path generate");
  console.log("");
  console.log("Press Ctrl+C to stop.");
});
