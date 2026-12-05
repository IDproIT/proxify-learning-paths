import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzeGap } from "../gap.js";
import { SkillGraph } from "../graph.js";
import { loadSkills, parseSkills, SkillDataError } from "../skills.js";

const graph = new SkillGraph(await loadSkills());
const get = (name: string) => {
  const skill = graph.find(name);
  assert.ok(skill, `missing ${name}`);
  return skill;
};

test("loads the full starter skill graph", () => {
  assert.equal(graph.size, 100);
});

test("gap lists prerequisites first, in learning order", () => {
  const { missing } = analyzeGap(graph, [], [get("Next.js")]);
  assert.deepEqual(missing.map((s) => s.name), ["JavaScript", "Node.js", "Next.js"]);
});

test("known skills and their prerequisites are excluded", () => {
  const { missing } = analyzeGap(graph, [get("Node.js")], [get("Next.js"), get("TypeScript")]);
  assert.deepEqual(missing.map((s) => s.name), ["Next.js", "TypeScript"]);
});

test("no gap when the target is already known", () => {
  assert.equal(analyzeGap(graph, [get("TypeScript")], [get("JavaScript")]).missing.length, 0);
});

test("validation rejects bad data", () => {
  assert.throws(() => parseSkills({}), SkillDataError);
  assert.throws(() => parseSkills([{ id: "x", name: "A", parent_id: null }]), SkillDataError);
  const a = { id: 1, name: "A", parent_id: 2 };
  const b = { id: 2, name: "B", parent_id: 1 };
  assert.throws(() => new SkillGraph([a, b]), /Cycle/);
  assert.throws(() => new SkillGraph([{ id: 1, name: "A", parent_id: 9 }]), /unknown parent/);
  assert.throws(() => new SkillGraph([a, { ...b, name: "a", parent_id: null }]), /Duplicate/);
});
