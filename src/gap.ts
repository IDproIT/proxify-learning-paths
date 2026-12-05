import type { SkillGraph } from "./graph.js";
import type { Skill } from "./skills.js";

export interface GapAnalysis {
  readonly known: readonly Skill[];
  readonly targets: readonly Skill[];
  /** Skills still to learn, ordered so every prerequisite precedes its dependants. */
  readonly missing: readonly Skill[];
}

/**
 * Gap analysis skeleton: for each target, the target and its prerequisite chain
 * minus what the user already knows, in learning order (roots first).
 * Knowing a skill implies knowing its prerequisites.
 */
export function analyzeGap(
  graph: SkillGraph,
  known: readonly Skill[],
  targets: readonly Skill[],
): GapAnalysis {
  const have = new Set<number>();
  for (const skill of known) {
    have.add(skill.id);
    for (const pre of graph.prerequisites(skill)) have.add(pre.id);
  }

  const missing: Skill[] = [];
  const queued = new Set<number>();
  for (const target of targets) {
    for (const skill of [...graph.prerequisites(target), target]) {
      if (have.has(skill.id) || queued.has(skill.id)) continue;
      queued.add(skill.id);
      missing.push(skill);
    }
  }
  return { known, targets, missing };
}
