import { formatDuration, hoursToDays } from "./effort.js";
import type { SkillGraph } from "./graph.js";
import type { LearningPath, PathStep } from "./path.js";
import { PathError } from "./path.js";

export interface MarkResult {
  readonly path: LearningPath;
  readonly step: PathStep;
  readonly alreadyDone: boolean;
  readonly alreadyTodo: boolean;
  /** True when the step is already at the requested percent (no write needed). */
  readonly unchanged?: boolean;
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

/** 0–100. Done steps are 100; omitted percent on a todo step is 0. */
export function stepPercent(step: PathStep): number {
  if (step.status === "done") return 100;
  return step.percent !== undefined && step.percent > 0 ? step.percent : 0;
}

/** Hours still left on a step, weighted by percent complete (one decimal). */
export function remainingHoursFor(step: PathStep): number {
  return Math.round((step.hours * (100 - stepPercent(step))) / 10) / 10;
}

export function completedHoursFor(step: PathStep): number {
  return Math.round((step.hours * stepPercent(step)) / 10) / 10;
}

export function parseStepPercent(raw: string): number {
  const trimmed = raw.trim();
  if (!/^[0-9]+$/.test(trimmed)) {
    throw new PathError("--percent must be an integer from 0 to 100");
  }
  const n = Number(trimmed);
  if (n < 0 || n > 100) throw new PathError("--percent must be an integer from 0 to 100");
  return n;
}

function withoutPercent(step: PathStep): PathStep {
  const { percent: _ignored, ...rest } = step;
  return rest;
}

function withoutCompletedAt(step: PathStep): PathStep {
  const { completedAt: _ignored, ...rest } = step;
  return rest;
}

export function markStepDone(
  path: LearningPath,
  token: string,
  completedAt = new Date().toISOString(),
  percent?: number,
): MarkResult {
  if (percent !== undefined && (!Number.isInteger(percent) || percent < 0 || percent > 100)) {
    throw new PathError("--percent must be an integer from 0 to 100");
  }
  const step = findStep(path, token);
  const target = percent === undefined ? 100 : percent;
  if (target === 100) {
    if (step.status === "done") {
      return { path, step, alreadyDone: true, alreadyTodo: false, unchanged: true };
    }
    const updated: PathStep = { ...withoutPercent(step), status: "done", completedAt };
    return { path: replaceStep(path, updated), step: updated, alreadyDone: false, alreadyTodo: false };
  }
  if (target === 0) {
    if (step.status === "todo" && stepPercent(step) === 0) {
      return { path, step, alreadyDone: false, alreadyTodo: true, unchanged: true };
    }
    const updated: PathStep = { ...withoutPercent(withoutCompletedAt(step)), status: "todo" };
    return { path: replaceStep(path, updated), step: updated, alreadyDone: false, alreadyTodo: false };
  }
  if (step.status !== "done" && step.percent === target) {
    return { path, step, alreadyDone: false, alreadyTodo: false, unchanged: true };
  }
  const updated: PathStep = { ...withoutCompletedAt(step), status: "todo", percent: target };
  return { path: replaceStep(path, updated), step: updated, alreadyDone: false, alreadyTodo: false };
}

export function markStepUndo(path: LearningPath, token: string): MarkResult {
  const step = findStep(path, token);
  if (step.status === "todo" && stepPercent(step) === 0) {
    return { path, step, alreadyDone: false, alreadyTodo: true, unchanged: true };
  }
  const updated: PathStep = { ...withoutPercent(withoutCompletedAt(step)), status: "todo" };
  return { path: replaceStep(path, updated), step: updated, alreadyDone: false, alreadyTodo: false };
}

export function addStepNote(
  path: LearningPath,
  token: string,
  text: string,
  at = new Date().toISOString(),
): { readonly path: LearningPath; readonly step: PathStep } {
  const trimmed = text.trim();
  if (trimmed === "") throw new PathError("A note cannot be empty");
  const step = findStep(path, token);
  const updated: PathStep = { ...step, notes: [...(step.notes ?? []), { text: trimmed, at }] };
  return { path: replaceStep(path, updated), step: updated };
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
  const doneHours = path.steps.reduce((sum, step) => sum + completedHoursFor(step), 0);
  const remainingHours = path.steps.reduce((sum, step) => sum + remainingHoursFor(step), 0);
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

  const formatNotes = (step: (typeof path.steps)[number]): void => {
    if (!step.notes) return;
    for (const note of step.notes) lines.push(`     Note (${note.at}): ${note.text}`);
  };

  if (status.done.length === 0) {
    lines.push("Done: (none)");
  } else {
    lines.push("Done:");
    for (const step of status.done) {
      const when = step.completedAt ? `  (completed ${step.completedAt})` : "";
      lines.push(`  ${step.order}. ${step.skill.name}${when}`);
      formatNotes(step);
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
    const badge = status.next.percent !== undefined ? `${status.next.percent}%` : status.next.status;
    const left = remainingHoursFor(status.next);
    const duration =
      left !== status.next.hours
        ? `${formatDuration(left, status.next.hoursPerDay)} remaining of ${formatDuration(status.next.hours, status.next.hoursPerDay)}`
        : formatDuration(status.next.hours, status.next.hoursPerDay);
    lines.push(`Next: ${status.next.order}. ${status.next.skill.name}  [${badge}]  ${duration}`);
    if (status.next.description) lines.push(`     ${status.next.description}`);
    if (status.next.resource) lines.push(`     Resource: ${status.next.resource}`);
    formatNotes(status.next);
  }

  lines.push("");
  if (status.remaining.length === 0) {
    lines.push("Remaining: (none)");
  } else {
    lines.push("Remaining:");
    for (const step of status.remaining) {
      const badge = step.percent !== undefined ? `${step.percent}%` : step.status;
      const left = remainingHoursFor(step);
      const duration =
        left !== step.hours
          ? `${formatDuration(left, step.hoursPerDay)} remaining of ${formatDuration(step.hours, step.hoursPerDay)}`
          : formatDuration(step.hours, step.hoursPerDay);
      lines.push(`  ${step.order}. ${step.skill.name}  [${badge}]  ${duration}`);
      formatNotes(step);
    }
  }

  lines.push("");
  lines.push(`Remaining effort: ${formatDuration(status.remainingHours, path.hoursPerDay)}`);
  return lines.join("\n");
}
