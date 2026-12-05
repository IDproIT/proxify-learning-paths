#!/usr/bin/env node
import { createMockServer, MOCK_API_KEY, MOCK_MODES } from "./mock-llm.js";
import type { MockMode } from "./mock-llm.js";

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i === -1 ? undefined : args[i + 1];
};
const port = Number(flag("--port") ?? 8787);
const mode = (flag("--mode") ?? "ok") as MockMode;
if (!MOCK_MODES.includes(mode) || !Number.isInteger(port)) {
  console.error(`Usage: demo:mock [--port 8787] [--mode ${MOCK_MODES.join("|")}]`);
  process.exit(1);
}

createMockServer({ mode }).listen(port, "127.0.0.1", () => {
  console.log("MOCK LLM server - NOT a real model. Replies come from keyword rules and templates.");
  console.log(`Listening on http://127.0.0.1:${port}/v1  (mode: ${mode})`);
  console.log("");
  console.log("In another terminal:");
  console.log(`  export LP_LLM_API_KEY=${MOCK_API_KEY}`);
  console.log(`  export LP_LLM_BASE_URL=http://127.0.0.1:${port}/v1`);
  console.log("  npm start -- path generate");
  console.log("");
  console.log("Press Ctrl+C to stop.");
});
