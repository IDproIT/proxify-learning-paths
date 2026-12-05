import { KEY_VARS } from "../llm.js";

/**
 * Environment for spawning the CLI in tests: the real environment minus every LLM key and
 * LP_* setting, so a test can never reach a real provider. The agent is off unless a test
 * passes its own LP_AGENT / LP_LLM_* values in `extra`.
 */
export function cliEnv(home: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const name of [...KEY_VARS, "LP_LLM_BASE_URL", "LP_LLM_MODEL", "LP_LLM_TIMEOUT_MS", "LP_LLM_PROVIDER", "LP_AGENT"]) {
    delete env[name];
  }
  return { ...env, LP_AGENT: "off", LEARNING_PATHS_HOME: home, ...extra };
}
