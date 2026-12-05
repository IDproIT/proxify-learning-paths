import type { SkillGraph } from "./graph.js";
import type { Skill } from "./skills.js";

/**
 * Lowercased aliases for common abbreviations and punctuation-free forms
 * that are not already implied by a skill's own name.
 * Exact and punctuation-stripped names are added automatically.
 */
export const GOAL_SYNONYMS: Readonly<Record<string, string>> = {
  ts: "TypeScript",
  js: "JavaScript",
  node: "Node.js",
  nodejs: "Node.js",
  "node js": "Node.js",
  react: "React.js",
  reactjs: "React.js",
  "react js": "React.js",
  vue: "Vue.js",
  vuejs: "Vue.js",
  nextjs: "Next.js",
  "next js": "Next.js",
  express: "Express.js",
  expressjs: "Express.js",
  nestjs: "Nest.js",
  postgres: "PostgreSQL",
  postgresql: "PostgreSQL",
  k8s: "Kubernetes",
  dotnet: ".NET",
  "dot net": ".NET",
  csharp: "C#",
  "c sharp": "C#",
  cpp: "C++",
  cplusplus: "C++",
  "c plus plus": "C++",
  golang: "Golang",
  py: "Python",
  mongo: "MongoDB",
  reactnative: "React Native",
};

interface Pattern {
  readonly pattern: string;
  readonly skill: Skill;
}

function isTokenChar(ch: string | undefined): boolean {
  return ch !== undefined && /[A-Za-z0-9]/.test(ch);
}

function hasWordBounds(text: string, start: number, length: number): boolean {
  return !isTokenChar(text[start - 1]) && !isTokenChar(text[start + length]);
}

function overlaps(start: number, end: number, used: readonly { start: number; end: number }[]): boolean {
  return used.some((span) => start < span.end && end > span.start);
}

function compactName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function spacedName(name: string): string {
  return name
    .toLowerCase()
    .replace(/#/g, " sharp ")
    .replace(/\+/g, " plus ")
    .replace(/[._-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function addPattern(map: Map<string, Skill>, pattern: string, skill: Skill, exact: boolean): void {
  const key = pattern.toLowerCase().replace(/\s+/g, " ").trim();
  if (key.length === 0) return;
  const existing = map.get(key);
  if (!existing || (exact && existing.id !== skill.id)) map.set(key, skill);
}

/** Build search patterns for every skill: exact name, compact/spaced forms, and synonyms. */
export function goalPatterns(graph: SkillGraph): Pattern[] {
  const map = new Map<string, Skill>();
  for (const skill of graph.all()) {
    addPattern(map, skill.name, skill, true);
    const compact = compactName(skill.name);
    if (compact.length >= 4 && compact !== skill.name.toLowerCase()) {
      addPattern(map, compact, skill, false);
    }
    const spaced = spacedName(skill.name);
    if (spaced.length >= 4 && spaced !== skill.name.toLowerCase()) {
      addPattern(map, spaced, skill, false);
    }
  }
  for (const [alias, canonical] of Object.entries(GOAL_SYNONYMS)) {
    const skill = graph.find(canonical);
    if (skill) addPattern(map, alias, skill, false);
  }
  return [...map.entries()]
    .map(([pattern, skill]) => ({ pattern, skill }))
    .sort((a, b) => b.pattern.length - a.pattern.length || a.pattern.localeCompare(b.pattern));
}

/**
 * Find skills mentioned in free-text `goal`. Longest names and aliases win,
 * word boundaries are required (so "Java" does not match inside "JavaScript",
 * and "C#" / "Node.js" still match), and results are ordered by first mention.
 */
export function mapGoalToSkills(graph: SkillGraph, goal: string): Skill[] {
  const haystack = goal.toLowerCase();
  const used: { start: number; end: number }[] = [];
  const found = new Map<number, { skill: Skill; at: number }>();

  for (const { pattern, skill } of goalPatterns(graph)) {
    let from = 0;
    while (from <= haystack.length) {
      const start = haystack.indexOf(pattern, from);
      if (start === -1) break;
      const end = start + pattern.length;
      from = start + 1;
      if (!hasWordBounds(haystack, start, pattern.length)) continue;
      if (overlaps(start, end, used)) continue;
      used.push({ start, end });
      const previous = found.get(skill.id);
      if (!previous || start < previous.at) found.set(skill.id, { skill, at: start });
      break;
    }
  }

  return [...found.values()]
    .sort((a, b) => a.at - b.at || a.skill.name.localeCompare(b.skill.name))
    .map((entry) => entry.skill);
}
