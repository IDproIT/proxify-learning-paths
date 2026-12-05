import { mapGoalToSkills } from "./goal.js";
import type { SkillGraph } from "./graph.js";
import type { Profile } from "./profile.js";
import type { Skill } from "./skills.js";

export class GapError extends Error {
  override readonly name = "GapError";
}

export interface MissingStep {
  readonly skill: Skill;
  /** Targets whose prerequisite chain includes this skill. */
  readonly serves: readonly Skill[];
}

export interface GapAnalysis {
  readonly known: readonly Skill[];
  readonly targets: readonly Skill[];
  /** Skills still to learn, ordered so every prerequisite precedes its dependants. */
  readonly missing: readonly Skill[];
  readonly steps: readonly MissingStep[];
}

export type KnownSource = "profile" | "override" | "none";
export type TargetSource = "goal" | "override" | "agent";

export interface GapQuery {
  readonly profile?: Profile;
  /** Replaces profile skills when set (including an empty list). */
  readonly known?: readonly string[];
  /** Replaces goal mapping when set (including an empty list). */
  readonly target?: readonly string[];
  readonly add?: readonly string[];
  readonly remove?: readonly string[];
  /**
   * Targets already mapped from the goal by the agent and validated against the graph.
   * Preferred over the deterministic goal matcher; ignored when `target` is set.
   */
  readonly agentTargets?: readonly Skill[];
  readonly agentRationale?: string;
}

export interface ResolvedGap extends GapAnalysis {
  readonly knownSource: KnownSource;
  readonly targetSource: TargetSource;
  readonly added: readonly Skill[];
  readonly removed: readonly Skill[];
  readonly goalText?: string;
  readonly agentRationale?: string;
}

/**
 * Gap analysis: for each target, the target and its prerequisite chain
 * minus what the user already knows, in learning order (roots first).
 * Knowing a skill implies knowing its prerequisites, unless a later
 * `--remove` drops that skill from the known set.
 */
export function analyzeGap(
  graph: SkillGraph,
  known: readonly Skill[],
  targets: readonly Skill[],
  removed: readonly Skill[] = [],
): GapAnalysis {
  const have = new Set<number>();
  for (const skill of known) {
    have.add(skill.id);
    for (const pre of graph.prerequisites(skill)) have.add(pre.id);
  }
  for (const skill of removed) have.delete(skill.id);

  const serves = new Map<number, Skill[]>();
  const missing: Skill[] = [];
  const queued = new Set<number>();
  for (const target of targets) {
    for (const skill of [...graph.prerequisites(target), target]) {
      if (have.has(skill.id)) continue;
      const list = serves.get(skill.id) ?? [];
      if (!list.some((s) => s.id === target.id)) list.push(target);
      serves.set(skill.id, list);
      if (queued.has(skill.id)) continue;
      queued.add(skill.id);
      missing.push(skill);
    }
  }

  const steps: MissingStep[] = missing.map((skill) => ({
    skill,
    serves: serves.get(skill.id) ?? [],
  }));
  return { known, targets, missing, steps };
}

function resolveName(graph: SkillGraph, name: string, label: string): Skill {
  const skill = graph.find(name);
  if (!skill) throw new GapError(`Unknown ${label} skill: "${name}"`);
  return skill;
}

function resolveNames(graph: SkillGraph, names: readonly string[], label: string): Skill[] {
  const skills: Skill[] = [];
  const seen = new Set<number>();
  for (const name of names) {
    const skill = resolveName(graph, name, label);
    if (seen.has(skill.id)) continue;
    seen.add(skill.id);
    skills.push(skill);
  }
  return skills;
}

function uniqueSkills(...groups: readonly (readonly Skill[])[]): Skill[] {
  const out: Skill[] = [];
  const seen = new Set<number>();
  for (const group of groups) {
    for (const skill of group) {
      if (seen.has(skill.id)) continue;
      seen.add(skill.id);
      out.push(skill);
    }
  }
  return out;
}

function withoutSkills(skills: readonly Skill[], removed: readonly Skill[]): Skill[] {
  const drop = new Set(removed.map((s) => s.id));
  return skills.filter((s) => !drop.has(s.id));
}

/**
 * Resolve known skills and targets from a profile and CLI overrides, then
 * run gap analysis. `--known` replaces profile skills; `--target` replaces
 * the goal mapping; `--add` / `--remove` adjust the known set for this run.
 * This function never writes a profile.
 */
export function resolveGap(graph: SkillGraph, query: GapQuery): ResolvedGap {
  const added = query.add ? resolveNames(graph, query.add, "--add") : [];
  const removed = query.remove ? resolveNames(graph, query.remove, "--remove") : [];

  let known: Skill[];
  let knownSource: KnownSource;
  if (query.known !== undefined) {
    known = resolveNames(graph, query.known, "--known");
    knownSource = "override";
  } else if (query.profile) {
    known = resolveNames(
      graph,
      query.profile.skills.map((s) => s.name),
      "profile",
    );
    knownSource = "profile";
  } else {
    known = [];
    knownSource = "none";
  }

  known = uniqueSkills(known, added);
  known = withoutSkills(known, removed);

  let targets: Skill[];
  let targetSource: TargetSource;
  let goalText: string | undefined;
  if (query.target !== undefined) {
    targets = resolveNames(graph, query.target, "target");
    targetSource = "override";
  } else {
    const goal = query.profile?.goal?.trim();
    if (!goal) {
      throw new GapError(
        'gap needs a target: set a profile goal with "profile set-goal" or pass --target',
      );
    }
    goalText = query.profile?.goal;
    if (query.agentTargets && query.agentTargets.length > 0) {
      targets = [...query.agentTargets];
      targetSource = "agent";
    } else {
      targets = mapGoalToSkills(graph, goal);
      targetSource = "goal";
    }
    if (targets.length === 0) {
      throw new GapError(
        `No skills in the skill graph match the goal "${goalText}". ` +
          'Pass --target with skill names, or use "profile set-goal" with skill names in the text.',
      );
    }
  }

  if (targets.length === 0) {
    throw new GapError("gap needs a target: pass --target with at least one skill");
  }

  const analysis = analyzeGap(graph, known, targets, removed);
  return {
    ...analysis,
    knownSource,
    targetSource,
    added,
    removed,
    goalText,
    ...(targetSource === "agent" && query.agentRationale ? { agentRationale: query.agentRationale } : {}),
  };
}

/** Format a resolved gap analysis for the CLI. */
export function formatGap(result: ResolvedGap): string {
  const knownNames = result.known.map((s) => s.name).join(", ") || "(none)";
  const knownBits: string[] = [];
  if (result.knownSource === "profile") knownBits.push("from profile");
  else if (result.knownSource === "override") knownBits.push("from --known");
  if (result.added.length > 0) knownBits.push(`--add ${result.added.map((s) => s.name).join(", ")}`);
  if (result.removed.length > 0) {
    knownBits.push(`--remove ${result.removed.map((s) => s.name).join(", ")}`);
  }
  const knownSrc = knownBits.length > 0 ? `  (${knownBits.join("; ")})` : "";

  const targetNames = result.targets.map((s) => s.name).join(", ");
  let targetSrc = "";
  if (result.targetSource === "override") targetSrc = "  (from --target)";
  else if (result.goalText !== undefined) {
    const via = result.targetSource === "agent" ? "goal via agent" : "goal";
    targetSrc = `  (from ${via}: "${result.goalText}")`;
  }

  const lines = [`Known:   ${knownNames}${knownSrc}`, `Targets: ${targetNames}${targetSrc}`];
  if (result.agentRationale) lines.push(`Why:     ${result.agentRationale}`);
  lines.push("");
  if (result.steps.length === 0) {
    lines.push("No gaps: you already have everything needed.");
  } else {
    lines.push("Missing skills, in learning order:");
    result.steps.forEach((step, i) => {
      const serves = step.serves.map((s) => s.name).join(", ");
      lines.push(`  ${i + 1}. ${step.skill.name}  (for ${serves})`);
    });
  }
  return lines.join("\n");
}

/** Split a comma-separated skill list, preserving order and dropping empties. */
export function parseSkillList(list: string | undefined): string[] | undefined {
  if (list === undefined) return undefined;
  return list.split(",").map((s) => s.trim()).filter(Boolean);
}
