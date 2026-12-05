import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { SkillGraph } from "../graph.js";
import {
  addOrUpdateSkill,
  canonicalSkillName,
  defaultProfilePath,
  formatProfile,
  initProfile,
  loadProfile,
  parseLevel,
  parseProfile,
  parseYears,
  PROFILE_HOME_ENV,
  ProfileError,
  removeSkill,
  saveProfile,
  setGoal,
} from "../profile.js";
import { loadSkills } from "../skills.js";

const graph = new SkillGraph(await loadSkills());

async function tempPath(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "learning-paths-"));
  return join(dir, "profile.json");
}

test("parseProfile accepts a valid shape and trims strings", () => {
  const profile = parseProfile({
    skills: [{ name: "  TypeScript  ", level: 3, years: 2.5 }],
    goal: "  Ship a storefront  ",
  });
  assert.deepEqual(profile, {
    skills: [{ name: "TypeScript", level: 3, years: 2.5 }],
    goal: "Ship a storefront",
  });
});

test("parseProfile rejects a bad file shape", () => {
  assert.throws(() => parseProfile([]), ProfileError);
  assert.throws(() => parseProfile({}), /skills/);
  assert.throws(() => parseProfile({ skills: [{ name: "" }] }), /non-empty name/);
  assert.throws(() => parseProfile({ skills: [{ name: "TypeScript", level: 0 }] }), /invalid level/);
  assert.throws(() => parseProfile({ skills: [{ name: "TypeScript", level: 3.5 }] }), /invalid level/);
  assert.throws(() => parseProfile({ skills: [{ name: "TypeScript", years: -1 }] }), /invalid years/);
  assert.throws(() => parseProfile({ skills: [{ name: "A" }, { name: "a" }] }), /Duplicate/);
  assert.throws(() => parseProfile({ skills: [], goal: "   " }), /goal/);
  assert.throws(() => parseProfile({ skills: [], goal: 1 }), /goal/);
});

test("parseLevel and parseYears validate CLI input", () => {
  assert.equal(parseLevel("1"), 1);
  assert.equal(parseLevel("5"), 5);
  assert.throws(() => parseLevel("0"), ProfileError);
  assert.throws(() => parseLevel("6"), ProfileError);
  assert.throws(() => parseLevel("3.5"), ProfileError);
  assert.throws(() => parseLevel("abc"), ProfileError);
  assert.equal(parseYears("0"), 0);
  assert.equal(parseYears("2.5"), 2.5);
  assert.throws(() => parseYears("-1"), ProfileError);
  assert.throws(() => parseYears(""), ProfileError);
  assert.throws(() => parseYears("nope"), ProfileError);
});

test("add updates an existing skill and keeps unspecified fields", () => {
  const first = addOrUpdateSkill({ skills: [] }, { name: "TypeScript", level: 2 });
  assert.equal(first.updated, false);
  const second = addOrUpdateSkill(first.profile, { name: "TypeScript", years: 3 });
  assert.equal(second.updated, true);
  assert.deepEqual(second.profile.skills, [{ name: "TypeScript", level: 2, years: 3 }]);
  const third = addOrUpdateSkill(second.profile, { name: "typescript", level: 4 });
  assert.deepEqual(third.profile.skills, [{ name: "typescript", level: 4, years: 3 }]);
});

test("remove is case-insensitive and errors when the skill is missing", () => {
  const profile = { skills: [{ name: "TypeScript", level: 3 }] };
  assert.deepEqual(removeSkill(profile, "typescript"), { skills: [] });
  assert.throws(() => removeSkill({ skills: [] }, "TypeScript"), /not in the profile/);
});

test("setGoal trims text and rejects an empty goal", () => {
  assert.equal(setGoal({ skills: [] }, "  Lead the rewrite  ").goal, "Lead the rewrite");
  assert.throws(() => setGoal({ skills: [] }, "   "), /empty/);
});

test("canonicalSkillName uses the graph and is case-insensitive", () => {
  assert.equal(canonicalSkillName(graph, "next.js"), "Next.js");
  assert.equal(canonicalSkillName(graph, "react native"), "React Native");
  assert.throws(() => canonicalSkillName(graph, "Fortran"), /Unknown skill/);
});

test("init, save and load use a temp directory", async () => {
  const path = await tempPath();
  await initProfile(path);
  const raw = await readFile(path, "utf8");
  assert.equal(JSON.parse(raw).skills.length, 0);
  await assert.rejects(() => initProfile(path), /already exists/);
  await initProfile(path, true);
  assert.deepEqual(await loadProfile(path), { skills: [] });

  const written = { skills: [{ name: "TypeScript", level: 3, years: 2 }], goal: "Learn Next.js" };
  await saveProfile(written, path);
  assert.deepEqual(await loadProfile(path), written);
});

test("loadProfile reports a missing or invalid file clearly", async () => {
  const path = await tempPath();
  await assert.rejects(() => loadProfile(path), /No profile found/);
  await writeFile(path, "{not json", "utf8");
  await assert.rejects(() => loadProfile(path), /not valid JSON/);
  await writeFile(path, JSON.stringify({ skills: [{ name: "X", level: 9 }] }), "utf8");
  await assert.rejects(() => loadProfile(path), /invalid level/);
});

test("formatProfile lists goal and skills", () => {
  const text = formatProfile(
    { skills: [{ name: "TypeScript", level: 3, years: 1 }, { name: "Git" }], goal: "Learn Next.js" },
    "/tmp/profile.json",
  );
  assert.match(text, /Profile: \/tmp\/profile.json/);
  assert.match(text, /Goal: Learn Next\.js/);
  assert.match(text, /TypeScript {2}level 3, 1 year/);
  assert.match(text, /  Git$/m);
});

test("defaultProfilePath honours LEARNING_PATHS_HOME", () => {
  const previous = process.env[PROFILE_HOME_ENV];
  process.env[PROFILE_HOME_ENV] = "/tmp/lp-home-test";
  try {
    assert.equal(defaultProfilePath(), join("/tmp/lp-home-test", "profile.json"));
  } finally {
    if (previous === undefined) delete process.env[PROFILE_HOME_ENV];
    else process.env[PROFILE_HOME_ENV] = previous;
  }
});
