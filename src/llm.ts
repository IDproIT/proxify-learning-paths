import { setTimeout as sleep } from "node:timers/promises";

export const DEFAULT_TIMEOUT_MS = 15_000;
export const DEFAULT_RETRY_DELAY_MS = 600;

/** Documented OpenAI-compatible base URLs (both serve POST {base}/chat/completions). */
export const OPENAI_BASE_URL = "https://api.openai.com/v1";
export const XAI_BASE_URL = "https://api.x.ai/v1";

/** Default models per provider, taken from each provider's model documentation. */
export const OPENAI_DEFAULT_MODEL = "gpt-5.4-mini";
export const XAI_DEFAULT_MODEL = "grok-4.7";

/** API key variables, in priority order. */
export const KEY_VARS = ["LP_LLM_API_KEY", "OPENAI_API_KEY", "XAI_API_KEY", "GROK_API_KEY"] as const;
const XAI_KEY_VARS: readonly string[] = ["XAI_API_KEY", "GROK_API_KEY"];

export type LlmEnv = Readonly<Record<string, string | undefined>>;

export interface LlmConfig {
  /** Secret. Never log, print or store this value. */
  readonly apiKey: string;
  readonly baseUrl: string;
  readonly model: string;
  readonly timeoutMs: number;
  readonly retryDelayMs: number;
}

export type ConfigResult =
  | { readonly ok: true; readonly config: LlmConfig }
  | { readonly ok: false; readonly reason: string };

export type LlmFailureKind =
  | "no-key"
  | "auth"
  | "rate-limit"
  | "timeout"
  | "server"
  | "network"
  | "http"
  | "bad-json"
  | "bad-shape";

/** An LLM failure. `reason` is safe to show: it never contains the key or response bodies. */
export class LlmError extends Error {
  override readonly name = "LlmError";
  constructor(
    readonly kind: LlmFailureKind,
    readonly reason: string,
    readonly status?: number,
  ) {
    super(reason);
  }
}

export interface ChatMessage {
  readonly role: "system" | "user";
  readonly content: string;
}

/** Minimal client contract so tests and callers can inject their own. */
export interface LlmClient {
  readonly model: string;
  /** Send messages and return the reply parsed as JSON. Throws LlmError on any failure. */
  completeJson(messages: readonly ChatMessage[]): Promise<unknown>;
}

const OFF_VALUES = new Set(["off", "0", "false", "no", "disabled"]);

/** Reason the agent is switched off by flag or LP_AGENT, or undefined when it is enabled. */
export function agentDisabledReason(env: LlmEnv, noAgentFlag: boolean): string | undefined {
  if (noAgentFlag) return "disabled by --no-agent";
  const value = env["LP_AGENT"]?.trim().toLowerCase();
  if (value !== undefined && OFF_VALUES.has(value)) return "disabled by LP_AGENT=off";
  return undefined;
}

function parseTimeout(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") return DEFAULT_TIMEOUT_MS;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_TIMEOUT_MS;
}

/** Resolve the LLM configuration from environment variables. */
export function resolveLlmConfig(env: LlmEnv): ConfigResult {
  let apiKey: string | undefined;
  let keyVar: string | undefined;
  for (const name of KEY_VARS) {
    const value = env[name]?.trim();
    if (value) {
      apiKey = value;
      keyVar = name;
      break;
    }
  }
  if (apiKey === undefined || keyVar === undefined) {
    return {
      ok: false,
      reason: "no API key set, see LP_LLM_API_KEY",
    };
  }

  const customBase = env["LP_LLM_BASE_URL"]?.trim();
  const baseUrl = (customBase || (XAI_KEY_VARS.includes(keyVar) ? XAI_BASE_URL : OPENAI_BASE_URL)).replace(
    /\/+$/,
    "",
  );
  let host: string;
  try {
    host = new URL(baseUrl).hostname;
  } catch {
    return { ok: false, reason: "LP_LLM_BASE_URL is not a valid URL" };
  }

  const model =
    env["LP_LLM_MODEL"]?.trim() || (host === "api.x.ai" || host.endsWith(".x.ai") ? XAI_DEFAULT_MODEL : OPENAI_DEFAULT_MODEL);

  return {
    ok: true,
    config: {
      apiKey,
      baseUrl,
      model,
      timeoutMs: parseTimeout(env["LP_LLM_TIMEOUT_MS"]),
      retryDelayMs: DEFAULT_RETRY_DELAY_MS,
    },
  };
}

function formatSeconds(ms: number): string {
  return `${Math.round(ms / 100) / 10}s`.replace(/\.0s$/, "s");
}

const AUTH_HINT = /api[ _-]?key|authenticat|unauthori[sz]ed/i;

/**
 * Classify an HTTP failure. The body is only used to recognise a bad key (some providers,
 * including xAI, answer an invalid key with HTTP 400); it is never shown or stored.
 */
function httpError(status: number, body = ""): LlmError {
  if (status === 401 || status === 403 || (status === 400 && AUTH_HINT.test(body))) {
    return new LlmError("auth", `invalid or unauthorized API key, HTTP ${status}`, status);
  }
  if (status === 429) return new LlmError("rate-limit", "rate limited, HTTP 429", status);
  if (status >= 500) return new LlmError("server", `server error, HTTP ${status}`, status);
  return new LlmError("http", `request rejected, HTTP ${status}`, status);
}

function networkReason(err: unknown): string {
  const code = (err as { cause?: { code?: unknown } } | undefined)?.cause?.code;
  return typeof code === "string" && /^[A-Z0-9_]+$/.test(code)
    ? `network error ${code}`
    : "network error";
}

/** Pull the assistant text out of an OpenAI-compatible chat completion body. */
function assistantText(data: unknown): string {
  const choices = (data as { choices?: unknown } | null)?.choices;
  const message = Array.isArray(choices)
    ? (choices[0] as { message?: { content?: unknown } } | undefined)?.message
    : undefined;
  const content = message?.content;
  if (typeof content === "string" && content.trim() !== "") return content;
  if (Array.isArray(content)) {
    const text = content
      .map((part) => (typeof part === "object" && part !== null ? (part as { text?: unknown }).text : undefined))
      .filter((t): t is string => typeof t === "string")
      .join("");
    if (text.trim() !== "") return text;
  }
  throw new LlmError("bad-shape", "unexpected response shape, no message content");
}

/** Parse model text as JSON, tolerating code fences and surrounding prose. */
export function extractJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch {
        // fall through to the error below
      }
    }
    throw new LlmError("bad-json", "malformed response, not valid JSON");
  }
}

async function requestOnce(
  config: LlmConfig,
  body: Record<string, unknown>,
  fetchImpl: typeof fetch,
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    const response = await fetchImpl(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) {
      const body = response.status === 400 ? (await response.text().catch(() => "")).slice(0, 2000) : "";
      if (response.status !== 400) await response.body?.cancel().catch(() => undefined);
      throw httpError(response.status, body);
    }
    let data: unknown;
    try {
      data = await response.json();
    } catch (err) {
      if (controller.signal.aborted) throw err;
      throw new LlmError("bad-json", "malformed response, not valid JSON");
    }
    return assistantText(data);
  } catch (err) {
    if (err instanceof LlmError) throw err;
    if (controller.signal.aborted) {
      throw new LlmError("timeout", `timeout after ${formatSeconds(config.timeoutMs)}`);
    }
    throw new LlmError("network", networkReason(err));
  } finally {
    clearTimeout(timer);
  }
}

const isTransient = (err: LlmError): boolean =>
  err.kind === "rate-limit" || err.kind === "server" || err.kind === "network";

/**
 * OpenAI-compatible chat completions client on native fetch.
 * One retry on 429, 5xx or network errors; JSON mode is dropped once if the
 * server rejects `response_format`. Timeouts are not retried.
 */
export function createChatClient(config: LlmConfig, fetchImpl: typeof fetch = fetch): LlmClient {
  return {
    model: config.model,
    async completeJson(messages) {
      const build = (jsonMode: boolean): Record<string, unknown> => ({
        model: config.model,
        messages,
        ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
      });
      let jsonMode = true;
      let retried = false;
      for (;;) {
        try {
          return extractJson(await requestOnce(config, build(jsonMode), fetchImpl));
        } catch (err) {
          if (!(err instanceof LlmError)) throw err;
          if (jsonMode && err.kind === "http" && (err.status === 400 || err.status === 422)) {
            jsonMode = false;
            continue;
          }
          if (!retried && isTransient(err)) {
            retried = true;
            await sleep(config.retryDelayMs);
            continue;
          }
          throw err;
        }
      }
    },
  };
}
