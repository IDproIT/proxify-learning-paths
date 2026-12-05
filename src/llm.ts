import { setTimeout as sleep } from "node:timers/promises";

export const DEFAULT_TIMEOUT_MS = 15_000;
export const DEFAULT_RETRY_DELAY_MS = 600;

/** Documented provider base URLs. OpenAI and xAI serve POST {base}/chat/completions. */
export const OPENAI_BASE_URL = "https://api.openai.com/v1";
export const XAI_BASE_URL = "https://api.x.ai/v1";
/** Anthropic Messages API base (`POST {base}/messages`). From Anthropic's official API overview. */
export const ANTHROPIC_BASE_URL = "https://api.anthropic.com/v1";

/**
 * Default models per provider, taken from each provider's official model documentation.
 * Anthropic: `claude-haiku-5-5` is documented for classification, extraction and routing.
 * Override with LP_LLM_MODEL.
 */
export const OPENAI_DEFAULT_MODEL = "gpt-5.4-mini";
export const XAI_DEFAULT_MODEL = "grok-4.7";
export const ANTHROPIC_DEFAULT_MODEL = "claude-haiku-5-5";

/**
 * Latest Anthropic API version from the official versioning page
 * (https://platform.claude.com/docs/en/api/versioning). Sent as `anthropic-version`.
 */
export const ANTHROPIC_VERSION = "2026-10-21";

/** Required `max_tokens` on the Messages API. A fixed cap for these short JSON jobs. */
export const ANTHROPIC_MAX_TOKENS = 2048;

export type LlmProvider = "openai" | "xai" | "anthropic";

/** API key variables (used to strip keys from test environments). */
export const KEY_VARS = [
  "LP_LLM_API_KEY",
  "OPENAI_API_KEY",
  "ANTHROPIC_API_KEY",
  "XAI_API_KEY",
  "GROK_API_KEY",
] as const;

export type LlmEnv = Readonly<Record<string, string | undefined>>;

export interface LlmConfig {
  readonly provider: LlmProvider;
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
    readonly provider?: LlmProvider,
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
  readonly provider: LlmProvider;
  readonly model: string;
  /** Send messages and return the reply parsed as JSON. Throws LlmError on any failure. */
  completeJson(messages: readonly ChatMessage[]): Promise<unknown>;
}

const OFF_VALUES = new Set(["off", "0", "false", "no", "disabled"]);
const PROVIDERS = new Set<string>(["openai", "xai", "anthropic"]);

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

function trimmed(env: LlmEnv, name: string): string | undefined {
  const value = env[name]?.trim();
  return value ? value : undefined;
}

function isProvider(value: string): value is LlmProvider {
  return PROVIDERS.has(value);
}

function hostnameOf(url: string): string | undefined {
  try {
    return new URL(url).hostname;
  } catch {
    return undefined;
  }
}

function providerFromHost(host: string): LlmProvider {
  if (host === "api.anthropic.com" || host.endsWith(".anthropic.com")) return "anthropic";
  if (host === "api.x.ai" || host.endsWith(".x.ai")) return "xai";
  return "openai";
}

function defaultBaseUrl(provider: LlmProvider): string {
  if (provider === "anthropic") return ANTHROPIC_BASE_URL;
  if (provider === "xai") return XAI_BASE_URL;
  return OPENAI_BASE_URL;
}

function defaultModel(provider: LlmProvider): string {
  if (provider === "anthropic") return ANTHROPIC_DEFAULT_MODEL;
  if (provider === "xai") return XAI_DEFAULT_MODEL;
  return OPENAI_DEFAULT_MODEL;
}

function keyHint(provider: LlmProvider): string {
  if (provider === "anthropic") return "LP_LLM_API_KEY or ANTHROPIC_API_KEY";
  if (provider === "xai") return "LP_LLM_API_KEY, XAI_API_KEY or GROK_API_KEY";
  return "LP_LLM_API_KEY or OPENAI_API_KEY";
}

/**
 * Key for a resolved provider: LP_LLM_API_KEY always wins, then the provider's own variable.
 */
function keyForProvider(env: LlmEnv, provider: LlmProvider): string | undefined {
  const generic = trimmed(env, "LP_LLM_API_KEY");
  if (generic) return generic;
  if (provider === "anthropic") return trimmed(env, "ANTHROPIC_API_KEY");
  if (provider === "openai") return trimmed(env, "OPENAI_API_KEY");
  return trimmed(env, "XAI_API_KEY") ?? trimmed(env, "GROK_API_KEY");
}

/**
 * When no LP_LLM_PROVIDER or decisive base URL is set, infer from keys.
 * Several keys: LP_LLM_API_KEY (OpenAI-compatible) > OPENAI_API_KEY > ANTHROPIC_API_KEY >
 * XAI_API_KEY > GROK_API_KEY.
 */
function inferProviderFromKeys(env: LlmEnv): LlmProvider | undefined {
  if (trimmed(env, "LP_LLM_API_KEY") || trimmed(env, "OPENAI_API_KEY")) return "openai";
  if (trimmed(env, "ANTHROPIC_API_KEY")) return "anthropic";
  if (trimmed(env, "XAI_API_KEY") || trimmed(env, "GROK_API_KEY")) return "xai";
  return undefined;
}

/**
 * Resolve the LLM configuration from environment variables.
 *
 * Provider detection (first match):
 * 1. LP_LLM_PROVIDER=anthropic|openai|xai
 * 2. LP_LLM_BASE_URL host: api.anthropic.com → anthropic, api.x.ai → xai, else openai-compatible
 * 3. Infer from which keys are set (see inferProviderFromKeys)
 *
 * The key is then LP_LLM_API_KEY if set, otherwise the chosen provider's own variable.
 */
export function resolveLlmConfig(env: LlmEnv): ConfigResult {
  const rawProvider = env["LP_LLM_PROVIDER"]?.trim().toLowerCase();
  let provider: LlmProvider | undefined;
  if (rawProvider) {
    if (!isProvider(rawProvider)) {
      return { ok: false, reason: "unknown LP_LLM_PROVIDER, use anthropic, openai or xai" };
    }
    provider = rawProvider;
  }

  const customBase = env["LP_LLM_BASE_URL"]?.trim();
  let baseUrl: string | undefined;
  if (customBase) {
    const host = hostnameOf(customBase);
    if (host === undefined) return { ok: false, reason: "LP_LLM_BASE_URL is not a valid URL" };
    baseUrl = customBase.replace(/\/+$/, "");
    provider ??= providerFromHost(host);
  }

  provider ??= inferProviderFromKeys(env);
  if (provider === undefined) {
    return { ok: false, reason: "no API key set, see LP_LLM_API_KEY" };
  }

  const apiKey = keyForProvider(env, provider);
  if (apiKey === undefined) {
    return { ok: false, reason: `no API key set for ${provider}, see ${keyHint(provider)}` };
  }

  return {
    ok: true,
    config: {
      provider,
      apiKey,
      baseUrl: baseUrl ?? defaultBaseUrl(provider),
      model: env["LP_LLM_MODEL"]?.trim() || defaultModel(provider),
      timeoutMs: parseTimeout(env["LP_LLM_TIMEOUT_MS"]),
      retryDelayMs: DEFAULT_RETRY_DELAY_MS,
    },
  };
}

function formatSeconds(ms: number): string {
  return `${Math.round(ms / 100) / 10}s`.replace(/\.0s$/, "s");
}

const AUTH_HINT = /api[ _-]?key|authenticat|unauthori[sz]ed/i;

/** Read Anthropic's documented error.type (`{type:'error', error:{type, message}}`) only. */
function anthropicErrorType(body: string): string | undefined {
  try {
    const parsed: unknown = JSON.parse(body);
    const type = (parsed as { error?: { type?: unknown } } | null)?.error?.type;
    return typeof type === "string" ? type : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Classify an HTTP failure. The body is only used to recognise a bad key or an Anthropic
 * error type; it is never shown or stored.
 */
function httpError(status: number, body = "", provider?: LlmProvider): LlmError {
  const anthType = provider === "anthropic" ? anthropicErrorType(body) : undefined;
  if (
    status === 401 ||
    status === 403 ||
    anthType === "authentication_error" ||
    anthType === "permission_error" ||
    (status === 400 && AUTH_HINT.test(body))
  ) {
    return new LlmError("auth", `invalid or unauthorized API key, HTTP ${status}`, status, provider);
  }
  if (status === 429 || anthType === "rate_limit_error") {
    return new LlmError("rate-limit", "rate limited, HTTP 429", status, provider);
  }
  if (status === 529 || anthType === "overloaded_error") {
    return new LlmError("server", "overloaded, HTTP 529", status, provider);
  }
  if (status >= 500) return new LlmError("server", `server error, HTTP ${status}`, status, provider);
  return new LlmError("http", `request rejected, HTTP ${status}`, status, provider);
}

function networkReason(err: unknown): string {
  const code = (err as { cause?: { code?: unknown } } | undefined)?.cause?.code;
  return typeof code === "string" && /^[A-Z0-9_]+$/.test(code)
    ? `network error ${code}`
    : "network error";
}

/** Pull the assistant text out of an OpenAI-compatible chat completion body. */
function assistantText(data: unknown, provider?: LlmProvider): string {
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
  throw new LlmError("bad-shape", "unexpected response shape, no message content", undefined, provider);
}

/**
 * Pull text out of an Anthropic Messages API body (`content[].text`).
 * Documented at https://platform.claude.com/docs/en/api/messages
 */
function anthropicText(data: unknown, provider: LlmProvider): string {
  const content = (data as { content?: unknown } | null)?.content;
  if (!Array.isArray(content)) {
    throw new LlmError("bad-shape", "unexpected response shape, no text content", undefined, provider);
  }
  const text = content
    .map((block) => {
      if (typeof block !== "object" || block === null) return undefined;
      const item = block as { type?: unknown; text?: unknown };
      return item.type === "text" && typeof item.text === "string" ? item.text : undefined;
    })
    .filter((t): t is string => t !== undefined)
    .join("");
  if (text.trim() === "") {
    throw new LlmError("bad-shape", "unexpected response shape, no text content", undefined, provider);
  }
  return text;
}

/** Parse model text as JSON, tolerating code fences and surrounding prose. */
export function extractJson(text: string, provider?: LlmProvider): unknown {
  const trimmedText = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(trimmedText);
  } catch {
    const start = trimmedText.indexOf("{");
    const end = trimmedText.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(trimmedText.slice(start, end + 1));
      } catch {
        // fall through to the error below
      }
    }
    throw new LlmError("bad-json", "malformed response, not valid JSON", undefined, provider);
  }
}

async function postJson(
  config: LlmConfig,
  path: string,
  headers: Record<string, string>,
  body: Record<string, unknown>,
  fetchImpl: typeof fetch,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    const response = await fetchImpl(`${config.baseUrl}${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) {
      const readBody = config.provider === "anthropic" || response.status === 400;
      const errBody = readBody ? (await response.text().catch(() => "")).slice(0, 2000) : "";
      if (!readBody) await response.body?.cancel().catch(() => undefined);
      throw httpError(response.status, errBody, config.provider);
    }
    try {
      return await response.json();
    } catch (err) {
      if (controller.signal.aborted) throw err;
      throw new LlmError("bad-json", "malformed response, not valid JSON", undefined, config.provider);
    }
  } catch (err) {
    if (err instanceof LlmError) throw err;
    if (controller.signal.aborted) {
      throw new LlmError("timeout", `timeout after ${formatSeconds(config.timeoutMs)}`, undefined, config.provider);
    }
    throw new LlmError("network", networkReason(err), undefined, config.provider);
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
    provider: config.provider,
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
          const data = await postJson(
            config,
            "/chat/completions",
            {
              "content-type": "application/json",
              authorization: `Bearer ${config.apiKey}`,
            },
            build(jsonMode),
            fetchImpl,
          );
          return extractJson(assistantText(data, config.provider), config.provider);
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

/**
 * Anthropic Messages API client on native fetch.
 * JSON is required in the system prompt and the assistant turn is prefilled with `{`,
 * because the Messages API has no response_format. One retry on 429, 529, 5xx or
 * network errors. Timeouts are not retried. No Authorization header is sent.
 */
export function createAnthropicClient(config: LlmConfig, fetchImpl: typeof fetch = fetch): LlmClient {
  return {
    provider: config.provider,
    model: config.model,
    async completeJson(messages) {
      const system = messages
        .filter((m) => m.role === "system")
        .map((m) => m.content)
        .join("\n\n");
      const body: Record<string, unknown> = {
        model: config.model,
        max_tokens: ANTHROPIC_MAX_TOKENS,
        ...(system ? { system } : {}),
        messages: [
          ...messages.filter((m) => m.role === "user").map((m) => ({ role: "user", content: m.content })),
          { role: "assistant", content: "{" },
        ],
      };
      let retried = false;
      for (;;) {
        try {
          const data = await postJson(
            config,
            "/messages",
            {
              "content-type": "application/json",
              "x-api-key": config.apiKey,
              "anthropic-version": ANTHROPIC_VERSION,
            },
            body,
            fetchImpl,
          );
          const raw = anthropicText(data, config.provider);
          const text = raw.trimStart().startsWith("{") ? raw : `{${raw}`;
          return extractJson(text, config.provider);
        } catch (err) {
          if (!(err instanceof LlmError)) throw err;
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

/** Build the client for the resolved provider. */
export function createLlmClient(config: LlmConfig, fetchImpl: typeof fetch = fetch): LlmClient {
  return config.provider === "anthropic"
    ? createAnthropicClient(config, fetchImpl)
    : createChatClient(config, fetchImpl);
}
