import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { resolveGap } from "../gap.js";
import { SkillGraph } from "../graph.js";
import {
  buildPath,
  loadPath,
  pathFile,
  saveNewPath,
  savePath,
} from "../path.js";
import {
  computeProgress,
  findStep,
  addStepNote,
  formatProgress,
  markStepDone,
  markStepUndo,
  remainingHoursFor,
  stepPercent,
} from "../progress.js";
import { saveProfile } from "../profile.js";
import { loadSkills } from "../skills.js";
import { cliEnv } from "./helpers.js";

const execFileAsync = promisify(execFile);
const cli = fileURLToPath(new URL("../index.js", import.meta.url));
const graph = new SkillGraph(await loadSkills());

async function tempHome(): Promise<string> {
  return mkdtemp(join(tmpdir(), "learning-paths-progress-"));
}

async function makePath(dir: string, known: string[], target: string[], createdAt = "2026-12-05T21:00:00.000Z") {
  const draft = buildPath(graph, resolveGap(graph, { known, target }));
  return saveNewPath(draft, dir, createdAt);
}

test("marking done works by step number and by skill name", async () => {
  const dir = join(await tempHome(), "paths");
  const path = await makePath(dir, ["JavaScript"], ["Next.js", "Jest"]);
  const byNumber = markStepDone(path, "1", "2026-12-05T21:30:00.000Z");
  assert.equal(byNumber.alreadyDone, false);
  assert.equal(byNumber.step.order, 1);
  assert.equal(byNumber.step.skill.name, "Node.js");
  assert.equal(byNumber.step.status, "done");
  assert.equal(byNumber.step.completedAt, "2026-12-05T21:30:00.000Z");

  const byName = markStepDone(byNumber.path, "next.js", "2026-12-05T21:45:00.000Z");
  assert.equal(byName.step.skill.name, "Next.js");
  assert.equal(byName.step.status, "done");

  const again = markStepDone(byName.path, "1");
  assert.equal(again.alreadyDone, true);
  assert.equal(again.path, byName.path);
});

test("findStep rejects unknown numbers and names", async () => {
  const path = await makePath(join(await tempHome(), "paths"), ["JavaScript"], ["Next.js"]);
  assert.throws(() => findStep(path, "9"), /No step 9/);
  assert.throws(() => findStep(path, "Fortran"), /No step for skill "Fortran"/);
  assert.throws(() => findStep(path, "  "), /required/);
});

test("status reports next, remaining effort and percent complete", async () => {
  const dir = join(await tempHome(), "paths");
  let path = await makePath(dir, ["JavaScript"], ["Next.js", "Jest"]);
  const empty = computeProgress(graph, path);
  assert.equal(empty.done.length, 0);
  assert.equal(empty.next?.skill.name, "Node.js");
  assert.equal(empty.percentSteps, 0);
  assert.equal(empty.remainingHours, path.totalHours);

  path = markStepDone(path, "1", "2026-12-05T21:30:00.000Z").path;
  const mid = computeProgress(graph, path);
  assert.deepEqual(mid.done.map((s) => s.skill.name), ["Node.js"]);
  assert.equal(mid.next?.skill.name, "Next.js");
  assert.deepEqual(mid.remaining.map((s) => s.skill.name), ["Next.js", "Jest"]);
  assert.equal(mid.remainingHours, path.totalHours - mid.doneHours);
  assert.equal(mid.percentSteps, Math.round((1 / 3) * 100));
  assert.equal(mid.percentHours, Math.round((mid.doneHours / path.totalHours) * 100));
  assert.match(formatProgress(graph, path), /Next: 2\. Next\.js/);
  assert.match(formatProgress(graph, path), /Complete: 1 of 3 steps \(33%\)/);

  path = markStepDone(path, "2").path;
  path = markStepDone(path, "3").path;
  const done = computeProgress(graph, path);
  assert.equal(done.next, undefined);
  assert.equal(done.percentSteps, 100);
  assert.equal(done.remainingHours, 0);
});

test("undo restores a step to todo and is a no-op when already todo", async () => {
  const dir = join(await tempHome(), "paths");
  const path = await makePath(dir, ["JavaScript"], ["Next.js"]);
  const done = markStepDone(path, "Node.js", "2026-12-05T21:30:00.000Z");
  const undone = markStepUndo(done.path, "node.js");
  assert.equal(undone.alreadyTodo, false);
  assert.equal(undone.step.status, "todo");
  assert.equal(undone.step.completedAt, undefined);
  const again = markStepUndo(undone.path, "1");
  assert.equal(again.alreadyTodo, true);
});

test("regenerating after a goal change carries over done skills and reports drops", async () => {
  const dir = join(await tempHome(), "paths");
  let v1 = await makePath(dir, ["JavaScript"], ["Next.js", "Jest"], "2026-12-05T21:00:00.000Z");
  const marked = markStepDone(v1, "1", "2026-12-05T21:15:00.000Z");
  const withJest = markStepDone(marked.path, "Jest", "2026-12-05T21:20:00.000Z");
  await savePath(withJest.path, dir);
  v1 = await loadPath(1, dir);
  assert.equal(v1.steps.find((s) => s.skill.name === "Node.js")?.status, "done");
  assert.equal(v1.steps.find((s) => s.skill.name === "Jest")?.status, "done");

  const draft = buildPath(graph, resolveGap(graph, { known: ["JavaScript"], target: ["Next.js"] }));
  const v2 = await saveNewPath(draft, dir, "2026-12-05T21:40:00.000Z");
  assert.equal(v2.version, 2);
  assert.deepEqual(
    v2.steps.map((s) => s.skill.name),
    ["Node.js", "Next.js"],
  );
  const node = v2.steps.find((s) => s.skill.name === "Node.js");
  assert.equal(node?.status, "done");
  assert.equal(node?.completedAt, "2026-12-05T21:15:00.000Z");
  assert.equal(v2.steps.find((s) => s.skill.name === "Next.js")?.status, "todo");
  assert.deepEqual(v2.carriedOver?.skills.map((s) => s.name), ["Node.js"]);
  assert.equal(v2.carriedOver?.fromVersion, 1);
  assert.deepEqual(v2.dropped?.skills.map((s) => s.name), ["Jest"]);

  // The older version is unchanged.
  const kept = await loadPath(1, dir);
  assert.equal(kept.steps.find((s) => s.skill.name === "Jest")?.status, "done");
  assert.equal(kept.steps.find((s) => s.skill.name === "Jest")?.completedAt, "2026-12-05T21:20:00.000Z");
  assert.equal(JSON.parse(await readFile(pathFile(1, dir), "utf8")).version, 1);
});

test("CLI progress done, status and carry-over after a goal change", async () => {
  const home = await tempHome();
  await saveProfile(
    { skills: [{ name: "JavaScript", level: 4 }], goal: "Ship a Next.js storefront with Jest" },
    join(home, "profile.json"),
  );
  const env = cliEnv(home);
  await execFileAsync(process.execPath, [cli, "path", "generate"], { env });
  const done = await execFileAsync(process.execPath, [cli, "progress", "done", "1"], { env });
  assert.match(done.stdout, /Marked step 1 \(Node\.js\) as done/);
  assert.match(done.stdout, /Next: 2\. Next\.js/);

  const named = await execFileAsync(process.execPath, [cli, "progress", "done", "jest"], { env });
  assert.match(named.stdout, /Marked step 3 \(Jest\) as done/);

  const status = await execFileAsync(process.execPath, [cli, "progress", "status"], { env });
  assert.match(status.stdout, /Done:/);
  assert.match(status.stdout, /1\. Node\.js/);
  assert.match(status.stdout, /3\. Jest/);
  assert.match(status.stdout, /Next: 2\. Next\.js/);

  await execFileAsync(process.execPath, [cli, "profile", "set-goal", "Ship a Next.js storefront"], { env });
  const generated = await execFileAsync(process.execPath, [cli, "path", "generate"], { env });
  assert.match(generated.stdout, /Generated learning path v2/);
  assert.match(generated.stdout, /Carried over from v1: Node\.js \(done\)/);
  assert.match(generated.stdout, /Dropped \(progress in v1, no longer in this path\): Jest/);
  assert.match(generated.stdout, /Node\.js  \[done]/);
  assert.match(generated.stdout, /Next\.js  \[todo]/);

  const v1 = JSON.parse(await readFile(join(home, "paths", "path-v1.json"), "utf8"));
  assert.equal(v1.steps.find((s: { skill: { name: string } }) => s.skill.name === "Jest").status, "done");
});

test("progress errors when no path exists or the step is unknown", async () => {
  const home = await tempHome();
  const env = cliEnv(home);
  await assert.rejects(
    () => execFileAsync(process.execPath, [cli, "progress", "status"], { env }),
    /No learning paths found/,
  );
  await saveProfile(
    { skills: [{ name: "JavaScript" }], goal: "Next.js" },
    join(home, "profile.json"),
  );
  await execFileAsync(process.execPath, [cli, "path", "generate"], { env });
  await assert.rejects(
    () => execFileAsync(process.execPath, [cli, "progress", "done", "9"], { env }),
    /No step 9/,
  );
});

test("partial percent, notes, weighted remaining effort, and carry-over", async () => {
  const dir = join(await tempHome(), "paths");
  let path = await makePath(dir, ["JavaScript"], ["Next.js", "Jest"]);
  const node = path.steps[0];
  assert.ok(node);
  const halfway = markStepDone(path, "1", "2026-12-05T21:30:00.000Z", 50);
  assert.equal(halfway.alreadyDone, false);
  assert.equal(halfway.step.status, "todo");
  assert.equal(halfway.step.percent, 50);
  assert.equal(halfway.step.completedAt, undefined);
  assert.equal(stepPercent(halfway.step), 50);
  assert.equal(remainingHoursFor(halfway.step), node.hours / 2);
  path = halfway.path;

  const noted = addStepNote(path, "1", "  finished the intro  ", "2026-12-05T21:35:00.000Z");
  assert.deepEqual(noted.step.notes, [{ text: "finished the intro", at: "2026-12-05T21:35:00.000Z" }]);
  path = noted.path;
  await savePath(path, dir);

  const mid = computeProgress(graph, path);
  assert.equal(mid.done.length, 0);
  assert.equal(mid.next?.skill.name, "Node.js");
  assert.equal(mid.remainingHours, path.totalHours - node.hours / 2);
  assert.equal(mid.percentHours, Math.round(((node.hours / 2) / path.totalHours) * 100));
  assert.equal(mid.percentSteps, 0);
  const shown = formatProgress(graph, path);
  assert.match(shown, /\[50%]/);
  assert.match(shown, /Note \(2026-12-05T21:35:00\.000Z\): finished the intro/);
  assert.match(shown, /remaining of/);

  const again = markStepDone(path, "1", "2026-12-05T21:40:00.000Z", 50);
  assert.equal(again.unchanged, true);

  const finished = markStepDone(path, "1", "2026-12-05T21:45:00.000Z");
  assert.equal(finished.step.status, "done");
  assert.equal(finished.step.percent, undefined);
  assert.equal(finished.step.completedAt, "2026-12-05T21:45:00.000Z");
  assert.equal(finished.step.notes?.[0]?.text, "finished the intro");
  path = finished.path;
  const undone = markStepUndo(path, "1");
  assert.equal(undone.step.status, "todo");
  assert.equal(undone.step.percent, undefined);
  assert.equal(undone.step.completedAt, undefined);
  assert.equal(undone.step.notes?.[0]?.text, "finished the intro");

  assert.throws(() => markStepDone(path, "1", "2026-12-05T21:45:00.000Z", 150), /0 to 100/);
  assert.throws(() => addStepNote(path, "1", "   "), /note cannot be empty/);
});

test("regenerate carries percent and notes for matching skills", async () => {
  const dir = join(await tempHome(), "paths");
  let v1 = await makePath(dir, ["JavaScript"], ["Next.js", "Jest"], "2026-12-05T21:00:00.000Z");
  v1 = markStepDone(v1, "1", "2026-12-05T21:10:00.000Z", 50).path;
  v1 = addStepNote(v1, "1", "half of Node.js", "2026-12-05T21:11:00.000Z").path;
  v1 = addStepNote(v1, "Jest", "skipped for now", "2026-12-05T21:12:00.000Z").path;
  await savePath(v1, dir);

  const draft = buildPath(graph, resolveGap(graph, { known: ["JavaScript"], target: ["Next.js"] }));
  const v2 = await saveNewPath(draft, dir, "2026-12-05T21:40:00.000Z");
  const node = v2.steps.find((s) => s.skill.name === "Node.js");
  assert.equal(node?.status, "todo");
  assert.equal(node?.percent, 50);
  assert.deepEqual(node?.notes, [{ text: "half of Node.js", at: "2026-12-05T21:11:00.000Z" }]);
  assert.equal(v2.steps.find((s) => s.skill.name === "Next.js")?.percent, undefined);
  assert.deepEqual(v2.carriedOver?.skills.map((s) => s.name), ["Node.js"]);
  assert.deepEqual(v2.dropped?.skills.map((s) => s.name), ["Jest"]);

  const kept = await loadPath(1, dir);
  assert.equal(kept.steps.find((s) => s.skill.name === "Node.js")?.percent, 50);
  assert.equal(kept.steps.find((s) => s.skill.name === "Jest")?.notes?.[0]?.text, "skipped for now");
});

test("CLI progress done --percent and progress note", async () => {
  const home = await tempHome();
  await saveProfile(
    { skills: [{ name: "JavaScript", level: 4 }], goal: "Ship a Next.js storefront with Jest" },
    join(home, "profile.json"),
  );
  const env = cliEnv(home);
  await execFileAsync(process.execPath, [cli, "path", "generate"], { env });
  const partial = await execFileAsync(process.execPath, [cli, "progress", "done", "1", "--percent", "50"], { env });
  assert.match(partial.stdout, /Marked step 1 \(Node\.js\) as 50% complete/);
  assert.match(partial.stdout, /\[50%]/);
  assert.equal(partial.stderr, "");

  const noted = await execFileAsync(process.execPath, [cli, "progress", "note", "1", "finished the intro"], { env });
  assert.match(noted.stdout, /Added a note on step 1 \(Node\.js\)/);
  assert.match(noted.stdout, /Note \([^)]+\): finished the intro/);

  await execFileAsync(process.execPath, [cli, "profile", "set-goal", "Ship a Next.js storefront"], { env });
  const generated = await execFileAsync(process.execPath, [cli, "path", "generate"], { env });
  assert.match(generated.stdout, /Carried over from v1: Node\.js \(50%\)/);
  assert.match(generated.stdout, /Node\.js  \[50%]/);
  assert.match(generated.stdout, /Note \([^)]+\): finished the intro/);

  const saved = JSON.parse(await readFile(join(home, "paths", "path-v2.json"), "utf8"));
  const node = saved.steps.find((s: { skill: { name: string } }) => s.skill.name === "Node.js");
  assert.equal(node.status, "todo");
  assert.equal(node.percent, 50);
  assert.equal(node.notes[0].text, "finished the intro");
});
