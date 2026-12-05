import { randomBytes } from "node:crypto";
import { mkdir, readdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  describeStep,
  estimateEffort,
  formatDuration,
  HOURS_PER_DAY,
  hoursToDays,
  officialDocs,
} from "./effort.js";
import type { KnownSource, ResolvedGap, TargetSource } from "./gap.js";
import type { SkillGraph } from "./graph.js";
import { defaultProfileDir } from "./profile.js";
import type { Profile } from "./profile.js";
import type { Skill } from "./skills.js";

export class PathError extends Error {
  override readonly name = "PathError";
}

export type StepStatus = "todo" | "done";

export interface PathSkillRef {
  readonly id: number;
  readonly name: string;
}

export interface PathStep {
  readonly order: number;
  readonly skill: PathSkillRef;
  readonly hours: number;
  readonly days: number;
  readonly hoursPerDay: number;
  readonly description: string;
  readonly resource?: string;
  readonly serves: readonly PathSkillRef[];
  readonly status: StepStatus;
}

export interface LearningPath {
  readonly version: number;
  readonly createdAt: string;
  readonly known: readonly PathSkillRef[];
  readonly targets: readonly PathSkillRef[];
  readonly knownSource: KnownSource;
  readonly targetSource: TargetSource;
  readonly goalText?: string;
  readonly added: readonly PathSkillRef[];
  readonly removed: readonly PathSkillRef[];
  readonly steps: readonly PathStep[];
  readonly totalHours: number;
  readonly totalDays: number;
  readonly hoursPerDay: number;
  readonly unchangedFrom?: number;
}

export function defaultPathsDir(): string {
  return join(defaultProfileDir(), "paths");
}

export function pathFile(version: number, dir = defaultPathsDir()): string {
  return join(dir, `path-v${version}.json`);
}

function ref(skill: Skill): PathSkillRef {
  return { id: skill.id, name: skill.name };
}

function sameRefs(a: readonly PathSkillRef[], b: readonly PathSkillRef[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((item, i) => item.id === b[i]?.id && item.name === b[i]?.name);
}

function sameSteps(a: readonly PathStep[], b: readonly PathStep[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((step, i) => {
    const other = b[i];
    if (!other) return false;
    return (
      step.skill.id === other.skill.id &&
      step.hours === other.hours &&
      step.description === other.description &&
      step.resource === other.resource &&
      sameRefs(step.serves, other.serves)
    );
  });
}

export function pathsEquivalent(a: LearningPath, b: Pick<LearningPath, "known" | "targets" | "steps">): boolean {
  return sameRefs(a.known, b.known) && sameRefs(a.targets, b.targets) && sameSteps(a.steps, b.steps);
}

/** Build an unsaved path from a resolved gap. Version and createdAt are added on save. */
export function buildPath(
  graph: SkillGraph,
  gap: ResolvedGap,
  profile?: Profile,
): Omit<LearningPath, "version" | "createdAt" | "unchangedFrom"> {
  const steps: PathStep[] = gap.steps.map((item, index) => {
    const effort = estimateEffort(graph, item.skill, profile);
    const resource = officialDocs(item.skill.name);
    const step: PathStep = {
      order: index + 1,
      skill: ref(item.skill),
      hours: effort.hours,
      days: effort.days,
      hoursPerDay: effort.hoursPerDay,
      description: describeStep(graph, item.skill, item.serves, effort.related),
      serves: item.serves.map(ref),
      status: "todo",
    };
    return resource ? { ...step, resource } : step;
  });
  const totalHours = steps.reduce((sum, step) => sum + step.hours, 0);
  return {
    known: gap.known.map(ref),
    targets: gap.targets.map(ref),
    knownSource: gap.knownSource,
    targetSource: gap.targetSource,
    goalText: gap.goalText,
    added: gap.added.map(ref),
    removed: gap.removed.map(ref),
    steps,
    totalHours,
    totalDays: hoursToDays(totalHours),
    hoursPerDay: HOURS_PER_DAY,
  };
}

const VERSION_FILE = /^path-v(\d+)\.json$/;

export async function listVersions(dir = defaultPathsDir()): Promise<number[]> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw new PathError(`Cannot read paths directory: ${(err as Error).message}`);
  }
  return names
    .map((name) => {
      const match = VERSION_FILE.exec(name);
      return match ? Number(match[1]) : undefined;
    })
    .filter((n): n is number => n !== undefined && n > 0)
    .sort((a, b) => a - b);
}

export async function latestVersion(dir = defaultPathsDir()): Promise<number | undefined> {
  const versions = await listVersions(dir);
  return versions[versions.length - 1];
}

export function parseLearningPath(data: unknown): LearningPath {
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    throw new PathError("Path file must be a JSON object");
  }
  const v = data as Record<string, unknown>;
  if (!Number.isInteger(v["version"]) || (v["version"] as number) < 1) {
    throw new PathError("Path file needs a positive integer version");
  }
  if (typeof v["createdAt"] !== "string" || v["createdAt"].trim() === "") {
    throw new PathError("Path file needs a createdAt timestamp");
  }
  if (!Array.isArray(v["steps"])) throw new PathError('Path file must have a "steps" array');
  const steps = v["steps"].map((item, index) => parseStep(item, index));
  const known = parseRefs(v["known"], "known");
  const targets = parseRefs(v["targets"], "targets");
  const added = Array.isArray(v["added"]) ? parseRefs(v["added"], "added") : [];
  const removed = Array.isArray(v["removed"]) ? parseRefs(v["removed"], "removed") : [];
  const knownSource = parseSource(v["knownSource"], ["profile", "override", "none"], "knownSource");
  const targetSource = parseSource(v["targetSource"], ["goal", "override"], "targetSource") as TargetSource;
  if (typeof v["totalHours"] !== "number" || !Number.isFinite(v["totalHours"])) {
    throw new PathError("Path file needs a numeric totalHours");
  }
  const hoursPerDay = typeof v["hoursPerDay"] === "number" ? v["hoursPerDay"] : HOURS_PER_DAY;
  const path: LearningPath = {
    version: v["version"] as number,
    createdAt: v["createdAt"] as string,
    known,
    targets,
    knownSource: knownSource as KnownSource,
    targetSource,
    added,
    removed,
    steps,
    totalHours: v["totalHours"] as number,
    totalDays: typeof v["totalDays"] === "number" ? v["totalDays"] : hoursToDays(v["totalHours"] as number, hoursPerDay),
    hoursPerDay,
  };
  if (typeof v["goalText"] === "string") {
    return withOptional(path, { goalText: v["goalText"], unchangedFrom: optionalInt(v["unchangedFrom"]) });
  }
  return withOptional(path, { unchangedFrom: optionalInt(v["unchangedFrom"]) });
}

function withOptional(
  path: LearningPath,
  extra: { goalText?: string; unchangedFrom?: number },
): LearningPath {
  return {
    ...path,
    ...(extra.goalText !== undefined ? { goalText: extra.goalText } : {}),
    ...(extra.unchangedFrom !== undefined ? { unchangedFrom: extra.unchangedFrom } : {}),
  };
}

function optionalInt(value: unknown): number | undefined {
  return Number.isInteger(value) ? (value as number) : undefined;
}

function parseSource(value: unknown, allowed: readonly string[], label: string): string {
  if (typeof value !== "string" || !allowed.includes(value)) {
    throw new PathError(`Path file has an invalid ${label}`);
  }
  return value;
}

function parseRefs(value: unknown, label: string): PathSkillRef[] {
  if (!Array.isArray(value)) throw new PathError(`Path file must have a "${label}" array`);
  return value.map((item, index) => {
    if (typeof item !== "object" || item === null) {
      throw new PathError(`Invalid ${label} entry at index ${index}`);
    }
    const v = item as Record<string, unknown>;
    if (!Number.isInteger(v["id"]) || typeof v["name"] !== "string" || v["name"].trim() === "") {
      throw new PathError(`Invalid ${label} entry at index ${index}`);
    }
    return { id: v["id"] as number, name: v["name"] };
  });
}

function parseStep(item: unknown, index: number): PathStep {
  if (typeof item !== "object" || item === null) {
    throw new PathError(`Invalid path step at index ${index}`);
  }
  const v = item as Record<string, unknown>;
  if (!Number.isInteger(v["order"]) || (v["order"] as number) < 1) {
    throw new PathError(`Path step ${index + 1} needs a positive order`);
  }
  if (typeof v["skill"] !== "object" || v["skill"] === null) {
    throw new PathError(`Path step ${index + 1} needs a skill`);
  }
  const skill = v["skill"] as Record<string, unknown>;
  if (!Number.isInteger(skill["id"]) || typeof skill["name"] !== "string") {
    throw new PathError(`Path step ${index + 1} has an invalid skill`);
  }
  if (typeof v["hours"] !== "number" || !Number.isFinite(v["hours"]) || v["hours"] < 0) {
    throw new PathError(`Path step ${index + 1} has invalid hours`);
  }
  const status = v["status"];
  if (status !== "todo" && status !== "done") {
    throw new PathError(`Path step ${index + 1} has invalid status`);
  }
  const serves = Array.isArray(v["serves"]) ? parseRefs(v["serves"], `step ${index + 1} serves`) : [];
  const hoursPerDay = typeof v["hoursPerDay"] === "number" ? v["hoursPerDay"] : HOURS_PER_DAY;
  const step: PathStep = {
    order: v["order"] as number,
    skill: { id: skill["id"] as number, name: skill["name"] as string },
    hours: v["hours"] as number,
    days: typeof v["days"] === "number" ? v["days"] : hoursToDays(v["hours"] as number, hoursPerDay),
    hoursPerDay,
    description: typeof v["description"] === "string" ? v["description"] : "",
    serves,
    status,
  };
  if (typeof v["resource"] === "string" && v["resource"].trim() !== "") {
    return { ...step, resource: v["resource"] };
  }
  return step;
}

export async function loadPath(version: number, dir = defaultPathsDir()): Promise<LearningPath> {
  const file = pathFile(version, dir);
  let raw: string;
  try {
    raw = await readFile(file, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      throw new PathError(`No learning path v${version} found at ${file}. Run "learning-paths path generate" first.`);
    }
    throw new PathError(`Cannot read path: ${(err as Error).message}`);
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (err) {
    throw new PathError(`Path file is not valid JSON: ${(err as Error).message}`);
  }
  const path = parseLearningPath(json);
  if (path.version !== version) {
    throw new PathError(`Path file ${file} claims version ${path.version}, expected ${version}`);
  }
  return path;
}

export async function loadLatestPath(dir = defaultPathsDir()): Promise<LearningPath> {
  const version = await latestVersion(dir);
  if (version === undefined) {
    throw new PathError(
      `No learning paths found in ${dir}. Run "learning-paths path generate" to create one.`,
    );
  }
  return loadPath(version, dir);
}

/** Write a new versioned path file. Never overwrites an existing version. */
export async function saveNewPath(
  draft: Omit<LearningPath, "version" | "createdAt" | "unchangedFrom">,
  dir = defaultPathsDir(),
  createdAt = new Date().toISOString(),
): Promise<LearningPath> {
  const versions = await listVersions(dir);
  const version = (versions[versions.length - 1] ?? 0) + 1;
  let unchangedFrom: number | undefined;
  if (versions.length > 0) {
    const latest = await loadPath(versions[versions.length - 1]!, dir);
    if (pathsEquivalent(latest, draft)) unchangedFrom = latest.version;
  }
  const path: LearningPath = {
    ...draft,
    version,
    createdAt,
    ...(unchangedFrom !== undefined ? { unchangedFrom } : {}),
  };
  await writeAtomic(pathFile(version, dir), path);
  return path;
}

async function writeAtomic(file: string, value: LearningPath): Promise<void> {
  const dir = join(file, "..");
  await mkdir(dir, { recursive: true });
  const tmp = join(dir, `.path.${process.pid}.${randomBytes(6).toString("hex")}.tmp`);
  try {
    await writeFile(tmp, JSON.stringify(value, null, 2) + "\n", { encoding: "utf8", mode: 0o600 });
    await rename(tmp, file);
  } catch (err) {
    await unlink(tmp).catch(() => undefined);
    throw new PathError(`Cannot write path: ${(err as Error).message}`);
  }
}

export function formatPath(path: LearningPath, file: string): string {
  const knownNames = path.known.map((s) => s.name).join(", ") || "(none)";
  const knownBits: string[] = [];
  if (path.knownSource === "profile") knownBits.push("from profile");
  else if (path.knownSource === "override") knownBits.push("from --known");
  if (path.added.length > 0) knownBits.push(`--add ${path.added.map((s) => s.name).join(", ")}`);
  if (path.removed.length > 0) knownBits.push(`--remove ${path.removed.map((s) => s.name).join(", ")}`);
  const knownSrc = knownBits.length > 0 ? `  (${knownBits.join("; ")})` : "";

  const targetNames = path.targets.map((s) => s.name).join(", ") || "(none)";
  let targetSrc = "";
  if (path.targetSource === "override") targetSrc = "  (from --target)";
  else if (path.goalText !== undefined) targetSrc = `  (from goal: "${path.goalText}")`;

  const lines = [
    `Learning path v${path.version}  (saved ${path.createdAt})`,
    `Known:   ${knownNames}${knownSrc}`,
    `Targets: ${targetNames}${targetSrc}`,
    "",
  ];
  if (path.steps.length === 0) {
    lines.push("No steps: you already have everything needed.");
  } else {
    for (const step of path.steps) {
      const serves = step.serves.map((s) => s.name).join(", ");
      lines.push(
        `  ${step.order}. ${step.skill.name}  [${step.status}]  ${formatDuration(step.hours, step.hoursPerDay)}`,
      );
      if (serves) lines.push(`     ${step.description}`);
      else if (step.description) lines.push(`     ${step.description}`);
      if (step.resource) lines.push(`     Resource: ${step.resource}`);
    }
    lines.push("");
  }
  lines.push(`Total: ${formatDuration(path.totalHours, path.hoursPerDay)}  (${path.steps.length} step${path.steps.length === 1 ? "" : "s"})`);
  lines.push(`File: ${file}`);
  if (path.unchangedFrom !== undefined) {
    lines.push(`No changes from v${path.unchangedFrom}.`);
  }
  return lines.join("\n");
}

export function formatPathList(paths: readonly LearningPath[], dir: string): string {
  if (paths.length === 0) {
    return `No learning paths found in ${dir}. Run "learning-paths path generate" to create one.`;
  }
  const lines = [`Saved paths in ${dir}:`, ""];
  for (const path of paths) {
    const note = path.unchangedFrom !== undefined ? `  (no changes from v${path.unchangedFrom})` : "";
    lines.push(
      `  v${path.version}  ${path.createdAt}  ${path.steps.length} step${path.steps.length === 1 ? "" : "s"}, ${path.totalHours} hours${note}`,
    );
  }
  return lines.join("\n");
}
