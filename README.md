# Proxify Learning Paths

Learning path service for the Proxify "Go beyond your stack" hackathon.

**Stack:** TypeScript (Node.js)

## Core capabilities

- Skill profile
- Gap analysis (from skills.json)
- Learning path
- Progress check
- Agent feature

## Running locally

Requires Node.js 20+ (built and tested on Node 24).

```bash
npm ci
npm run build

# skill tree (prerequisite graph); parent -> child means "learn parent first"
npm start -- tree
npm start -- tree --from JavaScript

# gap analysis: uses the profile by default (known skills + goal).
# --known replaces profile skills; --target replaces the goal mapping.
# --add / --remove adjust the known set for this run and do not write the profile.
npm start -- gap
npm start -- gap --add Jest --remove TypeScript
npm start -- gap --known JavaScript --target "Next.js,Jest"
npm start -- gap --no-profile --target "Next.js"

# skill profile (stored at ~/.learning-paths/profile.json;
# set LEARNING_PATHS_HOME to use a different directory)
npm start -- profile init
npm start -- profile add TypeScript --level 3 --years 2
npm start -- profile add "React Native" --level 2
npm start -- profile set-goal "Ship a Next.js storefront"
npm start -- profile show
npm start -- profile remove TypeScript
npm start -- profile init --force   # overwrite an existing profile

# dev mode without building, and tests
npm run dev -- gap --target TypeScript
npm test
```

Skills can be given by name (case-insensitive) or id and are stored under
their canonical name. `skills.json` is the starter-kit skill graph;
`parent_id` is treated as the prerequisite skill. The profile lives outside
the repository and is never committed.

`gap` with no flags reads known skills from the profile and maps the profile
goal to targets. Mapping is deterministic: it looks for skill names, common
aliases (`ts`, `nextjs`, `node`, `react`, `dotnet`, and others) and
punctuation variants, using word boundaries so `C#`, `Node.js` and `Next.js`
match, while `Java` does not match inside `JavaScript`. It will not interpret
a goal that only describes a role or stack in prose. If nothing matches, pass
`--target` or put skill names in the goal with `profile set-goal`. The later
agent feature can do a richer mapping. Missing skills are listed root-first
along the `parent_id` chain. Knowing a skill counts as knowing its
prerequisites, unless `--remove` drops a skill for that run.

## Decisions

See `.worklog/README.md`
