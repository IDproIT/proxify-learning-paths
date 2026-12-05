import type { SkillGraph } from "./graph.js";
import { agentDisabledReason, createLlmClient, LlmError, resolveLlmConfig } from "./llm.js";
import type { ChatMessage, LlmClient, LlmEnv } from "./llm.js";
import type { AgentRecord, PathStep } from "./path.js";
import type { Profile } from "./profile.js";
import type { Skill } from "./skills.js";

const MAX_GOAL_CHARS = 500;
const MAX_TARGETS = 8;
const MAX_TIP_CHARS = 200;
const MAX_RATIONALE_CHARS = 300;
const URL_LIKE = /https?:\/\/|www\.|\b[a-z0-9-]+\.(com|org|net|io|dev|app)\b\//i;

export const GOAL_FALLBACK = "using built-in goal matching.";
export const TIPS_FALLBACK = "using built-in step descriptions.";

export interface GoalMapping {
  readonly skills: readonly Skill[];
  readonly rationale?: string;
  readonly warnings: readonly string[];
}

export type Notify = (message: string) => void;

/** The model replied, but not with something we can use. */
class AgentReplyError extends Error {
  constructor(readonly reason: string) {
    super(reason);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function oneLine(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

/**
 * Validate a goal-mapping reply strictly against the skill graph: unknown names are
 * dropped (and reported), duplicates removed, canonical names used.
 */
export function validateGoalReply(graph: SkillGraph, reply: unknown): GoalMapping {
  if (!isRecord(reply) || !Array.isArray(reply["targets"])) {
    throw new AgentReplyError("reply had no targets list");
  }
  const skills: Skill[] = [];
  const seen = new Set<number>();
  const unknown: string[] = [];
  let ignored = 0;
  for (const item of reply["targets"] as unknown[]) {
    if (typeof item !== "string") {
      ignored += 1;
      continue;
    }
    const skill = graph.find(item);
    if (!skill) {
      unknown.push(oneLine(item, 60));
      continue;
    }
    if (seen.has(skill.id)) continue;
    if (skills.length >= MAX_TARGETS) {
      ignored += 1;
      continue;
    }
    seen.add(skill.id);
    skills.push(skill);
  }
  const warnings: string[] = [];
  if (unknown.length > 0) warnings.push(`ignored unknown skill names: ${unknown.join(", ")}`);
  if (ignored > 0) warnings.push(`ignored ${ignored} extra or invalid entries`);
  if (skills.length === 0) throw new AgentReplyError("reply had no valid skills");
  const rationale =
    typeof reply["rationale"] === "string" && reply["rationale"].trim() !== ""
      ? oneLine(reply["rationale"], MAX_RATIONALE_CHARS)
      : undefined;
  return { skills, ...(rationale ? { rationale } : {}), warnings };
}

/** Validate a tips reply: known step orders only, plain text, no URLs. */
export function validateTipsReply(
  steps: readonly Pick<PathStep, "order">[],
  reply: unknown,
): { tips: Map<number, string>; warnings: string[] } {
  if (!isRecord(reply) || !Array.isArray(reply["tips"])) {
    throw new AgentReplyError("reply had no tips list");
  }
  const orders = new Set(steps.map((s) => s.order));
  const tips = new Map<number, string>();
  let unknownSteps = 0;
  let withUrls = 0;
  for (const item of reply["tips"] as unknown[]) {
    if (!isRecord(item) || !Number.isInteger(item["order"]) || typeof item["tip"] !== "string") continue;
    const order = item["order"] as number;
    if (!orders.has(order)) {
      unknownSteps += 1;
      continue;
    }
    const text = oneLine(item["tip"], MAX_TIP_CHARS);
    if (text === "") continue;
    if (URL_LIKE.test(text)) {
      withUrls += 1;
      continue;
    }
    if (!tips.has(order)) tips.set(order, text);
  }
  const warnings: string[] = [];
  if (unknownSteps > 0) warnings.push(`ignored tips for ${unknownSteps} unknown step(s)`);
  if (withUrls > 0) warnings.push(`dropped ${withUrls} tip(s) containing links`);
  if (tips.size === 0) throw new AgentReplyError("reply had no valid tips");
  return { tips, warnings };
}

function goalMessages(graph: SkillGraph, goal: string): ChatMessage[] {
  return [
    {
      role: "system",
      content: [
        "Task: goal-to-skills",
        "You map a learner's goal to skills from a fixed list.",
        'Reply with JSON only: {"targets": ["<skill name>", ...], "rationale": "<one short sentence>"}.',
        "Use only names from the list, spelled exactly as given. Choose the specific skills the learner must have to reach the goal (usually 1 to 6).",
        "Do not add commentary outside the JSON.",
      ].join("\n"),
    },
    {
      role: "user",
      content: JSON.stringify({ goal: goal.slice(0, MAX_GOAL_CHARS), skills: graph.all().map((s) => s.name) }),
    },
  ];
}

function tipsMessages(graph: SkillGraph, steps: readonly PathStep[], profile: Profile | undefined, goal: string | undefined): ChatMessage[] {
  const payload = {
    goal: goal?.slice(0, MAX_GOAL_CHARS) ?? null,
    profile: (profile?.skills ?? []).map((s) => ({ name: s.name, level: s.level ?? null, years: s.years ?? null })),
    steps: steps.map((step) => {
      const skill = graph.find(String(step.skill.id));
      const parent = skill ? graph.parentOf(skill) : undefined;
      return {
        order: step.order,
        skill: step.skill.name,
        hours: step.hours,
        builds_on: parent?.name ?? null,
        serves: step.serves.map((s) => s.name),
      };
    }),
  };
  return [
    {
      role: "system",
      content: [
        "Task: step-tips",
        "You write one short, personalised study tip for each step of a learning path.",
        'Reply with JSON only: {"tips": [{"order": <step order>, "tip": "<one sentence, under 160 characters>"}]}.',
        "Use the learner's profile levels, years and goal. Plain text only: no links, no book or course names, no invented resources.",
      ].join("\n"),
    },
    { role: "user", content: JSON.stringify(payload) },
  ];
}

export interface AgentSessionOptions {
  readonly client?: LlmClient;
  /** Why the agent is unavailable before any call (disabled or no key). */
  readonly unavailable?: string;
  /** True when the agent was switched off on purpose: no notices are printed. */
  readonly disabled?: boolean;
  readonly notify: Notify;
}

/**
 * One command's use of the LLM. Every call either returns validated output or
 * returns undefined after printing a one-line notice, so callers always fall back.
 */
export class AgentSession {
  readonly #client: LlmClient | undefined;
  readonly #disabled: boolean;
  readonly #notify: Notify;
  #failure: string | undefined;
  readonly #roles: string[] = [];
  readonly #warnings: string[] = [];
  #rationale: string | undefined;

  constructor(options: AgentSessionOptions) {
    this.#client = options.client;
    this.#disabled = options.disabled === true;
    this.#notify = options.notify;
    this.#failure = options.unavailable;
  }

  /** Build a session from the environment. The key is read here and never exposed. */
  static fromEnv(
    env: LlmEnv,
    options: { noAgent: boolean; notify: Notify; fetchImpl?: typeof fetch },
  ): AgentSession {
    const off = agentDisabledReason(env, options.noAgent);
    if (off) return new AgentSession({ unavailable: off, disabled: true, notify: options.notify });
    const resolved = resolveLlmConfig(env);
    if (!resolved.ok) return new AgentSession({ unavailable: resolved.reason, notify: options.notify });
    return new AgentSession({
      client: createLlmClient(resolved.config, options.fetchImpl),
      notify: options.notify,
    });
  }

  async #attempt<T>(fallback: string, role: string, call: (client: LlmClient) => Promise<T>): Promise<T | undefined> {
    if (this.#disabled) return undefined;
    if (this.#failure === undefined && this.#client) {
      try {
        const result = await call(this.#client);
        this.#roles.push(role);
        return result;
      } catch (err) {
        this.#failure =
          err instanceof LlmError
            ? err.provider
              ? `${err.provider}: ${err.reason}`
              : err.reason
            : err instanceof AgentReplyError
              ? err.reason
              : "unexpected agent error";
      }
    }
    this.#notify(`Agent unavailable (${this.#failure ?? "not configured"}): ${fallback}`);
    return undefined;
  }

  /** Map free-text goal to skills. Returns undefined when the caller should use the built-in matcher. */
  async mapGoal(graph: SkillGraph, goal: string): Promise<GoalMapping | undefined> {
    const mapping = await this.#attempt(GOAL_FALLBACK, "goal", async (client) =>
      validateGoalReply(graph, await client.completeJson(goalMessages(graph, goal))),
    );
    if (!mapping) return undefined;
    for (const warning of mapping.warnings) this.#warn(warning);
    this.#rationale = mapping.rationale;
    return mapping;
  }

  /** Personalised tips by step order. Returns undefined when the caller should use built-in text only. */
  async stepTips(
    graph: SkillGraph,
    steps: readonly PathStep[],
    profile: Profile | undefined,
    goal: string | undefined,
  ): Promise<Map<number, string> | undefined> {
    if (steps.length === 0) return undefined;
    const result = await this.#attempt(TIPS_FALLBACK, "tips", async (client) =>
      validateTipsReply(steps, await client.completeJson(tipsMessages(graph, steps, profile, goal))),
    );
    if (!result) return undefined;
    for (const warning of result.warnings) this.#warn(warning);
    return result.tips;
  }

  #warn(message: string): void {
    this.#warnings.push(message);
    this.#notify(`Agent warning: ${message}.`);
  }

  /** What to store with a saved path. */
  record(): AgentRecord {
    return {
      used: this.#roles.length > 0,
      roles: [...this.#roles],
      ...(this.#client ? { model: this.#client.model } : {}),
      ...(this.#failure ? { error: this.#failure } : {}),
      ...(this.#warnings.length > 0 ? { warnings: [...this.#warnings] } : {}),
      ...(this.#rationale ? { rationale: this.#rationale } : {}),
    };
  }
}
