import type { SkillGraph } from "./graph.js";
import type { Skill } from "./skills.js";

/** Render the prerequisite forest (or the subtree under `from`) as indented text. */
export function renderTree(graph: SkillGraph, from?: Skill): string {
  const lines: string[] = [];
  const walk = (skill: Skill, prefix: string, last: boolean, top: boolean): void => {
    lines.push(top ? skill.name : `${prefix}${last ? "└── " : "├── "}${skill.name}`);
    const kids = graph.childrenOf(skill);
    const next = top ? "" : prefix + (last ? "    " : "│   ");
    kids.forEach((kid, i) => walk(kid, next, i === kids.length - 1, false));
  };
  const roots = from ? [from] : graph.roots();
  for (const root of roots) walk(root, "", true, true);
  return lines.join("\n");
}
