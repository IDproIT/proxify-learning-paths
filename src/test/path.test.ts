import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  BASE_HOURS,
  describeStep,
  estimateEffort,
  skillEffortWeight,
  HOURS_PER_DAY,
  MIN_HOURS,
  officialDocs,
} from "../effort.js";
import { resolveGap } from "../gap.js";
import { SkillGraph } from "../graph.js";
import {
  buildPath,
  formatPath,
  latestVersion,
  listVersions,
  loadLatestPath,
  loadPath,
  PathError,
  pathFile,
  saveNewPath,
} from "../path.js";
import { saveProfile } from "../profile.js";
import { loadSkills } from "../skills.js";
import { cliEnv } from "./helpers.js";

const execFileAsync = promisify(execFile);
const cli = fileURLToPath(new URL("../index.js", import.meta.url));
const graph = new SkillGraph(await loadSkills());
const get = (name: string) => {
  const skill = graph.find(name);
  assert.ok(skill, `missing ${name}`);
  return skill;
};

async function tempHome(): Promise<string> {
  return mkdtemp(join(tmpdir(), "learning-paths-path-"));
}

test("effort uses graph depth for the base hours", () => {
  assert.equal(graph.depth(get("JavaScript")), 0);
  assert.equal(graph.depth(get("TypeScript")), 1);
  assert.equal(graph.depth(get("Next.js")), 2);
  assert.equal(estimateEffort(graph, get("JavaScript")).hours, BASE_HOURS.root);
  assert.equal(estimateEffort(graph, get("TypeScript")).hours, BASE_HOURS.mid);
  assert.equal(estimateEffort(graph, get("Next.js")).hours, BASE_HOURS.leaf);
  assert.equal(estimateEffort(graph, get("JavaScript")).days, BASE_HOURS.root / HOURS_PER_DAY);
  assert.equal(estimateEffort(graph, get("Next.js")).days, 2);
});

test("effort shrinks with a related profile level and never goes below the floor", () => {
  const profile = { skills: [{ name: "JavaScript", level: 4 }] };
  const ts = estimateEffort(graph, get("TypeScript"), profile);
  assert.equal(ts.baseHours, BASE_HOURS.mid);
  assert.equal(ts.hours, 6); // 10 * 0.55 = 5.5, rounded
  assert.equal(ts.related?.via, "JavaScript");
  assert.equal(ts.related?.level, 4);

  const next = estimateEffort(graph, get("Next.js"), profile);
  assert.equal(next.hours, 4); // 8 * 0.55 = 4.4, rounded
  assert.equal(next.related?.via, "JavaScript");

  const expert = estimateEffort(
    graph,
    get("Next.js"),
    { skills: [{ name: "JavaScript", level: 5 }] },
  );
  assert.equal(expert.hours, MIN_HOURS); // 8 * 0.40 = 3.2, floored at 4
});

test("effort applies a documented per-skill override, then the level rule", () => {
  assert.equal(skillEffortWeight("JavaScript"), 1);
  assert.equal(skillEffortWeight("Machine Learning"), 2);
  const ml = estimateEffort(graph, get("Machine Learning"));
  assert.equal(ml.baseHours, BASE_HOURS.root);
  assert.equal(ml.weight, 2);
  assert.equal(ml.hours, 32); // 16 * 2
  const k8s = estimateEffort(graph, get("Kubernetes"));
  assert.equal(k8s.baseHours, BASE_HOURS.mid);
  assert.equal(k8s.weight, 1.75);
  assert.equal(k8s.hours, 18); // 10 * 1.75, rounded
  assert.match(describeStep(graph, get("Kubernetes"), [], undefined, k8s.weight), /heavier skill \(×1\.75\)/);

  const aws = estimateEffort(graph, get("AWS"), { skills: [{ name: "AWS", level: 4 }] });
  assert.equal(aws.baseHours, BASE_HOURS.root);
  assert.equal(aws.hours, 13); // round(16 * 1.5) = 24, then 24 * 0.55 = 13.2 → 13
  assert.equal(aws.related?.via, "AWS");
});

test("resource slots use official docs only when the URL is known", () => {
  assert.equal(officialDocs("Next.js"), "https://nextjs.org/docs");
  assert.equal(officialDocs("DevOps"), undefined);
  assert.equal(officialDocs("Project Management"), undefined);
  assert.equal(officialDocs("Jenkins"), "https://www.jenkins.io/doc/");
  assert.equal(officialDocs("Jira"), "https://support.atlassian.com/jira-software-cloud/");
  assert.equal(officialDocs("C++"), "https://isocpp.org/");
  assert.equal(officialDocs("Claude Code"), "https://code.claude.com/docs/en/overview");
  assert.equal(officialDocs("JWT"), "https://www.rfc-editor.org/rfc/rfc7519");
});

test("path generate from a profile writes v1 then v2 and keeps v1", async () => {
  const home = await tempHome();
  const pathsDir = join(home, "paths");
  await saveProfile(
    { skills: [{ name: "JavaScript", level: 4 }], goal: "Ship a Next.js storefront with Jest" },
    join(home, "profile.json"),
  );
  const gap = resolveGap(graph, {
    profile: { skills: [{ name: "JavaScript", level: 4 }], goal: "Ship a Next.js storefront with Jest" },
  });
  const draft = buildPath(graph, gap, { skills: [{ name: "JavaScript", level: 4 }] });
  const v1 = await saveNewPath(draft, pathsDir, "2026-12-05T21:00:00.000Z");
  assert.equal(v1.version, 1);
  assert.equal(v1.unchangedFrom, undefined);
  assert.deepEqual(
    v1.steps.map((s) => s.skill.name),
    ["Node.js", "Next.js", "Jest"],
  );
  assert.equal(v1.steps[0]?.status, "todo");
  assert.equal(v1.steps[0]?.skill.id, get("Node.js").id);
  assert.equal(v1.steps[0]?.resource, "https://nodejs.org/docs/latest/api/");
  assert.deepEqual(v1.steps[0]?.serves.map((s) => s.name), ["Next.js"]);
  assert.match(v1.steps[1]?.description ?? "", /building on Node\.js/);
  assert.equal(v1.knownSource, "profile");
  assert.equal(v1.targetSource, "goal");

  const again = await saveNewPath(draft, pathsDir, "2026-12-05T21:10:00.000Z");
  assert.equal(again.version, 2);
  assert.equal(again.unchangedFrom, 1);
  assert.deepEqual(await listVersions(pathsDir), [1, 2]);
  assert.equal(await latestVersion(pathsDir), 2);

  const kept = await loadPath(1, pathsDir);
  assert.equal(kept.createdAt, "2026-12-05T21:00:00.000Z");
  assert.equal(kept.unchangedFrom, undefined);
  assert.equal(JSON.parse(await readFile(pathFile(1, pathsDir), "utf8")).version, 1);

  const latest = await loadLatestPath(pathsDir);
  assert.equal(latest.version, 2);
  assert.equal(latest.unchangedFrom, 1);
  assert.match(formatPath(latest, pathFile(2, pathsDir)), /No changes from v1/);
});

test("a later generate with a different gap writes a new distinct version", async () => {
  const pathsDir = join(await tempHome(), "paths");
  const first = buildPath(graph, resolveGap(graph, { known: ["JavaScript"], target: ["Next.js"] }));
  const v1 = await saveNewPath(first, pathsDir, "2026-12-05T21:00:00.000Z");
  const second = buildPath(graph, resolveGap(graph, { known: ["JavaScript", "Node.js"], target: ["Next.js"] }));
  const v2 = await saveNewPath(second, pathsDir, "2026-12-05T21:20:00.000Z");
  assert.equal(v1.version, 1);
  assert.equal(v2.version, 2);
  assert.equal(v2.unchangedFrom, undefined);
  assert.deepEqual(
    (await loadPath(1, pathsDir)).steps.map((s) => s.skill.name),
    ["Node.js", "Next.js"],
  );
  assert.deepEqual(
    v2.steps.map((s) => s.skill.name),
    ["Next.js"],
  );
});

test("show and list fail clearly when no paths exist", async () => {
  const pathsDir = join(await tempHome(), "paths");
  await assert.rejects(() => loadLatestPath(pathsDir), PathError);
  await assert.rejects(() => loadPath(1, pathsDir), /No learning path v1/);
  assert.deepEqual(await listVersions(pathsDir), []);
});

test("CLI path generate uses LEARNING_PATHS_HOME and path show reads the latest", async () => {
  const home = await tempHome();
  await saveProfile(
    { skills: [{ name: "JavaScript", level: 4 }], goal: "Ship a Next.js storefront" },
    join(home, "profile.json"),
  );
  const env = cliEnv(home);
  const first = await execFileAsync(process.execPath, [cli, "path", "generate"], { env });
  assert.match(first.stdout, /Generated learning path v1/);
  assert.match(first.stdout, /1\. Node\.js  \[todo]/);
  assert.match(first.stdout, /2\. Next\.js  \[todo]/);
  assert.match(first.stdout, /Resource: https:\/\/nextjs\.org\/docs/);
  assert.doesNotMatch(first.stdout, /No changes from/);

  const second = await execFileAsync(process.execPath, [cli, "path", "generate"], { env });
  assert.match(second.stdout, /Generated learning path v2 \(no changes from v1\)/);
  assert.equal(JSON.parse(await readFile(join(home, "paths", "path-v1.json"), "utf8")).version, 1);

  const shown = await execFileAsync(process.execPath, [cli, "path", "show"], { env });
  assert.match(shown.stdout, /Learning path v2/);
  const v1 = await execFileAsync(process.execPath, [cli, "path", "show", "--version", "1"], { env });
  assert.match(v1.stdout, /Learning path v1/);
  assert.doesNotMatch(v1.stdout, /No changes from/);

  const listed = await execFileAsync(process.execPath, [cli, "path", "list"], { env });
  assert.match(listed.stdout, /v1 /);
  assert.match(listed.stdout, /v2 /);
  assert.match(listed.stdout, /no changes from v1/);
});
