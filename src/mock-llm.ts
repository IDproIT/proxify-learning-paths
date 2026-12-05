import { createServer } from "node:http";
import type { IncomingHttpHeaders, Server } from "node:http";

/**
 * MOCK LLM server for tests and offline demos.
 * It is NOT a language model: replies come from a few keyword rules and templates.
 * Serves OpenAI-compatible POST /v1/chat/completions and Anthropic-shaped POST /v1/messages.
 */
export type MockMode =
  | "ok"
  | "401"
  | "429"
  | "500"
  | "529"
  | "timeout"
  | "malformed"
  | "unknown-skills"
  | "empty-targets"
  | "tip-urls";

export const MOCK_MODES: readonly MockMode[] = [
  "ok",
  "401",
  "429",
  "500",
  "529",
  "timeout",
  "malformed",
  "unknown-skills",
  "empty-targets",
  "tip-urls",
];

export const MOCK_API_KEY = "mock-key";
export const MOCK_MARK = "MOCK (not a real model)";

export type MockProvider = "openai" | "anthropic";

export interface MockRequestInfo {
  readonly authorized: boolean;
  readonly body: unknown;
  readonly url: string;
  readonly headers: {
    readonly authorization?: string;
    readonly "x-api-key"?: string;
    readonly "anthropic-version"?: string;
    readonly "content-type"?: string;
  };
}

export interface MockOptions {
  readonly mode?: MockMode;
  /** Called once per received chat/messages request. */
  readonly onRequest?: (info: MockRequestInfo) => void;
}

const GOAL_RULES: ReadonlyArray<readonly [RegExp, readonly string[]]> = [
  [/storefront|e-?commerce|online shop|web ?shop|sell online/i, ["Next.js", "PostgreSQL"]],
  [/mobile app|phone app|ios and android/i, ["React Native"]],
  [/machine learning|ml engineer|data scien/i, ["Python", "Pandas", "NumPy", "Machine Learning"]],
  [/back-?end|server-?side|\bapi\b/i, ["Node.js", "PostgreSQL", "REST API"]],
  [/front-?end|web ui|user interface/i, ["React.js", "TypeScript", "CSS", "HTML"]],
  [/devops|deploy|infrastructure|cloud/i, ["Docker", "Kubernetes", "Terraform", "GitHub Actions"]],
  [/automated test|qa\b|quality/i, ["Jest", "Playwright"]],
  [/ai assistant|chatbot|\bllm\b|rag\b/i, ["Python", "LangChain", "OpenAI API", "RAG", "Prompt Engineering"]],
];

function headerValue(headers: IncomingHttpHeaders, name: string): string | undefined {
  const value = headers[name];
  return Array.isArray(value) ? value[0] : value;
}

function lastUserJson(messages: unknown): Record<string, unknown> {
  if (!Array.isArray(messages)) return {};
  const last = [...messages].reverse().find((m) => (m as { role?: string }).role === "user") as
    | { content?: unknown }
    | undefined;
  try {
    const parsed: unknown = JSON.parse(typeof last?.content === "string" ? last.content : "{}");
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function taskOf(body: Record<string, unknown>): "goal" | "tips" | "other" {
  const system = typeof body["system"] === "string" ? body["system"] : "";
  const messages = body["messages"];
  const first = Array.isArray(messages) ? (messages[0] as { content?: unknown } | undefined) : undefined;
  const firstContent = typeof first?.content === "string" ? first.content : "";
  const text = system || firstContent;
  if (text.includes("Task: goal-to-skills")) return "goal";
  if (text.includes("Task: step-tips")) return "tips";
  return "other";
}

function goalReply(mode: MockMode, user: Record<string, unknown>): unknown {
  const goal = typeof user["goal"] === "string" ? user["goal"] : "";
  const valid = new Set(Array.isArray(user["skills"]) ? (user["skills"] as string[]) : []);
  if (mode === "empty-targets") return { targets: [], rationale: `${MOCK_MARK}: nothing matched.` };
  const picked: string[] = [];
  for (const [pattern, names] of GOAL_RULES) {
    if (pattern.test(goal)) picked.push(...names);
  }
  for (const name of valid) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`(^|[^A-Za-z0-9])${escaped}($|[^A-Za-z0-9])`, "i").test(goal)) picked.push(name);
  }
  const targets = [...new Set(picked.filter((n) => valid.has(n)))];
  if (mode === "unknown-skills") targets.push("Quantum Basket Weaving", "next.js", "node.js");
  return { targets, rationale: `${MOCK_MARK}: matched keywords in the goal.` };
}

function tipsReply(mode: MockMode, user: Record<string, unknown>): unknown {
  const steps = Array.isArray(user["steps"]) ? (user["steps"] as Array<Record<string, unknown>>) : [];
  const tips = steps.map((step) => {
    const builds = typeof step["builds_on"] === "string" ? ` It builds on ${step["builds_on"]}.` : "";
    const serves = Array.isArray(step["serves"]) && step["serves"].length > 0 ? ` Needed for ${(step["serves"] as string[]).join(", ")}.` : "";
    const url = mode === "tip-urls" ? " See https://example.invalid/made-up" : "";
    return { order: step["order"], tip: `${MOCK_MARK}: focus on ${String(step["skill"])}.${builds}${serves}${url}` };
  });
  if (mode === "tip-urls") tips.push({ order: 99, tip: `${MOCK_MARK}: tip for a step that does not exist.` });
  return { tips };
}

function assistantContent(mode: MockMode, body: Record<string, unknown>, anthropic: boolean): string {
  const task = taskOf(body);
  const user = lastUserJson(body["messages"]);
  let content: string;
  if (mode === "malformed") content = "Sure! here you go {targets: [oops";
  else if (task === "goal") content = JSON.stringify(goalReply(mode, user));
  else if (task === "tips") content = JSON.stringify(tipsReply(mode, user));
  else content = "{}";
  // Prefill: if the last message is assistant "{", continue after the brace.
  if (anthropic && content.startsWith("{")) {
    const messages = body["messages"];
    const last = Array.isArray(messages) ? (messages[messages.length - 1] as { role?: string; content?: unknown }) : undefined;
    if (last?.role === "assistant" && last.content === "{") content = content.slice(1);
  }
  return content;
}

function anthropicError(type: string, message: string): string {
  return JSON.stringify({ type: "error", error: { type, message } });
}

/** Create (but do not start) the mock server. */
export function createMockServer(options: MockOptions = {}): Server {
  const mode = options.mode ?? "ok";
  return createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const url = req.url ?? "";
      const isAnthropic = req.method === "POST" && /\/messages\/?$/.test(url);
      const isOpenAI = req.method === "POST" && /\/chat\/completions\/?$/.test(url);
      if (!isAnthropic && !isOpenAI) {
        res.writeHead(404).end();
        return;
      }
      let body: Record<string, unknown> = {};
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
      } catch {
        // leave body empty
      }
      const authorized = isAnthropic
        ? headerValue(req.headers, "x-api-key") === MOCK_API_KEY && mode !== "401"
        : headerValue(req.headers, "authorization") === `Bearer ${MOCK_API_KEY}` && mode !== "401";
      options.onRequest?.({
        authorized,
        body,
        url,
        headers: {
          authorization: headerValue(req.headers, "authorization"),
          "x-api-key": headerValue(req.headers, "x-api-key"),
          "anthropic-version": headerValue(req.headers, "anthropic-version"),
          "content-type": headerValue(req.headers, "content-type"),
        },
      });
      if (!authorized) {
        if (isAnthropic) {
          res
            .writeHead(401, { "content-type": "application/json" })
            .end(anthropicError("authentication_error", "mock: bad key"));
        } else {
          res.writeHead(401, { "content-type": "application/json" }).end(JSON.stringify({ error: { message: "mock: bad key" } }));
        }
        return;
      }
      if (mode === "timeout") return; // never answer
      if (mode === "429") {
        if (isAnthropic) {
          res
            .writeHead(429, { "content-type": "application/json" })
            .end(anthropicError("rate_limit_error", "mock: slow down"));
        } else {
          res.writeHead(429, { "content-type": "application/json" }).end(JSON.stringify({ error: { message: "mock: slow down" } }));
        }
        return;
      }
      if (mode === "529") {
        if (isAnthropic) {
          res
            .writeHead(529, { "content-type": "application/json" })
            .end(anthropicError("overloaded_error", "mock: overloaded"));
        } else {
          res.writeHead(529, { "content-type": "application/json" }).end(JSON.stringify({ error: { message: "mock: overloaded" } }));
        }
        return;
      }
      if (mode === "500") {
        if (isAnthropic) {
          res.writeHead(500, { "content-type": "application/json" }).end(anthropicError("api_error", "mock: boom"));
        } else {
          res.writeHead(500, { "content-type": "application/json" }).end(JSON.stringify({ error: { message: "mock: boom" } }));
        }
        return;
      }
      const content = assistantContent(mode, body, isAnthropic);
      if (isAnthropic) {
        res.writeHead(200, { "content-type": "application/json" }).end(
          JSON.stringify({
            id: "mock-1",
            type: "message",
            role: "assistant",
            model: "mock-model",
            content: [{ type: "text", text: content }],
            stop_reason: "end_turn",
          }),
        );
        return;
      }
      res
        .writeHead(200, { "content-type": "application/json" })
        .end(JSON.stringify({ id: "mock-1", object: "chat.completion", model: "mock-model", choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }] }));
    });
  });
}
