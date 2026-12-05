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

# gap analysis skeleton: missing skills in learning order
npm start -- gap --known JavaScript --target "Next.js,Jest"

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

## Decisions

See `.worklog/README.md`
