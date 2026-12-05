import { type Skill, SkillDataError } from "./skills.js";

/** Indexed, validated prerequisite graph (a forest: each skill has at most one parent). */
export class SkillGraph {
  readonly #byId = new Map<number, Skill>();
  readonly #byName = new Map<string, Skill>();
  readonly #children = new Map<number, Skill[]>();

  constructor(skills: readonly Skill[]) {
    for (const skill of skills) {
      if (this.#byId.has(skill.id)) throw new SkillDataError(`Duplicate skill id ${skill.id}`);
      const key = skill.name.toLowerCase();
      if (this.#byName.has(key)) throw new SkillDataError(`Duplicate skill name "${skill.name}"`);
      this.#byId.set(skill.id, skill);
      this.#byName.set(key, skill);
    }
    for (const skill of skills) {
      if (skill.parent_id === null) continue;
      if (!this.#byId.has(skill.parent_id)) {
        throw new SkillDataError(`Skill "${skill.name}" has unknown parent_id ${skill.parent_id}`);
      }
      const siblings = this.#children.get(skill.parent_id) ?? [];
      siblings.push(skill);
      this.#children.set(skill.parent_id, siblings);
    }
    for (const skill of skills) this.#assertAcyclic(skill);
  }

  #assertAcyclic(start: Skill): void {
    const seen = new Set<number>();
    for (let s: Skill | undefined = start; s; s = s.parent_id === null ? undefined : this.#byId.get(s.parent_id)) {
      if (seen.has(s.id)) throw new SkillDataError(`Cycle detected at skill "${s.name}"`);
      seen.add(s.id);
    }
  }

  get size(): number {
    return this.#byId.size;
  }

  /** All skills, sorted by name. */
  all(): Skill[] {
    return [...this.#byId.values()].sort(byName);
  }

  /** Look a skill up by numeric id or case-insensitive name. */
  find(query: string): Skill | undefined {
    const trimmed = query.trim();
    if (/^\d+$/.test(trimmed)) return this.#byId.get(Number(trimmed));
    return this.#byName.get(trimmed.toLowerCase());
  }

  roots(): Skill[] {
    return [...this.#byId.values()].filter((s) => s.parent_id === null).sort(byName);
  }

  childrenOf(skill: Skill): Skill[] {
    return [...(this.#children.get(skill.id) ?? [])].sort(byName);
  }

  /** Number of ancestors (0 for a root skill). */
  depth(skill: Skill): number {
    return this.prerequisites(skill).length;
  }

  parentOf(skill: Skill): Skill | undefined {
    return skill.parent_id === null ? undefined : this.#byId.get(skill.parent_id);
  }

  /** Prerequisite chain of a skill, root first, excluding the skill itself. */
  prerequisites(skill: Skill): Skill[] {
    const chain: Skill[] = [];
    for (let id = skill.parent_id; id !== null; ) {
      const parent = this.#byId.get(id);
      if (!parent) break;
      chain.unshift(parent);
      id = parent.parent_id;
    }
    return chain;
  }
}

const byName = (a: Skill, b: Skill): number => a.name.localeCompare(b.name);
