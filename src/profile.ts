import { randomBytes } from "node:crypto";
import { access, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { SkillGraph } from "./graph.js";

/** Environment variable that redirects the profile directory (useful in tests). */
export const PROFILE_HOME_ENV = "LEARNING_PATHS_HOME";

export interface ProfileSkill {
  readonly name: string;
  readonly level?: number;
  readonly years?: number;
}

export interface Profile {
  readonly skills: readonly ProfileSkill[];
  readonly goal?: string;
}

export class ProfileError extends Error {
  override readonly name = "ProfileError";
}

export function defaultProfileDir(): string {
  const override = process.env[PROFILE_HOME_ENV]?.trim();
  return override ? override : join(homedir(), ".learning-paths");
}

export function defaultProfilePath(): string {
  return join(defaultProfileDir(), "profile.json");
}

export function emptyProfile(): Profile {
  return { skills: [] };
}

export function parseLevel(raw: string): number {
  const trimmed = raw.trim();
  if (!/^[0-9]+$/.test(trimmed)) {
    throw new ProfileError(`Level must be an integer from 1 to 5, got "${raw}"`);
  }
  const n = Number(trimmed);
  if (n < 1 || n > 5) {
    throw new ProfileError(`Level must be an integer from 1 to 5, got "${raw}"`);
  }
  return n;
}

export function parseYears(raw: string): number {
  const trimmed = raw.trim();
  const n = Number(trimmed);
  if (trimmed === "" || !Number.isFinite(n) || n < 0) {
    throw new ProfileError(`Years must be a number of 0 or more, got "${raw}"`);
  }
  return n;
}

/** Validate parsed JSON and return a typed profile, or throw ProfileError. */
export function parseProfile(data: unknown): Profile {
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    throw new ProfileError("Profile must be a JSON object");
  }
  const v = data as Record<string, unknown>;
  if (!Array.isArray(v["skills"])) {
    throw new ProfileError('Profile must have a "skills" array');
  }

  const skills: ProfileSkill[] = [];
  const seen = new Set<string>();
  v["skills"].forEach((item: unknown, index: number) => {
    const skill = parseProfileSkill(item, index);
    const key = skill.name.toLowerCase();
    if (seen.has(key)) {
      throw new ProfileError(`Duplicate skill "${skill.name}" in the profile`);
    }
    seen.add(key);
    skills.push(skill);
  });

  const profile: { skills: ProfileSkill[]; goal?: string } = { skills };
  if (v["goal"] !== undefined) {
    if (typeof v["goal"] !== "string" || v["goal"].trim() === "") {
      throw new ProfileError('Profile "goal" must be a non-empty string when set');
    }
    profile.goal = v["goal"].trim();
  }
  return profile;
}

function parseProfileSkill(item: unknown, index: number): ProfileSkill {
  if (typeof item !== "object" || item === null || Array.isArray(item)) {
    throw new ProfileError(`Invalid profile skill at index ${index}`);
  }
  const v = item as Record<string, unknown>;
  if (typeof v["name"] !== "string" || v["name"].trim() === "") {
    throw new ProfileError(`Profile skill at index ${index} needs a non-empty name`);
  }
  const skill: { name: string; level?: number; years?: number } = { name: v["name"].trim() };
  if (v["level"] !== undefined) {
    if (!Number.isInteger(v["level"]) || (v["level"] as number) < 1 || (v["level"] as number) > 5) {
      throw new ProfileError(
        `Profile skill "${skill.name}" has invalid level (must be an integer from 1 to 5)`,
      );
    }
    skill.level = v["level"] as number;
  }
  if (v["years"] !== undefined) {
    if (typeof v["years"] !== "number" || !Number.isFinite(v["years"]) || (v["years"] as number) < 0) {
      throw new ProfileError(
        `Profile skill "${skill.name}" has invalid years (must be a number of 0 or more)`,
      );
    }
    skill.years = v["years"] as number;
  }
  return skill;
}

/** Look a name up in the skill graph and return the canonical name. */
export function canonicalSkillName(graph: SkillGraph, name: string): string {
  const skill = graph.find(name);
  if (!skill) throw new ProfileError(`Unknown skill: "${name}"`);
  return skill.name;
}

export function addOrUpdateSkill(
  profile: Profile,
  skill: ProfileSkill,
): { profile: Profile; updated: boolean } {
  const key = skill.name.toLowerCase();
  const index = profile.skills.findIndex((s) => s.name.toLowerCase() === key);
  if (index === -1) {
    return { profile: { ...profile, skills: [...profile.skills, skill] }, updated: false };
  }
  const previous = profile.skills[index]!;
  const merged: { name: string; level?: number; years?: number } = { name: skill.name };
  const level = skill.level ?? previous.level;
  const years = skill.years ?? previous.years;
  if (level !== undefined) merged.level = level;
  if (years !== undefined) merged.years = years;
  const skills = profile.skills.slice();
  skills[index] = merged;
  return { profile: { ...profile, skills }, updated: true };
}

export function removeSkill(profile: Profile, name: string): Profile {
  const key = name.toLowerCase();
  if (!profile.skills.some((s) => s.name.toLowerCase() === key)) {
    throw new ProfileError(`Skill "${name}" is not in the profile`);
  }
  return { ...profile, skills: profile.skills.filter((s) => s.name.toLowerCase() !== key) };
}

export function setGoal(profile: Profile, goal: string): Profile {
  const text = goal.trim();
  if (text === "") throw new ProfileError("Goal text must not be empty");
  return { ...profile, goal: text };
}

export async function loadProfile(path = defaultProfilePath()): Promise<Profile> {
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      throw new ProfileError(
        `No profile found at ${path}. Run "learning-paths profile init" to create one.`,
      );
    }
    throw new ProfileError(`Cannot read profile: ${(err as Error).message}`);
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (err) {
    throw new ProfileError(`Profile is not valid JSON: ${(err as Error).message}`);
  }
  return parseProfile(json);
}

/** Write the profile atomically: temp file in the same directory, then rename. */
export async function saveProfile(profile: Profile, path = defaultProfilePath()): Promise<void> {
  const dir = dirname(path);
  await mkdir(dir, { recursive: true });
  const tmp = join(dir, `.profile.${process.pid}.${randomBytes(6).toString("hex")}.tmp`);
  const body = JSON.stringify(profile, null, 2) + "\n";
  try {
    await writeFile(tmp, body, { encoding: "utf8", mode: 0o600 });
    await rename(tmp, path);
  } catch (err) {
    await unlink(tmp).catch(() => undefined);
    throw new ProfileError(`Cannot write profile: ${(err as Error).message}`);
  }
}

export async function initProfile(path = defaultProfilePath(), force = false): Promise<void> {
  if (!force && (await exists(path))) {
    throw new ProfileError(`Profile already exists at ${path} (use --force to overwrite)`);
  }
  await saveProfile(emptyProfile(), path);
}

export function formatProfile(profile: Profile, path: string): string {
  const lines = [`Profile: ${path}`, "", `Goal: ${profile.goal ?? "(none)"}`, ""];
  if (profile.skills.length === 0) {
    lines.push("Skills: (none)");
  } else {
    lines.push("Skills:");
    for (const skill of profile.skills) {
      const bits: string[] = [];
      if (skill.level !== undefined) bits.push(`level ${skill.level}`);
      if (skill.years !== undefined) bits.push(skill.years === 1 ? "1 year" : `${skill.years} years`);
      lines.push(bits.length > 0 ? `  ${skill.name}  ${bits.join(", ")}` : `  ${skill.name}`);
    }
  }
  return lines.join("\n");
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw new ProfileError(`Cannot access profile: ${(err as Error).message}`);
  }
}
