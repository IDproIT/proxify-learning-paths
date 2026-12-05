import { formatDuration, hoursToDays } from "./effort.js";
import type { SkillGraph } from "./graph.js";
import type { LearningPath, PathStep } from "./path.js";
import { PathError } from "./path.js";

export interface MarkResult {
  readonly path: LearningPath;
  readonly step: PathStep;
  readonly alreadyDone: boolean;
  readonly alreadyTodo: boolean;
}

export interface ProgressStatus {
  readonly path: LearningPath;
  readonly done: readonly PathStep[];
  readonly remaining: readonly PathStep[];
  readonly next?: PathStep;
  readonly blockedBy: readonly string[];
  readonly doneHours: number;
  readonly remainingHours: number;
  readonly remainingDays: number;
  readonly percentSteps: number;
  readonly percentHours: number;
}

/** Find a step by 1-based order number, or by case-insensitive skill name. */
export function findStep(path: LearningPath, token: string): PathStep {
  const trimmed = token.trim();
  if (trimmed === "") throw new PathError("A step number or skill name is required");
  if (/^[0-9]+$/.test(trimmed)) {
    const order = Number(trimmed);
    const step = path.steps.find((s) => s.order === order);
    if (!step) {
      throw new PathError(`No step ${order} in learning path v${path.version}`);
    }
    return step;
  }
  const key = trimmed.toLowerCase();
  const step = path.steps.find((s) => s.skill.name.toLowerCase() === key);
  if (!step) {
    throw new PathError(`No step for skill "${trimmed}" in learning path v${path.version}`);
  }
  return step;
}

function replaceStep(path: LearningPath, updated: PathStep): LearningPath {
  return { ...path, steps: path.steps.map((step) => (step.order === updated.order ? updated : step)) };
}

export function markStepDone(
  path: LearningPath,
  token: string,
  completedAt = new Date().toISOString(),
): MarkResult {
  const step = findStep(path, token);
  if (step.status === "done") {
    return { path, step, alreadyDone: true, alreadyTodo: false };
  }
  const updated: PathStep = { ...step, status: "done", completedAt };
  const next = replaceStep(path, updated);
  return { path: next, step: updated, alreadyDone: false, alreadyTodo: false };
}

export function markStepUndo(path: LearningPath, token: string): MarkResult {
  const step = findStep(path, token);
  if (step.status !== "done") {
    return { path, step, alreadyDone: false, alreadyTodo: true };
  }
  const { completedAt: _ignored, ...rest } = step;
  const updated: PathStep = { ...rest, status: "todo" };
  const next = replaceStep(path, updated);
  return { path: next, step: updated, alreadyDone: false, alreadyTodo: false };
}

/** Prerequisite skill ids of a step that also appear as steps in this path. */
export function unmetPathPrerequisites(
  graph: SkillGraph,
  path: LearningPath,
  step: PathStep,
): string[] {
  const skill = graph.find(String(step.skill.id));
  if (!skill) return [];
  const needed = new Set(graph.prerequisites(skill).map((s) => s.id));
  return path.steps
    .filter((candidate) => needed.has(candidate.skill.id) && candidate.status !== "done")
    .map((candidate) => candidate.skill.name);
}

/**
 * Next step is the first todo in order whose path prerequisites are done.
 * If every todo is blocked, fall back to the first todo and list what blocks it.
 */
export function computeProgress(graph: SkillGraph, path: LearningPath): ProgressStatus {
  const done = path.steps.filter((step) => step.status === "done");
  const remaining = path.steps.filter((step) => step.status !== "done");
  const ready = remaining.filter((step) => unmetPathPrerequisites(graph, path, step).length === 0);
  const next = ready[0] ?? remaining[0];
  const blockedBy = next && ready[0] === undefined ? unmetPathPrerequisites(graph, path, next) : [];
  const doneHours = done.reduce((sum, step) => sum + step.hours, 0);
  const remainingHours = remaining.reduce((sum, step) => sum + step.hours, 0);
  const totalSteps = path.steps.length;
  const totalHours = path.totalHours;
  return {
    path,
    done,
    remaining,
    next,
    blockedBy,
    doneHours,
    remainingHours,
    remainingDays: hoursToDays(remainingHours, path.hoursPerDay),
    percentSteps: totalSteps === 0 ? 100 : Math.round((done.length / totalSteps) * 100),
    percentHours: totalHours === 0 ? 100 : Math.round((doneHours / totalHours) * 100),
  };
}

export function formatProgress(graph: SkillGraph, path: LearningPath): string {
  const status = computeProgress(graph, path);
  const total = path.steps.length;
  const lines = [
    `Progress on learning path v${path.version}`,
    `Complete: ${status.done.length} of ${total} step${total === 1 ? "" : "s"} (${status.percentSteps}%), ${status.doneHours} of ${path.totalHours} hours (${status.percentHours}%)`,
    "",
  ];

  if (status.done.length === 0) {
    lines.push("Done: (none)");
  } else {
    lines.push("Done:");
    for (const step of status.done) {
      const when = step.completedAt ? `  (completed ${step.completedAt})` : "";
      lines.push(`  ${step.order}. ${step.skill.name}${when}`);
    }
  }

  lines.push("");
  if (!status.next) {
    lines.push("Next: (none)  All steps are done.");
  } else if (status.blockedBy.length > 0) {
    lines.push(
      `Next: ${status.next.order}. ${status.next.skill.name}  (blocked on ${status.blockedBy.join(", ")})`,
    );
    lines.push(`     ${formatDuration(status.next.hours, status.next.hoursPerDay)}`);
  } else {
    lines.push(`Next: ${status.next.order}. ${status.next.skill.name}  [${status.next.status}]  ${formatDuration(status.next.hours, status.next.hoursPerDay)}`);
    if (status.next.description) lines.push(`     ${status.next.description}`);
    if (status.next.resource) lines.push(`     Resource: ${status.next.resource}`);
  }

  lines.push("");
  if (status.remaining.length === 0) {
    lines.push("Remaining: (none)");
  } else {
    lines.push("Remaining:");
    for (const step of status.remaining) {
      lines.push(
        `  ${step.order}. ${step.skill.name}  [${step.status}]  ${formatDuration(step.hours, step.hoursPerDay)}`,
      );
    }
  }

  lines.push("");
  lines.push(`Remaining effort: ${formatDuration(status.remainingHours, path.hoursPerDay)}`);
  return lines.join("\n");
}
