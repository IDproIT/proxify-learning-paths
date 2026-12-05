#!/usr/bin/env node
import { parseArgs } from "node:util";
import { analyzeGap } from "./gap.js";
import { SkillGraph } from "./graph.js";
import { loadSkills, SkillDataError } from "./skills.js";
import type { Skill } from "./skills.js";
import { renderTree } from "./tree.js";

const HELP = `learning-paths - skill graph, gap analysis and learning paths

Usage:
  learning-paths tree [--from <skill>]
  learning-paths gap --known <a,b,...> --target <x,y,...>
  learning-paths --help

Options:
  --from <skill>     Show only the subtree under a skill (name or id)
  --known <list>     Comma-separated skills you already have (name or id)
  --target <list>    Comma-separated skills you want (name or id)
  --skills <path>    Use another skills.json file
  -h, --help         Show this help

Examples:
  learning-paths tree --from JavaScript
  learning-paths gap --known JavaScript --target "Next.js,Jest"
`;

function resolve(graph: SkillGraph, list: string | undefined, label: string): Skill[] {
  const names = (list ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return names.map((name) => {
    const skill = graph.find(name);
    if (!skill) throw new UsageError(`Unknown ${label} skill: "${name}"`);
    return skill;
  });
}

class UsageError extends Error {}

async function main(argv: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      from: { type: "string" },
      known: { type: "string" },
      target: { type: "string" },
      skills: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  const [command] = positionals;
  if (values.help || !command) {
    console.log(HELP);
    return;
  }

  const graph = new SkillGraph(await loadSkills(values.skills));

  switch (command) {
    case "tree": {
      const [from] = resolve(graph, values.from, "--from");
      console.log(renderTree(graph, from));
      console.log(`\n${graph.size} skills loaded`);
      break;
    }
    case "gap": {
      const targets = resolve(graph, values.target, "target");
      if (targets.length === 0) throw new UsageError("gap needs --target <skill[,skill]>");
      const known = resolve(graph, values.known, "known");
      const { missing } = analyzeGap(graph, known, targets);
      console.log(`Known:   ${known.map((s) => s.name).join(", ") || "(none)"}`);
      console.log(`Targets: ${targets.map((s) => s.name).join(", ")}`);
      if (missing.length === 0) {
        console.log("\nNo gaps: you already have everything needed.");
      } else {
        console.log(`\nMissing skills, in learning order:`);
        missing.forEach((s, i) => console.log(`  ${i + 1}. ${s.name}`));
      }
      break;
    }
    default:
      throw new UsageError(`Unknown command: ${command}`);
  }
}

main(process.argv.slice(2)).catch((err: unknown) => {
  if (err instanceof UsageError || err instanceof SkillDataError || (err as { code?: string }).code === "ERR_PARSE_ARGS_UNKNOWN_OPTION") {
    console.error(`Error: ${(err as Error).message}\n\nRun with --help for usage.`);
  } else {
    console.error(err);
  }
  process.exitCode = 1;
});
