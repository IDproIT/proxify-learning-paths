import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { AgentSession, validateGoalReply, validateTipsReply } from "../agent.js";
import { formatGap, resolveGap } from "../gap.js";
import { SkillGraph } from "../graph.js";
import {
  agentDisabledReason,
  ANTHROPIC_BASE_URL,
  ANTHROPIC_DEFAULT_MODEL,
  ANTHROPIC_MAX_TOKENS,
  ANTHROPIC_VERSION,
  createChatClient,
  createLlmClient,
  extractJson,
  LlmError,
  OPENAI_BASE_URL,
  OPENAI_DEFAULT_MODEL,
  resolveLlmConfig,
  XAI_BASE_URL,
  XAI_DEFAULT_MODEL,
} from "../llm.js";
import type { LlmConfig } from "../llm.js";
import { createMockServer, MOCK_API_KEY } from "../mock-llm.js";
import type { MockRequestInfo } from "../mock-llm.js";
import type { MockMode } from "../mock-llm.js";
import { applyAgentOutput, buildPath, loadPath, saveNewPath } from "../path.js";
import { saveProfile } from "../profile.js";
import type { Profile } from "../profile.js";
import { loadSkills } from "../skills.js";
import { cliEnv } from "./helpers.js";

const execFileAsync = promisify(execFile);
const cli = fileURLToPath(new URL("../index.js", import.meta.url));
const graph = new SkillGraph(await loadSkills());
const names = (skills: readonly { name: string }[] | undefined) => skills?.map((s) => s.name);

interface Mock {
  readonly baseUrl: string;
  readonly requests: MockRequestInfo[];
}

async function withMock<T>(mode: MockMode, run: (mock: Mock) => Promise<T>): Promise<T> {
  const requests: Mock["requests"] = [];
  const server: Server = createMockServer({ mode, onRequest: (info) => requests.push(info) });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  try {
    return await run({ baseUrl: `http://127.0.0.1:${port}/v1`, requests });
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

function sessionFor(mock: Mock, notices: string[], overrides: Partial<LlmConfig> = {}): AgentSession {
  const config: LlmConfig = {
    provider: "openai",
    apiKey: MOCK_API_KEY,
    baseUrl: mock.baseUrl,
    model: "mock-model",
    timeoutMs: 2000,
    retryDelayMs: 5,
    ...overrides,
  };
  return new AgentSession({ client: createLlmClient(config), notify: (m) => notices.push(m) });
}

const profile: Profile = {
  skills: [{ name: "JavaScript", level: 4, years: 3 }],
  goal: "Build an online shop and a mobile app",
};

test("config: key priority, provider defaults and no key", () => {
  assert.equal(resolveLlmConfig({}).ok, false);
  const none = resolveLlmConfig({});
  assert.ok(!none.ok && /no API key set/.test(none.reason));

  const openai = resolveLlmConfig({ OPENAI_API_KEY: "k1" });
  assert.ok(openai.ok);
  assert.equal(openai.config.baseUrl, OPENAI_BASE_URL);
  assert.equal(openai.config.model, OPENAI_DEFAULT_MODEL);

  const xai = resolveLlmConfig({ XAI_API_KEY: "k2" });
  assert.ok(xai.ok);
  assert.equal(xai.config.baseUrl, XAI_BASE_URL);
  assert.equal(xai.config.model, XAI_DEFAULT_MODEL);
  assert.ok(resolveLlmConfig({ GROK_API_KEY: "k3" }).ok);

  const both = resolveLlmConfig({ LP_LLM_API_KEY: "lp", OPENAI_API_KEY: "oa", XAI_API_KEY: "x" });
  assert.ok(both.ok);
  assert.equal(both.config.apiKey, "lp");
  assert.equal(both.config.baseUrl, OPENAI_BASE_URL);

  const custom = resolveLlmConfig({
    LP_LLM_API_KEY: "k",
    LP_LLM_BASE_URL: "https://api.x.ai/v1/",
    LP_LLM_MODEL: "my-model",
    LP_LLM_TIMEOUT_MS: "250",
  });
  assert.ok(custom.ok);
  assert.equal(custom.config.baseUrl, "https://api.x.ai/v1");
  assert.equal(custom.config.model, "my-model");
  assert.equal(custom.config.timeoutMs, 250);
  const xaiHost = resolveLlmConfig({ LP_LLM_API_KEY: "k", LP_LLM_BASE_URL: "https://api.x.ai/v1" });
  assert.ok(xaiHost.ok && xaiHost.config.model === XAI_DEFAULT_MODEL);

  const bad = resolveLlmConfig({ LP_LLM_API_KEY: "k", LP_LLM_BASE_URL: "not a url" });
  assert.ok(!bad.ok && /not a valid URL/.test(bad.reason));

  assert.equal(openai.config.provider, "openai");
  assert.equal(xai.config.provider, "xai");
  assert.equal(both.config.provider, "openai");
  assert.ok(xaiHost.ok && xaiHost.config.provider === "xai");
});

test("agent can be disabled by flag or LP_AGENT", () => {
  assert.equal(agentDisabledReason({}, false), undefined);
  assert.match(agentDisabledReason({}, true) ?? "", /--no-agent/);
  assert.match(agentDisabledReason({ LP_AGENT: "OFF" }, false) ?? "", /LP_AGENT=off/);
  assert.equal(agentDisabledReason({ LP_AGENT: "on" }, false), undefined);
});

test("extractJson handles fences and prose, and rejects non-JSON", () => {
  assert.deepEqual(extractJson('{"a":1}'), { a: 1 });
  assert.deepEqual(extractJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(extractJson('Sure! {"a":1} hope that helps'), { a: 1 });
  assert.throws(() => extractJson("no json here"), (e: unknown) => e instanceof LlmError && e.kind === "bad-json");
});

test("goal reply validation drops unknown names, dedupes and uses canonical names", () => {
  const result = validateGoalReply(graph, {
    targets: ["next.js", "Next.js", "Quantum Weaving", 7, "node.JS"],
    rationale: "  because   shops need it ",
  });
  assert.deepEqual(names(result.skills), ["Next.js", "Node.js"]);
  assert.equal(result.rationale, "because shops need it");
  assert.match(result.warnings.join(" "), /ignored unknown skill names: Quantum Weaving/);
  assert.throws(() => validateGoalReply(graph, { targets: ["Nope"] }), /no valid skills/);
  assert.throws(() => validateGoalReply(graph, { nope: 1 }), /no targets list/);
  assert.throws(() => validateGoalReply(graph, "text"), /no targets list/);
});

test("tips validation keeps known steps, drops links and unknown steps", () => {
  const steps = [{ order: 1 }, { order: 2 }];
  const result = validateTipsReply(steps, {
    tips: [
      { order: 1, tip: "Build a tiny app first." },
      { order: 2, tip: "Read https://example.invalid/x" },
      { order: 9, tip: "Ghost step." },
      { order: 1, tip: "Duplicate is ignored." },
    ],
  });
  assert.deepEqual([...result.tips], [[1, "Build a tiny app first."]]);
  assert.equal(result.warnings.length, 2);
  assert.throws(() => validateTipsReply(steps, { tips: [] }), /no valid tips/);
});

test("mock success: the agent maps a free-text goal that the built-in matcher cannot", async () => {
  await withMock("ok", async (mock) => {
    const notices: string[] = [];
    const session = sessionFor(mock, notices);
    const mapping = await session.mapGoal(graph, profile.goal ?? "");
    assert.deepEqual(names(mapping?.skills), ["Next.js", "PostgreSQL", "React Native", "Mobile"]);
    assert.match(mapping?.rationale ?? "", /MOCK/);
    assert.deepEqual(notices, []);
    assert.equal(session.record().used, true);
    assert.equal(session.record().model, "mock-model");
    assert.deepEqual(session.record().roles, ["goal"]);

    const builtIn = resolveGap(graph, { profile: { skills: [], goal: profile.goal } }).targets;
    assert.notDeepEqual(names(builtIn), names(mapping?.skills));
    assert.equal(mock.requests.length, 1);
    assert.ok(mock.requests[0]?.authorized);
    const body = mock.requests[0]?.body as { response_format?: unknown; messages: { role: string }[] };
    assert.deepEqual(body.response_format, { type: "json_object" });
    assert.equal(body.messages[0]?.role, "system");

    const gap = resolveGap(graph, {
      profile,
      agentTargets: mapping?.skills,
      agentRationale: mapping?.rationale,
    });
    assert.equal(gap.targetSource, "agent");
    assert.match(formatGap(gap), /from goal via agent: "Build an online shop and a mobile app"/);
    assert.match(formatGap(gap), /Why:\s+MOCK/);
  });
});

test("mock failure: invalid key (401) falls back with a clear notice and no retry", async () => {
  await withMock("401", async (mock) => {
    const notices: string[] = [];
    const session = sessionFor(mock, notices);
    assert.equal(await session.mapGoal(graph, "anything"), undefined);
    assert.deepEqual(notices, [
      "Agent unavailable (openai: invalid or unauthorized API key, HTTP 401): using built-in goal matching.",
    ]);
    assert.equal(mock.requests.length, 1);
    const record = session.record();
    assert.equal(record.used, false);
    assert.match(record.error ?? "", /HTTP 401/);
    assert.ok(!JSON.stringify([notices, record]).includes(MOCK_API_KEY));
  });
});

test("mock failure: a wrong key is rejected by the server the same way", async () => {
  await withMock("ok", async (mock) => {
    const notices: string[] = [];
    const session = sessionFor(mock, notices, { apiKey: "wrong-key" });
    assert.equal(await session.mapGoal(graph, "anything"), undefined);
    assert.match(notices[0] ?? "", /HTTP 401/);
    assert.ok(!notices.join("").includes("wrong-key"));
  });
});

test("mock failure: timeout falls back and is not retried", async () => {
  await withMock("timeout", async (mock) => {
    const notices: string[] = [];
    const session = sessionFor(mock, notices, { timeoutMs: 150 });
    assert.equal(await session.mapGoal(graph, "anything"), undefined);
    assert.deepEqual(notices, ["Agent unavailable (openai: timeout after 0.2s): using built-in goal matching."]);
    assert.equal(mock.requests.length, 1);
  });
});

test("mock failure: malformed JSON falls back", async () => {
  await withMock("malformed", async (mock) => {
    const notices: string[] = [];
    const session = sessionFor(mock, notices);
    assert.equal(await session.mapGoal(graph, "anything"), undefined);
    assert.match(notices[0] ?? "", /malformed response, not valid JSON/);
    assert.equal(session.record().used, false);
  });
});

test("mock failure: 429 and 5xx are retried once, then fall back", async () => {
  for (const [mode, pattern] of [
    ["429", /rate limited, HTTP 429/],
    ["500", /server error, HTTP 500/],
    ["529", /overloaded, HTTP 529/],
  ] as const) {
    await withMock(mode, async (mock) => {
      const notices: string[] = [];
      const session = sessionFor(mock, notices);
      assert.equal(await session.mapGoal(graph, "anything"), undefined);
      assert.match(notices[0] ?? "", pattern);
      assert.equal(mock.requests.length, 2);
    });
  }
});

test("a transient failure followed by success is used, and JSON mode is dropped when rejected", async () => {
  const bodies: Record<string, unknown>[] = [];
  let calls = 0;
  const reply = (status: number, content?: string): Response =>
    new Response(
      content === undefined ? "{}" : JSON.stringify({ choices: [{ message: { content } }] }),
      { status },
    );
  const fetchImpl = (async (_url: unknown, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)) as Record<string, unknown>);
    calls += 1;
    if (calls === 1) return reply(400);
    if (calls === 2) return reply(503);
    return reply(200, '```json\n{"targets":["Docker"],"rationale":"ok"}\n```');
  }) as typeof fetch;
  const client = createChatClient(
    { provider: "openai", apiKey: "k", baseUrl: "http://x.invalid/v1", model: "m", timeoutMs: 1000, retryDelayMs: 1 },
    fetchImpl,
  );
  const session = new AgentSession({ client, notify: () => undefined });
  const mapping = await session.mapGoal(graph, "ship containers");
  assert.deepEqual(names(mapping?.skills), ["Docker"]);
  assert.equal(calls, 3);
  assert.ok("response_format" in (bodies[0] ?? {}));
  assert.ok(!("response_format" in (bodies[1] ?? {})));
});

test("an invalid key reported as HTTP 400 (as xAI does) is still treated as a key problem", async () => {
  let calls = 0;
  const fetchImpl = (async () => {
    calls += 1;
    return new Response(JSON.stringify({ error: "Incorrect API key provided." }), { status: 400 });
  }) as unknown as typeof fetch;
  const notices: string[] = [];
  const client = createChatClient(
    { provider: "xai", apiKey: "k", baseUrl: "http://x.invalid/v1", model: "m", timeoutMs: 1000, retryDelayMs: 1 },
    fetchImpl,
  );
  const session = new AgentSession({ client, notify: (m) => notices.push(m) });
  assert.equal(await session.mapGoal(graph, "x"), undefined);
  assert.equal(calls, 1);
  assert.deepEqual(notices, [
    "Agent unavailable (xai: invalid or unauthorized API key, HTTP 400): using built-in goal matching.",
  ]);
});

test("network errors are retried once and reported without leaking details", async () => {
  let calls = 0;
  const fetchImpl = (async () => {
    calls += 1;
    throw new TypeError("fetch failed", { cause: { code: "ECONNREFUSED" } });
  }) as unknown as typeof fetch;
  const notices: string[] = [];
  const client = createChatClient(
    { provider: "openai", apiKey: "secret-value", baseUrl: "http://x.invalid/v1", model: "m", timeoutMs: 1000, retryDelayMs: 1 },
    fetchImpl,
  );
  const session = new AgentSession({ client, notify: (m) => notices.push(m) });
  assert.equal(await session.mapGoal(graph, "x"), undefined);
  assert.equal(calls, 2);
  assert.deepEqual(notices, ["Agent unavailable (openai: network error ECONNREFUSED): using built-in goal matching."]);
});

test("mock: unknown skill names are filtered with a warning, and an empty reply falls back", async () => {
  await withMock("unknown-skills", async (mock) => {
    const notices: string[] = [];
    const session = sessionFor(mock, notices);
    const mapping = await session.mapGoal(graph, "Build an online shop");
    assert.deepEqual(names(mapping?.skills), ["Next.js", "PostgreSQL", "Node.js"]);
    assert.deepEqual(notices, ["Agent warning: ignored unknown skill names: Quantum Basket Weaving."]);
    assert.deepEqual(session.record().warnings, ["ignored unknown skill names: Quantum Basket Weaving"]);
  });
  await withMock("empty-targets", async (mock) => {
    const notices: string[] = [];
    const session = sessionFor(mock, notices);
    assert.equal(await session.mapGoal(graph, "Build an online shop"), undefined);
    assert.match(notices[0] ?? "", /reply had no valid skills/);
  });
});

test("fallback gives exactly the deterministic result", async () => {
  await withMock("401", async (mock) => {
    const session = sessionFor(mock, []);
    const mapping = await session.mapGoal(graph, "Ship a Next.js storefront");
    const agentTargets = mapping?.skills;
    assert.equal(agentTargets, undefined);
    const withFailedAgent = resolveGap(graph, {
      profile: { skills: [{ name: "JavaScript" }], goal: "Ship a Next.js storefront" },
      agentTargets,
    });
    const baseline = resolveGap(graph, {
      profile: { skills: [{ name: "JavaScript" }], goal: "Ship a Next.js storefront" },
    });
    assert.deepEqual(withFailedAgent, baseline);
    assert.equal(withFailedAgent.targetSource, "goal");
  });
});

test("mock tips are stored on steps with source agent and links are never accepted", async () => {
  const pathsDir = join(await mkdtemp(join(tmpdir(), "learning-paths-agent-")), "paths");
  const gap = resolveGap(graph, { profile: { skills: [{ name: "JavaScript", level: 4 }], goal: "Ship a Next.js storefront" } });
  const draft = buildPath(graph, gap, profile);
  await withMock("ok", async (mock) => {
    const session = sessionFor(mock, []);
    const tips = await session.stepTips(graph, draft.steps, profile, gap.goalText);
    const saved = await saveNewPath(applyAgentOutput(draft, tips, session.record()), pathsDir);
    const loaded = await loadPath(saved.version, pathsDir);
    assert.equal(loaded.agent?.used, true);
    assert.deepEqual(loaded.agent?.roles, ["tips"]);
    for (const step of loaded.steps) {
      assert.equal(step.tip?.source, "agent");
      assert.match(step.tip?.text ?? "", /^MOCK/);
    }
    assert.equal(loaded.steps[0]?.resource, "https://nodejs.org/docs/latest/api/");
  });
  await withMock("tip-urls", async (mock) => {
    const notices: string[] = [];
    const session = sessionFor(mock, notices);
    assert.equal(await session.stepTips(graph, draft.steps, profile, undefined), undefined);
    assert.match(notices.join("\n"), /Agent unavailable \(reply had no valid tips\): using built-in step descriptions\./);
  });
});

async function runCli(home: string, args: string[], extra: Record<string, string>) {
  return execFileAsync(process.execPath, [cli, ...args], { env: cliEnv(home, { LP_AGENT: "on", ...extra }) });
}

async function homeWithProfile(goal: string): Promise<string> {
  const home = await mkdtemp(join(tmpdir(), "learning-paths-agent-cli-"));
  await saveProfile({ skills: [{ name: "JavaScript", level: 4 }], goal }, join(home, "profile.json"));
  return home;
}

const stable = (stdout: string): string =>
  stdout
    .split("\n")
    .filter((l) => !/^(Learning path v|Agent:|Why:|File:)/.test(l) && !/Tip \(agent\)/.test(l))
    .join("\n");

test("CLI with the mock: agent maps the goal and writes tips; the key is never printed or stored", async () => {
  await withMock("ok", async (mock) => {
    const home = await homeWithProfile("Build an online shop");
    const env = { LP_LLM_API_KEY: MOCK_API_KEY, LP_LLM_BASE_URL: mock.baseUrl };
    const gap = await runCli(home, ["gap"], env);
    assert.match(gap.stdout, /Targets: Next\.js, PostgreSQL {2}\(from goal via agent:/);
    assert.equal(gap.stderr, "");

    const result = await runCli(home, ["path", "generate"], env);
    assert.match(result.stdout, /Agent: {3}used \(mock-model\)|Agent: {3}used \(gpt-5\.4-mini\)/);
    assert.match(result.stdout, /goal via agent/);
    assert.match(result.stdout, /Tip \(agent\): MOCK/);
    assert.equal(result.stderr, "");
    const file = await readFile(join(home, "paths", "path-v1.json"), "utf8");
    const saved = JSON.parse(file) as { agent: { used: boolean; roles: string[] }; targetSource: string };
    assert.equal(saved.agent.used, true);
    assert.deepEqual(saved.agent.roles, ["goal", "tips"]);
    assert.equal(saved.targetSource, "agent");
    for (const text of [file, result.stdout, result.stderr, gap.stdout]) {
      assert.ok(!text.includes(MOCK_API_KEY));
    }
  });
});

test("CLI fallback: no key, wrong key and --no-agent give the same plan with exit code 0", async () => {
  const goal = "Ship a Next.js storefront";
  const off = await homeWithProfile(goal);
  const baseline = await runCli(off, ["path", "generate", "--no-agent"], {});
  assert.equal(baseline.stderr, "");
  const offSaved = JSON.parse(await readFile(join(off, "paths", "path-v1.json"), "utf8")) as { agent: { used: boolean; error: string } };
  assert.equal(offSaved.agent.used, false);
  assert.match(offSaved.agent.error, /--no-agent/);

  const noKey = await homeWithProfile(goal);
  const missing = await runCli(noKey, ["path", "generate"], {});
  assert.match(missing.stderr, /Agent unavailable \(no API key set[^\n]*\): using built-in goal matching\./);
  assert.match(missing.stderr, /using built-in step descriptions\./);
  assert.match(missing.stdout, /Agent: {3}not used \(no API key set/);
  assert.equal(stable(missing.stdout), stable(baseline.stdout));

  await withMock("ok", async (mock) => {
    const wrong = await homeWithProfile(goal);
    const result = await runCli(wrong, ["path", "generate"], { LP_LLM_API_KEY: "wrong-key", LP_LLM_BASE_URL: mock.baseUrl });
    assert.match(result.stderr, /Agent unavailable \(openai: invalid or unauthorized API key, HTTP 401\): using built-in goal matching\./);
    assert.ok(!result.stderr.includes("wrong-key") && !result.stdout.includes("wrong-key"));
    assert.equal(stable(result.stdout), stable(baseline.stdout));
    const saved = await readFile(join(wrong, "paths", "path-v1.json"), "utf8");
    assert.ok(!saved.includes("wrong-key"));
    assert.match(saved, /HTTP 401/);
  });

  await withMock("timeout", async (mock) => {
    const slow = await homeWithProfile(goal);
    const result = await runCli(slow, ["gap"], { LP_LLM_API_KEY: MOCK_API_KEY, LP_LLM_BASE_URL: mock.baseUrl, LP_LLM_TIMEOUT_MS: "200" });
    assert.match(result.stderr, /Agent unavailable \(openai: timeout after 0\.2s\): using built-in goal matching\./);
    assert.match(result.stdout, /Targets: Next\.js {2}\(from goal:/);
  });
});

test("config: Anthropic detection and key precedence", () => {
  const onlyAnthropic = resolveLlmConfig({ ANTHROPIC_API_KEY: "ant" });
  assert.ok(onlyAnthropic.ok);
  assert.equal(onlyAnthropic.config.provider, "anthropic");
  assert.equal(onlyAnthropic.config.baseUrl, ANTHROPIC_BASE_URL);
  assert.equal(onlyAnthropic.config.model, ANTHROPIC_DEFAULT_MODEL);
  assert.equal(onlyAnthropic.config.apiKey, "ant");

  const explicit = resolveLlmConfig({
    LP_LLM_PROVIDER: "anthropic",
    LP_LLM_API_KEY: "lp-key",
    OPENAI_API_KEY: "oa",
    ANTHROPIC_API_KEY: "ant",
  });
  assert.ok(explicit.ok);
  assert.equal(explicit.config.provider, "anthropic");
  assert.equal(explicit.config.apiKey, "lp-key");
  assert.equal(explicit.config.model, ANTHROPIC_DEFAULT_MODEL);

  const providerWithoutKey = resolveLlmConfig({ LP_LLM_PROVIDER: "anthropic", OPENAI_API_KEY: "oa" });
  assert.ok(!providerWithoutKey.ok && /no API key set for anthropic/.test(providerWithoutKey.reason));

  const unknown = resolveLlmConfig({ LP_LLM_PROVIDER: "not-a-vendor", ANTHROPIC_API_KEY: "ant" });
  assert.ok(!unknown.ok && /unknown LP_LLM_PROVIDER/.test(unknown.reason));
  assert.ok(!unknown.reason.includes("not-a-vendor"));

  const fromHost = resolveLlmConfig({
    LP_LLM_BASE_URL: "https://api.anthropic.com/v1/",
    LP_LLM_API_KEY: "lp-key",
  });
  assert.ok(fromHost.ok);
  assert.equal(fromHost.config.provider, "anthropic");
  assert.equal(fromHost.config.baseUrl, "https://api.anthropic.com/v1");
  assert.equal(fromHost.config.model, ANTHROPIC_DEFAULT_MODEL);
  assert.equal(fromHost.config.apiKey, "lp-key");

  const modelOverride = resolveLlmConfig({
    ANTHROPIC_API_KEY: "ant",
    LP_LLM_MODEL: "claude-sonnet-5-5",
  });
  assert.ok(modelOverride.ok);
  assert.equal(modelOverride.config.model, "claude-sonnet-5-5");

  // Several vendor keys, no LP_LLM_PROVIDER: OpenAI wins over Anthropic, Anthropic over xAI.
  const openaiWins = resolveLlmConfig({ OPENAI_API_KEY: "oa", ANTHROPIC_API_KEY: "ant", XAI_API_KEY: "x" });
  assert.ok(openaiWins.ok && openaiWins.config.provider === "openai" && openaiWins.config.apiKey === "oa");
  const anthropicWins = resolveLlmConfig({ ANTHROPIC_API_KEY: "ant", XAI_API_KEY: "x" });
  assert.ok(anthropicWins.ok && anthropicWins.config.provider === "anthropic" && anthropicWins.config.apiKey === "ant");
  const lpIsOpenai = resolveLlmConfig({ LP_LLM_API_KEY: "lp", ANTHROPIC_API_KEY: "ant" });
  assert.ok(lpIsOpenai.ok && lpIsOpenai.config.provider === "openai" && lpIsOpenai.config.apiKey === "lp");

  // A localhost (or other custom) URL is openai-compatible unless LP_LLM_PROVIDER says otherwise.
  const local = resolveLlmConfig({
    LP_LLM_PROVIDER: "anthropic",
    ANTHROPIC_API_KEY: "ant",
    LP_LLM_BASE_URL: "http://127.0.0.1:8787/v1",
  });
  assert.ok(local.ok && local.config.provider === "anthropic" && local.config.baseUrl === "http://127.0.0.1:8787/v1");
});

function assertAnthropicRequest(info: MockRequestInfo | undefined, model = "mock-model"): void {
  assert.ok(info);
  assert.equal(info.headers["x-api-key"], MOCK_API_KEY);
  assert.equal(info.headers["anthropic-version"], ANTHROPIC_VERSION);
  assert.equal(info.headers.authorization, undefined);
  assert.match(info.headers["content-type"] ?? "", /application\/json/i);
  const body = info.body as {
    model?: unknown;
    max_tokens?: unknown;
    system?: unknown;
    messages?: { role?: string; content?: unknown }[];
    response_format?: unknown;
  };
  assert.equal(body.model, model);
  assert.equal(body.max_tokens, ANTHROPIC_MAX_TOKENS);
  assert.equal(typeof body.system, "string");
  assert.match(String(body.system), /JSON only|json/i);
  assert.ok(!("response_format" in body) || body.response_format === undefined);
  const last = body.messages?.at(-1);
  assert.equal(last?.role, "assistant");
  assert.equal(last?.content, "{");
  assert.ok(body.messages?.some((m) => m.role === "user"));
}

test("mock success (Anthropic): native Messages API shape, prefill, and shared validation", async () => {
  await withMock("ok", async (mock) => {
    const notices: string[] = [];
    const session = sessionFor(mock, notices, { provider: "anthropic" });
    const mapping = await session.mapGoal(graph, profile.goal ?? "");
    assert.deepEqual(names(mapping?.skills), ["Next.js", "PostgreSQL", "React Native", "Mobile"]);
    assert.match(mapping?.rationale ?? "", /MOCK/);
    assert.deepEqual(notices, []);
    assert.equal(session.record().used, true);
    assert.equal(session.record().model, "mock-model");
    assert.equal(mock.requests.length, 1);
    assert.ok(mock.requests[0]?.authorized);
    assert.match(mock.requests[0]?.url ?? "", /\/messages\/?$/);
    assertAnthropicRequest(mock.requests[0]);
  });
});

test("mock failure (Anthropic): 401, 429, 529, timeout and malformed fall back and name the provider", async () => {
  await withMock("401", async (mock) => {
    const notices: string[] = [];
    const session = sessionFor(mock, notices, { provider: "anthropic" });
    assert.equal(await session.mapGoal(graph, "anything"), undefined);
    assert.deepEqual(notices, [
      "Agent unavailable (anthropic: invalid or unauthorized API key, HTTP 401): using built-in goal matching.",
    ]);
    assert.equal(mock.requests.length, 1);
    assert.equal(mock.requests[0]?.headers["x-api-key"], MOCK_API_KEY);
    assert.equal(mock.requests[0]?.headers.authorization, undefined);
    assert.equal(session.record().used, false);
    assert.match(session.record().error ?? "", /anthropic: .*HTTP 401/);
    assert.ok(!JSON.stringify([notices, session.record()]).includes(MOCK_API_KEY));
  });

  await withMock("ok", async (mock) => {
    const notices: string[] = [];
    const session = sessionFor(mock, notices, { provider: "anthropic", apiKey: "wrong-key" });
    assert.equal(await session.mapGoal(graph, "anything"), undefined);
    assert.match(notices[0] ?? "", /anthropic: invalid or unauthorized API key, HTTP 401/);
    assert.ok(!notices.join("").includes("wrong-key"));
  });

  await withMock("timeout", async (mock) => {
    const notices: string[] = [];
    const session = sessionFor(mock, notices, { provider: "anthropic", timeoutMs: 150 });
    assert.equal(await session.mapGoal(graph, "anything"), undefined);
    assert.deepEqual(notices, ["Agent unavailable (anthropic: timeout after 0.2s): using built-in goal matching."]);
    assert.equal(mock.requests.length, 1);
  });

  await withMock("malformed", async (mock) => {
    const notices: string[] = [];
    const session = sessionFor(mock, notices, { provider: "anthropic" });
    assert.equal(await session.mapGoal(graph, "anything"), undefined);
    assert.match(notices[0] ?? "", /anthropic: malformed response, not valid JSON/);
    assert.equal(session.record().used, false);
  });

  for (const [mode, pattern] of [
    ["429", /anthropic: rate limited, HTTP 429/],
    ["529", /anthropic: overloaded, HTTP 529/],
  ] as const) {
    await withMock(mode, async (mock) => {
      const notices: string[] = [];
      const session = sessionFor(mock, notices, { provider: "anthropic" });
      assert.equal(await session.mapGoal(graph, "anything"), undefined);
      assert.match(notices[0] ?? "", pattern);
      assert.equal(mock.requests.length, 2);
    });
  }
});

test("CLI with the Anthropic mock: success via Messages API, and a forced 401 falls back", async () => {
  await withMock("ok", async (mock) => {
    const home = await homeWithProfile("Build an online shop");
    const env = {
      LP_LLM_PROVIDER: "anthropic",
      ANTHROPIC_API_KEY: MOCK_API_KEY,
      LP_LLM_BASE_URL: mock.baseUrl,
    };
    const gap = await runCli(home, ["gap"], env);
    assert.match(gap.stdout, /Targets: Next\.js, PostgreSQL {2}\(from goal via agent:/);
    assert.equal(gap.stderr, "");
    assert.equal(mock.requests.length, 1);
    assertAnthropicRequest(mock.requests[0], ANTHROPIC_DEFAULT_MODEL);
    for (const text of [gap.stdout, gap.stderr]) assert.ok(!text.includes(MOCK_API_KEY));
  });

  const goal = "Ship a Next.js storefront";
  const off = await homeWithProfile(goal);
  const baseline = await runCli(off, ["path", "generate", "--no-agent"], {});

  await withMock("401", async (mock) => {
    const home = await homeWithProfile(goal);
    const result = await runCli(home, ["path", "generate"], {
      LP_LLM_PROVIDER: "anthropic",
      ANTHROPIC_API_KEY: "wrong-key",
      LP_LLM_BASE_URL: mock.baseUrl,
    });
    assert.match(
      result.stderr,
      /Agent unavailable \(anthropic: invalid or unauthorized API key, HTTP 401\): using built-in goal matching\./,
    );
    assert.ok(!result.stderr.includes("wrong-key") && !result.stdout.includes("wrong-key"));
    assert.equal(stable(result.stdout), stable(baseline.stdout));
    const saved = await readFile(join(home, "paths", "path-v1.json"), "utf8");
    assert.ok(!saved.includes("wrong-key"));
    assert.match(saved, /anthropic: .*HTTP 401/);
  });
});
