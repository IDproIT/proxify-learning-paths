#!/usr/bin/env node
import { parseArgs } from "node:util";
import { analyzeGap } from "./gap.js";
import { SkillGraph } from "./graph.js";
import {
  addOrUpdateSkill,
  canonicalSkillName,
  defaultProfilePath,
  formatProfile,
  initProfile,
  loadProfile,
  parseLevel,
  parseYears,
  ProfileError,
  removeSkill,
  saveProfile,
  setGoal,
} from "./profile.js";
import { loadSkills, SkillDataError } from "./skills.js";
import type { Skill } from "./skills.js";
import { renderTree } from "./tree.js";

const HELP = `learning-paths - skill graph, gap analysis and learning paths

Usage:
  learning-paths tree [--from <skill>]
  learning-paths gap --known <a,b,...> --target <x,y,...>
  learning-paths profile init [--force]
  learning-paths profile show
  learning-paths profile add <skill> [--level <1-5>] [--years <n>]
  learning-paths profile remove <skill>
  learning-paths profile set-goal <text>
  learning-paths --help

Options:
  --from <skill>     Show only the subtree under a skill (name or id)
  --known <list>     Comma-separated skills you already have (name or id)
  --target <list>    Comma-separated skills you want (name or id)
  --level <1-5>      Proficiency level when adding a skill
  --years <n>        Years of experience when adding a skill
  --force            Overwrite an existing profile on init
  --skills <path>    Use another skills.json file
  -h, --help         Show this help

The skill profile is stored at ~/.learning-paths/profile.json by default.
Set LEARNING_PATHS_HOME to use a different directory.

Examples:
  learning-paths tree --from JavaScript
  learning-paths gap --known JavaScript --target "Next.js,Jest"
  learning-paths profile init
  learning-paths profile add TypeScript --level 3 --years 2
  learning-paths profile add "React Native" --level 2
  learning-paths profile set-goal "Ship a Next.js storefront"
  learning-paths profile show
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

async function handleProfile(
  graph: SkillGraph,
  positionals: string[],
  values: { force?: boolean; level?: string; years?: string },
): Promise<void> {
  const [action, ...rest] = positionals;
  if (!action) throw new UsageError("profile needs a subcommand: init, show, add, remove, set-goal");
  const path = defaultProfilePath();

  switch (action) {
    case "init": {
      await initProfile(path, values.force === true);
      console.log(`Created empty profile at ${path}`);
      break;
    }
    case "show": {
      const profile = await loadProfile(path);
      console.log(formatProfile(profile, path));
      break;
    }
    case "add": {
      const rawName = rest.join(" ").trim();
      if (rawName === "") throw new UsageError("profile add needs a skill name");
      const name = canonicalSkillName(graph, rawName);
      const skill: { name: string; level?: number; years?: number } = { name };
      if (values.level !== undefined) skill.level = parseLevel(values.level);
      if (values.years !== undefined) skill.years = parseYears(values.years);
      const loaded = await loadProfile(path);
      const { profile, updated } = addOrUpdateSkill(loaded, skill);
      await saveProfile(profile, path);
      const bits: string[] = [];
      const stored = profile.skills.find((s) => s.name === name);
      if (stored?.level !== undefined) bits.push(`level ${stored.level}`);
      if (stored?.years !== undefined) bits.push(stored.years === 1 ? "1 year" : `${stored.years} years`);
      const detail = bits.length > 0 ? ` (${bits.join(", ")})` : "";
      console.log(`${updated ? "Updated" : "Added"} ${name}${detail}`);
      break;
    }
    case "remove": {
      const rawName = rest.join(" ").trim();
      if (rawName === "") throw new UsageError("profile remove needs a skill name");
      const name = canonicalSkillName(graph, rawName);
      const profile = removeSkill(await loadProfile(path), name);
      await saveProfile(profile, path);
      console.log(`Removed ${name}`);
      break;
    }
    case "set-goal": {
      const text = rest.join(" ").trim();
      if (text === "") throw new UsageError("profile set-goal needs some text");
      const profile = setGoal(await loadProfile(path), text);
      await saveProfile(profile, path);
      console.log(`Goal set to: ${profile.goal}`);
      break;
    }
    default:
      throw new UsageError(`Unknown profile subcommand: ${action}`);
  }
}

async function main(argv: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      from: { type: "string" },
      known: { type: "string" },
      target: { type: "string" },
      skills: { type: "string" },
      level: { type: "string" },
      years: { type: "string" },
      force: { type: "boolean" },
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
    case "profile": {
      await handleProfile(graph, positionals.slice(1), values);
      break;
    }
    default:
      throw new UsageError(`Unknown command: ${command}`);
  }
}

main(process.argv.slice(2)).catch((err: unknown) => {
  if (
    err instanceof UsageError ||
    err instanceof SkillDataError ||
    err instanceof ProfileError ||
    (err as { code?: string }).code === "ERR_PARSE_ARGS_UNKNOWN_OPTION"
  ) {
    console.error(`Error: ${(err as Error).message}\n\nRun with --help for usage.`);
  } else {
    console.error(err);
  }
  process.exitCode = 1;
});
