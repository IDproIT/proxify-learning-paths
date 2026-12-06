# AGENTS.md

Notes for a coding agent working on this repository.

## How IDPROIT was used

IDPROIT is Iurie's personal assistant, used here as the coding agent. Iurie gave capability-level instructions (what each core should do, constraints, and review points). The agent chose designs, implemented them, wrote tests and docs, and committed locally with Decision trailers. Iurie reviewed the work and pushed, using short-lived tokens. Do not push, and do not use GitHub credentials, unless Iurie has just provided a token for that push.

## Repo layout

- `skills.json` — starter skill graph (copied from the challenge kit; treat `parent_id` as the prerequisite).
- `src/` — TypeScript ESM library plus a thin CLI in `src/index.ts`.
- `src/test/` — `node:test` tests, network-free (the LLM is exercised only against the in-process mock).
- `.worklog/README.md` — decision log (must stay under 200 lines).
- `STACK_TIERS.md` — starter stack-tier table, kept for reference.

Profile and path files live outside the repo (`~/.learning-paths/` by default, or `$LEARNING_PATHS_HOME`).

## Commands

```bash
npm ci
npm run build
npm test
npm start -- gap
npm run dev -- path generate
npm run demo:mock                          # OpenAI-compatible mock on 127.0.0.1:8787
npm run demo:mock -- --provider anthropic  # Anthropic-shaped /v1/messages mock
```

For any manual LLM check, use `env -i` and a fake or mock key. Never read or print real keys from the environment.

## Decision trailers and the work log

Each design decision has an ID (`D1`, `D2`, …, plus `D9b` for a follow-on). Log the entry in `.worklog/README.md` in the same commit as the first code that carries it out, or in an earlier commit. Tag every commit that carries it out with a final line `Decision: Dn`. If an entry's Commits list cannot include the hash of the commit being written, fill the hashes in a follow-up commit (same trailer). Do not squash, rebase or force-push: the log has to stay linked to the history.

## Constraints

- Zero runtime dependencies (dev: `typescript`, `tsx`, `@types/node` only).
- Strict TypeScript ESM (`"type": "module"`, `NodeNext`, `strict`).
- No secrets or API keys in the repo, logs, fixtures or saved profile/path data.
- Tests stay network-free.
- History stays linear: no squash, rebase or force-push.
- Profile and path data stay outside the repo.

## How to continue

The five cores and the optional agent (OpenAI-compatible and native Anthropic, with fallback) are in place. Sensible next steps:

- A web UI or small HTTP API over the existing library functions.
- An opt-in that adds a completed path step to the profile, so later gap analysis treats it as known.
- More official docs URLs, still only after a live HTTP check; never invent a link. Generic topics (DevOps, SQL as a category) stay empty on purpose.
- Calibrate or extend the per-skill effort override table in `effort.ts` if estimates feel off.
- Further LLM providers, still behind the same `AgentSession` and validation.
