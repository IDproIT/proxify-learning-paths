import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { promisify } from "node:util";
import { formatGap, resolveGap } from "../gap.js";
import { mapGoalToSkills } from "../goal.js";
import { SkillGraph } from "../graph.js";
import { initProfile, loadProfile, saveProfile } from "../profile.js";
import { loadSkills } from "../skills.js";
import { cliEnv } from "./helpers.js";

const graph = new SkillGraph(await loadSkills());
const get = (name: string) => {
  const skill = graph.find(name);
  assert.ok(skill, `missing ${name}`);
  return skill;
};

async function tempHome(): Promise<string> {
  return mkdtemp(join(tmpdir(), "learning-paths-gap-"));
}

test("mapGoalToSkills finds names, aliases and punctuation variants", () => {
  const skills = mapGoalToSkills(
    graph,
    "Ship a Next.js storefront with ts, node and react, plus C# on dotnet",
  );
  assert.deepEqual(
    skills.map((s) => s.name),
    ["Next.js", "TypeScript", "Node.js", "React.js", "C#", ".NET"],
  );
});

test("mapGoalToSkills uses word bounds and longest matches", () => {
  assert.deepEqual(mapGoalToSkills(graph, "Learn JavaScript thoroughly").map((s) => s.name), [
    "JavaScript",
  ]);
  assert.deepEqual(mapGoalToSkills(graph, "Learn Java and C#").map((s) => s.name), ["Java", "C#"]);
  assert.deepEqual(mapGoalToSkills(graph, "GitHub Actions and Git").map((s) => s.name), [
    "GitHub Actions",
    "Git",
  ]);
  assert.deepEqual(mapGoalToSkills(graph, "I like anode materials").map((s) => s.name), []);
  assert.deepEqual(mapGoalToSkills(graph, "Learn nextjs and nodejs").map((s) => s.name), [
    "Next.js",
    "Node.js",
  ]);
  assert.deepEqual(mapGoalToSkills(graph, "React Native on iOS").map((s) => s.name), [
    "React Native",
    "iOS",
  ]);
});

test("gap uses the profile skills and a matched goal", async () => {
  const home = await tempHome();
  const path = join(home, "profile.json");
  await initProfile(path);
  await saveProfile(
    {
      skills: [{ name: "JavaScript", level: 4 }],
      goal: "Ship a Next.js storefront",
    },
    path,
  );

  const result = resolveGap(graph, { profile: await loadProfile(path) });
  assert.equal(result.knownSource, "profile");
  assert.equal(result.targetSource, "goal");
  assert.deepEqual(result.known.map((s) => s.name), ["JavaScript"]);
  assert.deepEqual(result.targets.map((s) => s.name), ["Next.js"]);
  assert.deepEqual(result.missing.map((s) => s.name), ["Node.js", "Next.js"]);
  assert.deepEqual(result.steps[0]?.serves.map((s) => s.name), ["Next.js"]);
  assert.match(formatGap(result), /from profile/);
  assert.match(formatGap(result), /from goal: "Ship a Next\.js storefront"/);
});

test("a goal that matches nothing explains how to pass --target", () => {
  assert.throws(
    () => resolveGap(graph, { profile: { skills: [], goal: "Become a staff engineer in six months" } }),
    /No skills in the skill graph match the goal/,
  );
});

test("--known and --target replace the profile instead of merging", async () => {
  const result = resolveGap(graph, {
    profile: {
      skills: [{ name: "JavaScript" }, { name: "TypeScript" }],
      goal: "Ship a Next.js storefront",
    },
    known: ["Python"],
    target: ["Django", "Jest"],
  });
  assert.equal(result.knownSource, "override");
  assert.equal(result.targetSource, "override");
  assert.deepEqual(result.known.map((s) => s.name), ["Python"]);
  assert.deepEqual(result.targets.map((s) => s.name), ["Django", "Jest"]);
  // Python does not cover JS/Jest or Django's Python parent... Django's parent is Python, so Django is the gap for that target; Jest needs JS.
  assert.deepEqual(result.missing.map((s) => s.name), ["Django", "JavaScript", "Jest"]);
  assert.ok(!result.targets.some((s) => s.name === "Next.js"));
});

test("--add and --remove adjust this run and do not write the profile", async () => {
  const home = await tempHome();
  const path = join(home, "profile.json");
  const original = {
    skills: [{ name: "JavaScript", level: 4 }, { name: "TypeScript", level: 3 }],
    goal: "Learn Next.js and Jest",
  };
  await saveProfile(original, path);
  const before = await readFile(path, "utf8");

  const result = resolveGap(graph, {
    profile: await loadProfile(path),
    add: ["Node.js"],
    remove: ["TypeScript"],
  });
  assert.deepEqual(result.known.map((s) => s.name), ["JavaScript", "Node.js"]);
  assert.deepEqual(result.added.map((s) => s.name), ["Node.js"]);
  assert.deepEqual(result.removed.map((s) => s.name), ["TypeScript"]);
  // Node.js is known via --add, so Next.js is the remaining gap; Jest still needs to be learned.
  assert.deepEqual(result.missing.map((s) => s.name), ["Next.js", "Jest"]);
  assert.equal(await readFile(path, "utf8"), before);

  const output = formatGap(result);
  assert.match(output, /--add Node\.js/);
  assert.match(output, /--remove TypeScript/);
});

test("--remove can surface a prerequisite even when a child skill is known", () => {
  const result = resolveGap(graph, {
    known: ["TypeScript"],
    target: ["TypeScript"],
    remove: ["JavaScript"],
  });
  // TypeScript is known, but JavaScript was dropped from the known set.
  assert.deepEqual(result.missing.map((s) => s.name), ["JavaScript"]);
});

test("missing skills are listed root-first for several targets", () => {
  const result = resolveGap(graph, {
    known: [],
    target: ["Next.js", "Jest"],
  });
  assert.deepEqual(result.missing.map((s) => s.name), ["JavaScript", "Node.js", "Next.js", "Jest"]);
  assert.deepEqual(result.steps[0]?.serves.map((s) => s.name), ["Next.js", "Jest"]);
  assert.deepEqual(result.steps[1]?.serves.map((s) => s.name), ["Next.js"]);
});

test("unknown override skills and an empty --target fail clearly", () => {
  assert.throws(() => resolveGap(graph, { target: ["Fortran"] }), /Unknown target skill: "Fortran"/);
  assert.throws(() => resolveGap(graph, { target: [], known: ["JavaScript"] }), /gap needs a target/);
  assert.throws(
    () => resolveGap(graph, { profile: { skills: [{ name: "Fortran" }], goal: "Next.js" } }),
    /Unknown profile skill: "Fortran"/,
  );
});

const execFileAsync = promisify(execFile);
const cli = fileURLToPath(new URL("../index.js", import.meta.url));

test("CLI gap reads LEARNING_PATHS_HOME and does not write the profile", async () => {
  const home = await tempHome();
  const path = join(home, "profile.json");
  await saveProfile(
    { skills: [{ name: "JavaScript" }], goal: "Ship a Next.js storefront" },
    path,
  );
  const before = await readFile(path, "utf8");
  const { stdout } = await execFileAsync(process.execPath, [cli, "gap", "--add", "Jest"], {
    env: cliEnv(home),
  });
  assert.match(stdout, /Known:\s+JavaScript, Jest  \(from profile; --add Jest\)/);
  assert.match(stdout, /Targets:\s+Next\.js  \(from goal: "Ship a Next\.js storefront"\)/);
  assert.match(stdout, /1\. Node\.js  \(for Next\.js\)/);
  assert.match(stdout, /2\. Next\.js  \(for Next\.js\)/);
  assert.equal(await readFile(path, "utf8"), before);
});
