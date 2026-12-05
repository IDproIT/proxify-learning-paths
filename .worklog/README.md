# Work log

Record the decisions that shaped your solution, and why you made them. Pick real choices you had to weigh, not every small step. Judges and reviewers read this alongside your code, demo and agent files.

Keep it short: a few lines per field is enough. Don't put your name or other personal details in this file.

## Linking decisions to your git history

Every decision must be traceable in your commits. Follow these three rules:

1. 
**Give each decision an ID** : D1 , D2 , D3 , and so on, in the order you make them.
2. 
**Log it when you make it.** Add the entry to this file in the same commit as the first code that carries the decision out, or in an earlier commit. Don't write the log at the end.
3. 
**Tag every commit that carries the decision out** with a trailer on the last line of the commit message:

Add retry wrapper for outbound HTTP calls

Decision: D4

A commit that carries out more than one decision gets one trailer line per decision.

Don't squash, rebase or force-push your history, because that removes the link between this log and your code.

Check your links before you submit:

```
git log --grep="Decision: D4" --oneline
git log --oneline -- .worklog/README.md
```

The first command should list the commits for that decision. The second should show this file growing over the five days, not appearing in one commit at the end.

## About your build

|  |  |
| --- | --- |
| Stack you built in | TypeScript (Node.js) |
| Interface (API, CLI, UI, other) | CLI (for fastest 3-min demo of all cores) |
| Coding agent(s) and model(s) | Grok Bot / Grok |
| LLM used in the agent feature | Grok / OpenAI-compatible (to be confirmed) |
| Extensions built, if any |  |

## Decisions

### D1. Choose TypeScript (Node.js) as the build stack

* **When:** day 1
* **Area:** architecture / stack
* **Context:** Assigned Close distance with options TypeScript (Node.js) or PHP. Need idiomatic code and strong agent support for the required LLM feature.
* **Options considered:** TypeScript (Node.js); PHP.
* **Choice:** TypeScript (Node.js)
* **Why:** Best ecosystem for coding agents, native JSON handling of skills.json, mature LLM libraries, easier to demonstrate idiomatic agent-driven development within the timebox. Trade-off: less "far" than other stacks, but maximizes chance of polished cores and agent feature.
* **Agent's role:** Confirmed recommendation after dashboard review; set up initial repo structure.
* **Commits:** `268e319`, `7f072a9`
* **Looking back:** 

---

### D2. Interface = command-line tool

* **When:** day 1
* **Area:** interface
* **Context:** All five core capabilities must be shown on screen in a 3-minute video. An interface needs to be fast to build and easy to record.
* **Options considered:** CLI; HTTP API; web UI.
* **Choice:** CLI (`learning-paths <command>`), with a thin command layer over pure library functions so an API or UI could be added later as an extension.
* **Why:** One terminal recording shows profile, gap, path, progress and the agent feature without UI work. Trade-off: less visual polish than a web UI.
* **Agent's role:** Agent proposed the CLI shape and subcommands; I confirmed the choice.
* **Commits:** `328e38f`, `19fb00f`, `a483d29`
* **Looking back:** 

---

### D3. Runtime and tooling: Node.js ESM, strict tsc, tsx for dev, node:test, zero runtime dependencies

* **When:** day 1
* **Area:** tooling
* **Context:** The TypeScript project needs a build, a dev loop and tests, without heavy setup or a large dependency surface.
* **Options considered:** tsc + tsx + built-in `node:test`; ts-node + Jest; a bundler (esbuild/tsup) plus Vitest; commander/yargs for argument parsing vs `node:util` `parseArgs`.
* **Choice:** ESM (`"type": "module"`, `NodeNext` resolution), `strict` tsconfig, `tsc` for the build, `tsx` for `npm run dev`, `node:test` for tests, and `parseArgs` from `node:util` for the CLI. Only dev dependencies: `typescript`, `tsx`, `@types/node`.
* **Why:** Idiomatic modern Node with the smallest toolchain and a fast `npm ci`. Trade-off: hand-written help text instead of a CLI framework.
* **Agent's role:** Agent chose the tooling; I kept the zero-runtime-dependency constraint.
* **Commits:** `328e38f`, `972f84b`, `42203d8`
* **Looking back:** 

---

### D4. Data model: skills.json as a forest where `parent_id` is the prerequisite

* **When:** day 1
* **Area:** data
* **Context:** `skills.json` is a flat list of `{id, name, parent_id}`. Gap analysis and learning paths must be derived from it.
* **Options considered:** treat `parent_id` as a prerequisite edge (ancestors must be learned first, e.g. JavaScript before TypeScript); treat it as a plain category label with no ordering; build a separate hand-curated dependency graph.
* **Choice:** `parent_id` is the prerequisite edge. The data is validated on load (unique ids, unique names, known parents, no cycles). Missing skills for a target are the unknown skill plus its unknown ancestors, ordered root-first.
* **Why:** Uses the provided taxonomy directly, with no extra data to maintain, and it gives a deterministic order. Trade-off: the taxonomy has a single parent per skill and is a simplification of real skill dependencies.
* **Agent's role:** Agent proposed the interpretation; I accepted it. The full-graph data is copied unchanged from the starter kit.
* **Commits:** `328e38f`, `afa4fb1`, `abc6089`, `3d079fc`, `ae6d3d5`
* **Looking back:** 

---

### D5. Store the skill profile as a JSON file outside the repository

* **When:** day 1
* **Area:** data / storage
* **Context:** The skill profile (skills, levels, experience and a goal) has to persist between CLI runs, but must never be committed to the public repo or mixed into `skills.json`.
* **Options considered:** a JSON file under `~/.learning-paths/` with a `LEARNING_PATHS_HOME` override; a local SQLite (or similar) database; a profile file in the repo or current working directory.
* **Choice:** `~/.learning-paths/profile.json` by default. `LEARNING_PATHS_HOME` redirects that directory (so tests can use a temp dir). Writes go to a temp file in the same directory, then `rename`. `profile init` will not overwrite an existing file unless `--force` is passed.
* **Why:** A single JSON file matches the capability's shape, needs no runtime dependencies, and stays out of the repo. The env override keeps tests isolated from a real home-directory profile. Trade-off: no locking for concurrent writes, and the profile is machine-local rather than synced.
* **Agent's role:** I specified the location, env override, commands and profile shape; the agent implemented them and drafted this log entry.
* **Commits:** `6042a4d`, `15f4b78`, `f9669e8`, `6d3b587`
* **Looking back:** 

---

### D6. Gap analysis defaults to the profile, with explicit override precedence

* **When:** day 1
* **Area:** architecture / data
* **Context:** Gap analysis has to use the stored profile by default, still accept one-off `--known` / `--target` lists, and map a free-text goal to skills without an LLM yet.
* **Options considered:** always require `--known` and `--target`; always read the profile and treat flags as merges; profile as the default, with flags that replace or temporarily adjust it; a full NLP/LLM mapper now vs a deterministic matcher.
* **Choice:** `gap` reads the profile by default. `--known` replaces profile skills; `--target` replaces goal mapping. `--add` / `--remove` adjust the known set for this run only and never write the profile. `--no-profile` skips the file entirely. Targets from a goal are skill names and a small synonym table, matched with word boundaries, longest first. Missing skills are the unknown targets plus their unknown ancestors, in root-first `parent_id` order. Knowing a skill implies its prerequisites, except skills dropped by `--remove`.
* **Why:** One command shows the core capability from a saved profile, while the old manual flags still work for demos and tests. A deterministic matcher needs no API key and stays in the zero-dependency toolchain; it will miss paraphrases, which the later agent feature can cover. Trade-off: goals must mention recognisable skill names or aliases.
* **Agent's role:** I specified the default, override flags, ordering and matcher limits; the agent implemented them and drafted this log entry.
* **Commits:** `933cb60`, `78e7744`, `8402cd4`, `c8108b3`, `47f1a08`
* **Looking back:** 

---

### D7. Versioned learning paths with deterministic effort estimates

* **When:** day 1
* **Area:** architecture / data
* **Context:** Missing skills from gap analysis have to become a saved, versioned learning path, with an effort figure that is explainable and does not invent resources.
* **Options considered:** overwrite a single path file; store versions under `$LEARNING_PATHS_HOME/paths/`; hand-tuned hours per skill vs a short rule from graph depth and profile level; fill every step with a guessed URL vs only known official docs.
* **Choice:** `path generate` reuses `resolveGap` (same profile defaults and override flags as `gap`). Each missing skill becomes a `todo` step with hours, a days-at-4-h/day figure, a short description, `serves`, and a resource slot. Hours are a base of 16/10/8 by graph depth (root / depth 1 / deeper), reduced when a closer ancestor (or the skill itself) has a profile level, with a floor of 4. Official-docs URLs are used only from a small explicit list; otherwise the slot stays empty for the agent feature. Each generate writes `paths/path-v<N>.json` atomically and never overwrites an older version. If the steps match the latest path, the new file records that. `path show` and `path list` read those files.
* **Why:** Versioning keeps earlier paths for progress and demos when the profile changes. The effort rule is transparent and needs no extra data in `skills.json`. Leaving unknown URLs empty is safer than inventing them. Trade-off: the hours are a rough heuristic, not a personalised plan.
* **Agent's role:** I specified the commands, versioning, effort rules and resource constraint; the agent implemented them and drafted this log entry.
* **Commits:** `3f5d301`, `c10942a`, `1b9735c`, `0336a7a`, `4db9085`
* **Looking back:** 

---

### D8. Progress is stored on the path version, and done steps carry over on regenerate

* **When:** day 1
* **Area:** architecture / data
* **Context:** Learners need to mark steps done, see what is next, and keep that progress when a new path version is generated after the profile or goal changes.
* **Options considered:** a sidecar progress file per version; write status into `path-v<N>.json`; treat completed steps as known skills in gap analysis vs leave known skills to the profile.
* **Choice:** `progress done` / `undo` / `status` update the chosen path file in place (latest by default, or `--version N`), atomically, with `status` and `completedAt` on the step. Older versions change only when a progress command targets them. `path generate` still writes a new version. Done steps from the latest previous version are copied onto matching skill ids as `done` (with their timestamp); done skills that no longer appear are reported as dropped, not written back. Completing a step does not add it to the profile or to gap's known set: the profile stays the source of "known", and a skill that is still missing stays on the new path as `done` rather than disappearing.
* **Why:** One file per version keeps progress and the plan together, with no second schema to stay in sync. Leaving gap/profile unchanged avoids silently shrinking the plan when someone marks a step done and regenerates. Trade-off: you must add a skill to the profile yourself if you want it treated as already known.
* **Agent's role:** I specified the commands, in-file storage, carry-over rules and the gap/profile choice; the agent implemented them and drafted this log entry.
* **Commits:** `38ecb05`, `cf00722`, `4512f15`, `28b06e7`, `09e1625`
* **Looking back:** 

---

### D9. Optional LLM agent with strict validation and a deterministic fallback

* **When:** day 1
* **Area:** agent / architecture
* **Context:** The agent feature has to visibly change the experience and still behave when the LLM is missing, slow, rate-limited or wrong. There is no key in the repo, and the project keeps zero runtime dependencies.
* **Options considered:** LLM maps the goal only; LLM writes step tips only; both roles; a vendor SDK vs native `fetch`; trusting the model's JSON vs validating it against `skills.json`; failing the command on an LLM error vs falling back.
* **Choice:** Two roles. (1) Free-text goal to target skills: the model gets the goal and the list of valid skill names and must return `{targets, rationale}`; names are matched case-insensitively against the graph, unknown ones are dropped with a warning, duplicates removed, canonical names stored. When the agent returns at least one valid skill it is preferred over the deterministic matcher; the matcher is the fallback and is not merged in. (2) A short personalised tip per path step during `path generate`, stored as `tip: {text, source: "agent"}`; tips containing URLs are discarded, and the deterministic docs links stay untouched. The client is a native `fetch` call to an OpenAI-compatible `/chat/completions` endpoint with a 15 s `AbortController` timeout, one retry on 429, 5xx or network errors, and `response_format: json_object` (dropped once if the server rejects it). Config comes from `LP_LLM_API_KEY` (then `OPENAI_API_KEY`, `XAI_API_KEY`, `GROK_API_KEY`), `LP_LLM_BASE_URL` (OpenAI `https://api.openai.com/v1`, or xAI `https://api.x.ai/v1` for an xAI/Grok key), `LP_LLM_MODEL` (`gpt-5.4-mini` or `grok-4.7`), `LP_LLM_TIMEOUT_MS`, and `--no-agent` or `LP_AGENT=off` to disable. Every failure (no key, 401/403, 429, timeout, 5xx, network, malformed or invalid JSON, no valid skills) prints a one-line notice on stderr, falls back to the built-in behaviour and keeps exit code 0. Saved paths record `agent: {used, model, error?}`. Keys are never printed or stored. A local mock server (`npm run demo:mock`) lets tests and the video run without a key.
* **Why:** Goal mapping is where the deterministic matcher is weakest, and tips are where personalisation is visible. Validating against the graph means the model can only choose skills that exist, and fallback keeps the core capabilities working offline. Trade-off: the goal text, skill names, levels and years are sent to the configured provider, and model output can vary between runs.
* **Agent's role:** I specified the two roles, env vars, failure strategy and test requirements; the agent implemented them, checked the provider base URLs and default models against their official docs, and drafted this log entry.
* **Commits:** `46427db`, `de9cb39`, `e9fc93e`, `6aa0187`, `9768545`, `df3116e`, `ffb4e26`, `8a2a9f1`, `0c33478`, `c552ad1`, `83b8073`
* **Looking back:** 

---

### D9b. Native Anthropic (Claude) Messages API

* **When:** day 2
* **Area:** agent
* **Context:** The agent already talks to OpenAI-compatible `/chat/completions` (OpenAI and xAI). Before pushing, native Anthropic/Claude support was required, using the official Messages API rather than a compatibility wrapper, with the same two jobs, validation and fallback.
* **Options considered:** Treat Anthropic as another OpenAI-compatible base URL; call `POST /v1/messages` with native `fetch`; add the official Anthropic SDK (rejected: zero runtime dependencies).
* **Choice:** A provider abstraction behind the same `AgentSession`, so both families share validation and fallback. Provider detection, first match: (1) `LP_LLM_PROVIDER=anthropic|openai|xai`; (2) else `LP_LLM_BASE_URL` host `api.anthropic.com` → anthropic, `api.x.ai` → xai, any other host → openai-compatible; (3) else infer from keys, and when several vendor keys are set use this order: `LP_LLM_API_KEY` (treated as OpenAI-compatible) > `OPENAI_API_KEY` > `ANTHROPIC_API_KEY` > `XAI_API_KEY` > `GROK_API_KEY`. Once the provider is known, `LP_LLM_API_KEY` overrides that provider's own key. Anthropic calls `POST https://api.anthropic.com/v1/messages` with headers `x-api-key`, `anthropic-version: 2026-10-21` and `content-type: application/json` (no `Authorization`), body `{model, max_tokens, system, messages}`, and parses `content[].text`. The default model is `claude-haiku-5-5` from Anthropic's models overview (classification, extraction, routing); `LP_LLM_MODEL` overrides it. There is no `response_format`, so the system prompt requires JSON only, and the assistant turn is prefilled with `{`. A 529 `overloaded_error` is retried like 5xx. Every failure still prints a one-line stderr notice that names the provider, falls back to built-in behaviour, exits 0, and never prints the key. The mock server also serves `/v1/messages` (including 401, 429, 529, timeout, malformed); `npm run demo:mock -- --provider anthropic` prints the Claude env vars. Checked against Anthropic's official Messages, errors, versioning and models documentation.
* **Why:** Official docs still accept a Developer API key in `x-api-key` (`Authorization: Bearer` is also valid, and is required for access tokens). Sending only `x-api-key` matches the requested native key flow and lets tests assert that no `Authorization` header is sent. Haiku 5.5 is the documented fit for this extraction-style work; another Claude model is one env var away. Trade-off: a custom base URL that is not `api.anthropic.com` needs `LP_LLM_PROVIDER=anthropic` (the localhost mock included).
* **Agent's role:** I specified native Messages API support, detection precedence, failure handling, tests and docs; the agent checked the official pages, implemented the client and drafted this entry.
* **Commits:** `d0ad4aa`, `21b8c50`, `9c8adf3`, `e6eb0f3`, `ea1191f`
* **Looking back:** 

---
