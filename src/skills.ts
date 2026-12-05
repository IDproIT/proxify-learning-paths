import { readFile } from "node:fs/promises";

/** A skill as stored in skills.json. `parent_id` is the prerequisite skill. */
export interface Skill {
  readonly id: number;
  readonly name: string;
  readonly parent_id: number | null;
}

export class SkillDataError extends Error {
  override readonly name = "SkillDataError";
}

/** Default location of the bundled skill graph (works from src/ and dist/). */
export const DEFAULT_SKILLS_URL = new URL("../skills.json", import.meta.url);

function isSkill(value: unknown): value is Skill {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    Number.isInteger(v["id"]) &&
    typeof v["name"] === "string" &&
    v["name"].trim() !== "" &&
    (v["parent_id"] === null || Number.isInteger(v["parent_id"]))
  );
}

/** Validate parsed JSON and return typed skills, or throw SkillDataError. */
export function parseSkills(data: unknown): Skill[] {
  if (!Array.isArray(data)) {
    throw new SkillDataError("skills.json must contain an array");
  }
  const skills: Skill[] = [];
  data.forEach((item: unknown, index) => {
    if (!isSkill(item)) {
      throw new SkillDataError(`Invalid skill at index ${index}: ${JSON.stringify(item)}`);
    }
    skills.push({ id: item.id, name: item.name, parent_id: item.parent_id });
  });
  return skills;
}

export async function loadSkills(source: URL | string = DEFAULT_SKILLS_URL): Promise<Skill[]> {
  let raw: string;
  try {
    raw = await readFile(source, "utf8");
  } catch (err) {
    throw new SkillDataError(`Cannot read skills file: ${(err as Error).message}`);
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (err) {
    throw new SkillDataError(`skills file is not valid JSON: ${(err as Error).message}`);
  }
  return parseSkills(json);
}
