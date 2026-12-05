#!/usr/bin/env node
import { parseArgs } from "node:util";
import { AgentSession } from "./agent.js";
import { formatGap, GapError, parseSkillList, resolveGap } from "./gap.js";
import {
  defaultPathsDir,
  formatPath,
  formatPathList,
  loadLatestPath,
  loadPath,
  PathError,
  pathFile,
  applyAgentOutput,
  saveNewPath,
  savePath,
  buildPath,
  listVersions,
} from "./path.js";
import { addStepNote, formatProgress, markStepDone, markStepUndo, parseStepPercent } from "./progress.js";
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
  learning-paths gap [--known a,b] [--target x,y] [--add a,b] [--remove a,b] [--no-profile] [--no-agent]
  learning-paths profile init [--force]
  learning-paths profile show
  learning-paths path generate
  learning-paths path show
  learning-paths path show --version 1
  learning-paths path list
  learning-paths progress done 1
  learning-paths progress done 1 --percent 50
  learning-paths progress done "Node.js"
  learning-paths progress note 1 "finished the intro"
  learning-paths progress status
  learning-paths progress undo 1
  learning-paths profile add <skill> [--level <1-5>] [--years <n>]
  learning-paths profile remove <skill>
  learning-paths profile set-goal <text>
  learning-paths path generate [--known a,b] [--target x,y] [--add a,b] [--remove a,b] [--no-profile] [--no-agent]
  learning-paths path show [--version N]
  learning-paths path list
  learning-paths progress status [--version N]
  learning-paths progress show [--version N]
  learning-paths progress done <step|skill> [--percent N] [--version N]
  learning-paths progress note <step|skill> <text> [--version N]
  learning-paths progress undo <step|skill> [--version N]
  learning-paths --help

Options:
  --from <skill>     Show only the subtree under a skill (name or id)
  --known <list>     Replace profile skills for this run (name or id)
  --target <list>    Replace goal-derived targets for this run (name or id)
  --add <list>       Treat extra skills as known for this run (does not write the profile)
  --remove <list>    Treat skills as not known for this run (does not write the profile)
  --no-profile       Ignore the saved profile; requires --target
  --no-agent         Do not call the LLM agent (same as LP_AGENT=off)
  --level <1-5>      Proficiency level when adding a skill
  --years <n>        Years of experience when adding a skill
  --force            Overwrite an existing profile on init
  --version <N>      Path version for path show or progress (default: latest)
  --skills <path>    Use another skills.json file
  -h, --help         Show this help

The skill profile is stored at ~/.learning-paths/profile.json by default.
Set LEARNING_PATHS_HOME to use a different directory.

By default, gap and path generate read known skills from the profile and map
the profile goal to target skills by name and a small alias list (e.g. ts,
nextjs, node, react). --known replaces the profile skills; --target replaces
the goal mapping. Goal matching is deterministic and limited: if nothing
matches, pass --target. Paths are saved as ~/.learning-paths/paths/path-v<N>.json.

Agent (optional): with an API key in LP_LLM_API_KEY (or OPENAI_API_KEY,
XAI_API_KEY, GROK_API_KEY), gap and path generate ask an LLM to map a
free-text goal to skills, and path generate adds a short tip to each step.
Set LP_LLM_BASE_URL and LP_LLM_MODEL to choose the provider. If the agent is
unavailable or returns something invalid, a one-line notice goes to stderr
and the built-in behaviour is used. Use --no-agent or LP_AGENT=off to skip it.

Examples:
  learning-paths tree --from JavaScript
  learning-paths gap
  learning-paths gap --known JavaScript --target "Next.js,Jest"
  learning-paths gap --add Jest --remove TypeScript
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

async function runGap(
  graph: SkillGraph,
  values: {
    known?: string;
    target?: string;
    add?: string;
    remove?: string;
    "no-profile"?: boolean;
  },
  command = "gap",
  agent?: AgentSession,
): Promise<ReturnType<typeof resolveGap>> {
  const noProfile = values["no-profile"] === true;
  const hasKnown = values.known !== undefined;
  const hasTarget = values.target !== undefined;
  if (noProfile && !hasTarget) {
    throw new UsageError(`${command} --no-profile requires --target`);
  }

  const wantsProfile = !noProfile && (!hasKnown || !hasTarget);
  const requiresProfile = !noProfile && !hasTarget;
  let profile;
  if (wantsProfile) {
    try {
      profile = await loadProfile();
    } catch (err) {
      if (err instanceof ProfileError && /No profile found/.test(err.message)) {
        if (requiresProfile) {
          throw new GapError(
            `${err.message} Or pass --target, or --no-profile with --target.`,
          );
        }
        profile = undefined;
      } else {
        throw err;
      }
    }
  }

  let agentTargets;
  const goal = profile?.goal?.trim();
  if (agent && !hasTarget && goal) agentTargets = await agent.mapGoal(graph, goal);

  return resolveGap(graph, {
    profile,
    agentTargets: agentTargets?.skills,
    agentRationale: agentTargets?.rationale,
    known: parseSkillList(values.known),
    target: parseSkillList(values.target),
    add: parseSkillList(values.add),
    remove: parseSkillList(values.remove),
  });
}

function parseVersionFlag(raw: string | undefined): number | undefined {
  if (raw === undefined) return undefined;
  if (!/^[0-9]+$/.test(raw.trim()) || Number(raw) < 1) {
    throw new UsageError(`--version must be a positive integer, got "${raw}"`);
  }
  return Number(raw);
}

async function profileForEffort(noProfile: boolean) {
  if (noProfile) return undefined;
  try {
    return await loadProfile();
  } catch (err) {
    if (err instanceof ProfileError && /No profile found/.test(err.message)) return undefined;
    throw err;
  }
}

async function handlePath(
  graph: SkillGraph,
  positionals: string[],
  values: {
    known?: string;
    target?: string;
    add?: string;
    remove?: string;
    "no-profile"?: boolean;
    version?: string;
  },
  agent: AgentSession,
): Promise<void> {
  const [action] = positionals;
  if (!action) throw new UsageError("path needs a subcommand: generate, show, list");
  const dir = defaultPathsDir();

  switch (action) {
    case "generate": {
      const gap = await runGap(graph, values, "path generate", agent);
      const profile = await profileForEffort(values["no-profile"] === true);
      const draft = buildPath(graph, gap, profile);
      const tips = await agent.stepTips(graph, draft.steps, profile, gap.goalText);
      const path = await saveNewPath(applyAgentOutput(draft, tips, agent.record()), dir);
      const header =
        path.unchangedFrom !== undefined
          ? `Generated learning path v${path.version} (no changes from v${path.unchangedFrom})`
          : `Generated learning path v${path.version}`;
      console.log(`${header}\n`);
      console.log(formatPath(path, pathFile(path.version, dir)));
      break;
    }
    case "show": {
      const version = parseVersionFlag(values.version);
      const path = version === undefined ? await loadLatestPath(dir) : await loadPath(version, dir);
      console.log(formatPath(path, pathFile(path.version, dir)));
      break;
    }
    case "list": {
      const versions = await listVersions(dir);
      const paths = [];
      for (const version of versions) paths.push(await loadPath(version, dir));
      console.log(formatPathList(paths, dir));
      break;
    }
    default:
      throw new UsageError(`Unknown path subcommand: ${action}`);
  }
}

async function loadProgressPath(values: { version?: string }) {
  const dir = defaultPathsDir();
  const version = parseVersionFlag(values.version);
  return version === undefined ? loadLatestPath(dir) : loadPath(version, dir);
}

async function handleProgress(
  graph: SkillGraph,
  positionals: string[],
  values: { version?: string; percent?: string },
): Promise<void> {
  const [action, ...rest] = positionals;
  if (!action) throw new UsageError("progress needs a subcommand: status, show, done, note, undo");
  const dir = defaultPathsDir();

  switch (action) {
    case "status":
    case "show": {
      const path = await loadProgressPath(values);
      console.log(formatProgress(graph, path));
      break;
    }
    case "done": {
      const token = rest.join(" ").trim();
      if (token === "") throw new UsageError("progress done needs a step number or skill name");
      const current = await loadProgressPath(values);
      const percent = values.percent !== undefined ? parseStepPercent(values.percent) : undefined;
      const result = markStepDone(current, token, new Date().toISOString(), percent);
      const target = percent === undefined ? 100 : percent;
      if (result.unchanged) {
        if (target === 100) {
          console.log(`Step ${result.step.order} (${result.step.skill.name}) is already done.`);
        } else {
          console.log(`Step ${result.step.order} (${result.step.skill.name}) is already at ${target}%.`);
        }
        break;
      }
      await savePath(result.path, dir);
      if (target === 100) {
        console.log(
          `Marked step ${result.step.order} (${result.step.skill.name}) as done.` +
            (result.step.completedAt ? ` Completed ${result.step.completedAt}.` : ""),
        );
      } else if (target === 0) {
        console.log(`Cleared progress on step ${result.step.order} (${result.step.skill.name}).`);
      } else {
        console.log(`Marked step ${result.step.order} (${result.step.skill.name}) as ${target}% complete.`);
      }
      console.log("");
      console.log(formatProgress(graph, result.path));
      break;
    }
    case "note": {
      const [token, ...textParts] = rest;
      const text = textParts.join(" ").trim();
      if (!token || text === "") throw new UsageError("progress note needs a step number or skill name, then the note text");
      const current = await loadProgressPath(values);
      const result = addStepNote(current, token, text);
      await savePath(result.path, dir);
      console.log(`Added a note on step ${result.step.order} (${result.step.skill.name}).`);
      console.log("");
      console.log(formatProgress(graph, result.path));
      break;
    }
    case "undo": {
      const token = rest.join(" ").trim();
      if (token === "") throw new UsageError("progress undo needs a step number or skill name");
      const current = await loadProgressPath(values);
      const result = markStepUndo(current, token);
      if (result.alreadyTodo) {
        console.log(`Step ${result.step.order} (${result.step.skill.name}) is not marked done.`);
        break;
      }
      await savePath(result.path, dir);
      console.log(`Marked step ${result.step.order} (${result.step.skill.name}) as todo.`);
      console.log("");
      console.log(formatProgress(graph, result.path));
      break;
    }
    default:
      throw new UsageError(`Unknown progress subcommand: ${action}`);
  }
}

/** Agent session for this run; notices go to stderr so stdout stays script-friendly. */
function newAgent(values: { "no-agent"?: boolean }): AgentSession {
  return AgentSession.fromEnv(process.env, {
    noAgent: values["no-agent"] === true,
    notify: (message) => console.error(message),
  });
}

async function main(argv: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      from: { type: "string" },
      known: { type: "string" },
      target: { type: "string" },
      add: { type: "string" },
      remove: { type: "string" },
      "no-profile": { type: "boolean" },
      skills: { type: "string" },
      level: { type: "string" },
      years: { type: "string" },
      force: { type: "boolean" },
      "no-agent": { type: "boolean" },
      version: { type: "string" },
      percent: { type: "string" },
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
      console.log(formatGap(await runGap(graph, values, "gap", newAgent(values))));
      break;
    }
    case "profile": {
      await handleProfile(graph, positionals.slice(1), values);
      break;
    }
    case "path": {
      await handlePath(graph, positionals.slice(1), values, newAgent(values));
      break;
    }
    case "progress": {
      await handleProgress(graph, positionals.slice(1), values);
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
    err instanceof GapError ||
    err instanceof PathError ||
    (err as { code?: string }).code === "ERR_PARSE_ARGS_UNKNOWN_OPTION"
  ) {
    console.error(`Error: ${(err as Error).message}\n\nRun with --help for usage.`);
  } else {
    console.error(err);
  }
  process.exitCode = 1;
});
