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

# dev mode without building, and tests
npm run dev -- gap --target TypeScript
npm test
```

Skills can be given by name (case-insensitive) or id. `skills.json` is the
starter-kit skill graph; `parent_id` is treated as the prerequisite skill.

## Decisions

See `.worklog/README.md`
