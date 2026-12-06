# Work log

Record the decisions that shaped your solution, and why you made them. Pick real choices you had to weigh, not every small step. Judges and reviewers read this alongside your code, demo and agent files.

Keep it short: a few lines per field is enough. Don't put your name or other personal details in this file.

## Linking decisions to your git history

Every decision must be traceable in your commits. Follow these three rules:

1. **Give each decision an ID**: `D1`, `D2`, `D3`, and so on, in the order you make them.
2. **Log it when you make it.** Add the entry to this file in the same commit as the first code that carries the decision out, or in an earlier commit. Don't write the log at the end.
3. **Tag every commit that carries the decision out** with a trailer on the last line of the commit message:

```
Add retry wrapper for outbound HTTP calls

Decision: D4
```

A commit that carries out more than one decision gets one trailer line per decision.

Don't squash, rebase or force-push your history, because that removes the link between this log and your code.

Check your links before you submit:

```
git log --grep="Decision: D4" --oneline
git log --oneline -- .worklog/README.md
```

The first command should list the commits for that decision. The second should show this file growing over the five days, not appearing in one commit at the end.

## About your build

| | |
|---|---|
| Stack you built in | TypeScript (Node.js) |
| Interface (API, CLI, UI, other) | CLI (fastest 3-min demo of all cores) |
| Coding agent(s) and model(s) | IDPROIT |
| LLM used in the agent feature | Optional: OpenAI-compatible (OpenAI, xAI) or native Anthropic; built-in fallback if a call fails |
| Agent session logs | Cleaned logs in [`session-logs/`](session-logs/00-INDEX.md) (see D14) |
| Extensions built, if any | Partial progress (`--percent`) and step notes; per-skill effort overrides |

## Decisions

### D1. Choose TypeScript (Node.js) as the build stack
* **When:** day 1
* **Area:** architecture / stack
* **Context:** Assigned Close distance with TypeScript (Node.js) or PHP. Needed idiomatic code and strong agent support for the LLM feature.
* **Options considered:** TypeScript (Node.js); PHP.
* **Choice:** TypeScript (Node.js).
* **Why:** Best agent ecosystem, native JSON for `skills.json`, and a realistic chance of polished cores in the timebox. Trade-off: less "far" than other stacks.
* **Agent's role:** Confirmed the stack after the dashboard review and set up the initial repo.
* **Commits:** `268e319`, `7f072a9`
* **Looking back:** Same choice. The TypeScript toolchain stayed easy for tests and the agent; PHP was never needed.
---
### D2. Interface = command-line tool
* **When:** day 1
* **Area:** interface
* **Context:** All five cores must appear on screen in a 3-minute video. The interface had to be fast to build and easy to record.
* **Options considered:** CLI; HTTP API; web UI.
* **Choice:** CLI (`learning-paths <command>`), with a thin command layer over library functions so an API or UI could be added later.
* **Why:** One terminal recording shows profile, gap, path, progress and the agent, including failures. Trade-off: less visual polish than a web UI.
* **Agent's role:** The agent proposed the CLI shape and subcommands; I confirmed the choice.
* **Commits:** `328e38f`, `19fb00f`, `a483d29`
* **Looking back:** Same choice. All five cores and the agent fallback fit a terminal demo. A UI would still be the obvious later extension.
---
### D3. Runtime and tooling: Node.js ESM, strict tsc, tsx, node:test, zero runtime dependencies
* **When:** day 1
* **Area:** tooling
* **Context:** The project needed a build, a dev loop and tests without a large dependency surface.
* **Options considered:** tsc + tsx + `node:test`; ts-node + Jest; a bundler plus Vitest; commander/yargs vs `node:util` `parseArgs`.
* **Choice:** ESM (`"type": "module"`, `NodeNext`), `strict` tsconfig, `tsc` to build, `tsx` for `npm run dev`, `node:test`, and `parseArgs`. Dev dependencies only: `typescript`, `tsx`, `@types/node`.
* **Why:** Idiomatic modern Node and a fast `npm ci`. Trade-off: hand-written help instead of a CLI framework.
* **Agent's role:** The agent chose the tooling; I kept the zero-runtime-dependency constraint.
* **Commits:** `328e38f`, `972f84b`, `42203d8`
* **Looking back:** Same choice. `node:test` and `parseArgs` were enough; the hand-written help is the only recurring cost.
---
### D4. Data model: skills.json as a forest where `parent_id` is the prerequisite
* **When:** day 1
* **Area:** data
* **Context:** `skills.json` is a flat list of `{id, name, parent_id}`. Gap analysis and paths must be derived from it.
* **Options considered:** `parent_id` as a prerequisite edge; as a category with no order; a separate hand-curated graph.
* **Choice:** `parent_id` is the prerequisite. Data is validated on load (unique ids and names, known parents, no cycles). Missing skills are the unknown skill plus unknown ancestors, root-first.
* **Why:** Uses the starter taxonomy directly and gives a deterministic order. Trade-off: one parent per skill, a simplification of real dependencies.
* **Agent's role:** The agent proposed the interpretation; I accepted it. The graph data is copied unchanged from the starter kit.
* **Commits:** `328e38f`, `afa4fb1`, `abc6089`, `3d079fc`, `ae6d3d5`
* **Looking back:** Same choice. The single-parent forest is a limit of the starter data, not something a second graph would have fixed in this window.
---
### D5. Store the skill profile as a JSON file outside the repository
* **When:** day 1
* **Area:** data / storage
* **Context:** The profile must persist between runs, but never be committed or mixed into `skills.json`.
* **Options considered:** JSON under `~/.learning-paths/` with `LEARNING_PATHS_HOME`; a local database; a file in the repo or cwd.
* **Choice:** `~/.learning-paths/profile.json` by default; `LEARNING_PATHS_HOME` redirects the directory. Writes are temp-file then `rename`. `profile init` will not overwrite unless `--force` is passed.
* **Why:** Matches the capability, needs no runtime deps, and stays out of the repo. The env override isolates tests. Trade-off: no lock for concurrent writes; the profile is machine-local.
* **Agent's role:** I specified the location, env override, commands and shape; the agent implemented them and drafted this entry.
* **Commits:** `6042a4d`, `15f4b78`, `f9669e8`, `6d3b587`
* **Looking back:** Same choice. The temp-dir override kept tests isolated. Concurrent write locking still isn't needed for a local CLI.
---
### D6. Gap analysis defaults to the profile, with explicit override precedence
* **When:** day 1
* **Area:** architecture / data
* **Context:** Gap analysis should use the saved profile by default, still accept one-off flags, and map a free-text goal without an LLM yet.
* **Options considered:** always require `--known` and `--target`; always read the profile and treat flags as merges; profile as default with replace/adjust flags; deterministic matcher vs LLM now.
* **Choice:** `gap` reads the profile by default. `--known` replaces profile skills; `--target` replaces goal mapping. `--add` / `--remove` adjust the known set for this run only and never write the profile. `--no-profile` skips the file. Goal mapping uses skill names and a small synonym table, word boundaries, longest first. Missing skills are unknown targets plus unknown ancestors, root-first. Knowing a skill implies its prerequisites, except skills dropped by `--remove`.
* **Why:** One command shows the core from a saved profile; manual flags still work for demos. A deterministic matcher needs no key; it misses paraphrases, which the later agent covers. Trade-off: goals must mention recognisable names or aliases.
* **Agent's role:** I specified the default, flags, ordering and matcher limits; the agent implemented them and drafted this entry.
* **Commits:** `933cb60`, `78e7744`, `8402cd4`, `c8108b3`, `47f1a08`
* **Looking back:** Same choice. The matcher was weak on prose goals, which is why the agent feature was added. Flags still work for demos without a profile.
---
### D7. Versioned learning paths with deterministic effort estimates
* **When:** day 1
* **Area:** architecture / data
* **Context:** Missing skills have to become a saved, versioned path, with an explainable effort figure and no invented resources.
* **Options considered:** overwrite one path file; version under `$LEARNING_PATHS_HOME/paths/`; hand-tuned hours vs a depth+level rule; guessed URLs vs only known official docs.
* **Choice:** `path generate` reuses `resolveGap`. Each missing skill becomes a `todo` step with hours, days at 4 h/day, a short description, `serves`, and a resource slot. Hours start at 16/10/8 by graph depth, then shrink when a closer ancestor (or the skill) has a profile level, with a floor of 4. Official-docs URLs come from a small explicit list; otherwise the slot stays empty. Each generate writes `paths/path-v<N>.json` atomically and never overwrites an older version. `path show` and `path list` read those files.
* **Why:** Versioning keeps earlier paths when the profile changes. The rule is transparent and needs no extra data in `skills.json`. Empty unknown URLs are safer than inventing them. Trade-off: hours are a rough heuristic.
* **Agent's role:** I specified the commands, versioning, effort rules and resource constraint; the agent implemented them and drafted this entry.
* **Commits:** `3f5d301`, `c10942a`, `1b9735c`, `0336a7a`, `4db9085`
* **Looking back:** Same choice. Versioned files made progress carry-over straightforward. The depth+level rule was too flat for some heavyweight skills.
---
### D8. Progress is stored on the path version, and done steps carry over on regenerate
* **When:** day 1
* **Area:** architecture / data
* **Context:** Learners need to mark steps done, see what is next, and keep that progress when a new version is generated.
* **Options considered:** a sidecar progress file; write status into `path-v<N>.json`; treat completed steps as known in gap analysis vs leave "known" to the profile.
* **Choice:** `progress done` / `undo` / `status` update the chosen path file in place (latest by default, or `--version N`), atomically, with `status` and `completedAt` on the step. `path generate` still writes a new version. Done steps from the latest previous version are copied onto matching skill ids (with their timestamp); done skills that no longer appear are reported as dropped. Completing a step does not add it to the profile or to gap's known set.
* **Why:** One file per version keeps progress and the plan together. Leaving gap/profile unchanged avoids silently shrinking the plan after a done+regenerate. Trade-off: you must add a skill to the profile yourself if you want it treated as already known.
* **Agent's role:** I specified the commands, in-file storage, carry-over and the gap/profile choice; the agent implemented them and drafted this entry.
* **Commits:** `38ecb05`, `cf00722`, `4512f15`, `28b06e7`, `09e1625`
* **Looking back:** Same choice. Keeping "known" in the profile avoided silent plan shrinkage. Later partial progress should carry over the same way.
---
### D9. Optional LLM agent with strict validation and a deterministic fallback
* **When:** day 1
* **Area:** agent / architecture
* **Context:** The agent has to change the experience and still behave when the LLM is missing, slow, rate-limited or wrong. No key in the repo; zero runtime dependencies.
* **Options considered:** LLM maps the goal only; writes step tips only; both; a vendor SDK vs native `fetch`; trust the JSON vs validate against `skills.json`; fail the command vs fall back.
* **Choice:** Two roles on native `fetch` (no SDK). (1) Goal → skills: the model gets the goal and valid names and returns `{targets, rationale}`; names are validated against the graph (unknown dropped, canonicalised). A non-empty valid result is preferred over the deterministic matcher, which is the fallback and is not merged in. (2) A personalised tip per path step (`tip: {text, source: "agent"}`); tips with URLs are discarded, built-in docs links stay untouched. OpenAI-compatible `POST {base}/chat/completions`, 15s timeout, one retry on 429/5xx/network, `response_format: json_object` (dropped once if rejected). Config: `LP_LLM_API_KEY` (then `OPENAI_API_KEY`, `XAI_API_KEY`, `GROK_API_KEY`), `LP_LLM_BASE_URL`, `LP_LLM_MODEL`, `LP_LLM_TIMEOUT_MS`, `--no-agent` / `LP_AGENT=off`. Any failure prints a one-line stderr notice, falls back, exits 0. Keys are never printed or stored. A local mock (`npm run demo:mock`) covers tests and the demo.
* **Why:** Goal mapping is where the matcher is weakest, and tips are where personalisation is visible. Validation keeps the model inside the graph, and fallback keeps the cores working offline. Trade-off: goal text, skill names, levels and years are sent to the configured provider; output can vary between runs.
* **Agent's role:** I specified the two roles, env vars, failure strategy and tests; the agent implemented them, checked base URLs and default models against official docs, and drafted this entry.
* **Commits:** `46427db`, `de9cb39`, `e9fc93e`, `6aa0187`, `9768545`, `df3116e`, `ffb4e26`, `8a2a9f1`, `0c33478`, `c552ad1`, `83b8073`
* **Looking back:** Same choice. Strict validation plus fallback is what makes the feature safe to demo when the key is missing or a call fails. At this point the client was still OpenAI-compatible only.
---
### D9b. Native Anthropic (Claude) Messages API
* **When:** day 2
* **Area:** agent
* **Context:** The agent already talked to OpenAI-compatible `/chat/completions` (OpenAI and xAI). Native Anthropic/Claude support was required, using the official Messages API, with the same two jobs, validation and fallback.
* **Options considered:** Treat Anthropic as another OpenAI-compatible base URL; call `POST /v1/messages` with native `fetch`; add the official SDK (rejected: zero runtime deps).
* **Choice:** A provider abstraction behind the same `AgentSession`. Detection, first match: (1) `LP_LLM_PROVIDER=anthropic|openai|xai`; (2) else `LP_LLM_BASE_URL` host (`api.anthropic.com` / `api.x.ai` / otherwise OpenAI-compatible); (3) else keys, and when several are set: `LP_LLM_API_KEY` (OpenAI-compatible) > `OPENAI_API_KEY` > `ANTHROPIC_API_KEY` > `XAI_API_KEY` > `GROK_API_KEY`. Then `LP_LLM_API_KEY` overrides the provider's own key. Anthropic: `POST /v1/messages` with `x-api-key`, `anthropic-version: 2026-10-21`, no `Authorization`; JSON via the system prompt and a `{` prefill (no `response_format`). Default model `claude-haiku-5-5` (`LP_LLM_MODEL` overrides). 529 retried like 5xx. Failures still name the provider, fall back, exit 0. Mock serves `/v1/messages`; `npm run demo:mock -- --provider anthropic`.
* **Why:** Official docs still accept a Developer API key in `x-api-key`. Sending only that header matches the native key flow and lets tests assert no `Authorization` header. Haiku 5.5 is the documented fit for extraction-style work; another Claude model is one env var away. Trade-off: a custom base URL that is not `api.anthropic.com` needs `LP_LLM_PROVIDER=anthropic`.
* **Agent's role:** I specified native Messages API support, detection, failure handling, tests and docs; the agent checked the official pages, implemented the client and drafted this entry.
* **Commits:** `d0ad4aa`, `21b8c50`, `9c8adf3`, `e6eb0f3`, `ea1191f`
* **Looking back:** Same choice. The native Messages API was the right call versus pretending Anthropic was OpenAI-compatible. The mock made the extra path testable without a key.
---
### D10. Add AGENTS.md so a future coding agent can continue the work
* **When:** day 2 · **Area:** tooling / agent setup
* **Context:** The challenge asks for the agent configuration as it lives in the repo. The project also needed a short guide to conventions so later work stays consistent.
* **Options considered:** no agent file; a tool-specific folder; a single `AGENTS.md` at the repo root (named in the starter as an example).
* **Choice:** `AGENTS.md` at the repo root: how IDPROIT was used, layout and commands, the Decision trailer and worklog rules, constraints, and how to continue.
* **Why:** One file is easy for reviewers and for a future agent to find. Trade-off: it is not a hook or plugin pack for a specific tool.
* **Agent's role:** I asked for the file and the points it must cover; the agent drafted it.
* **Commits:** `c7b7215`, `3032b9c`
* **Looking back:** Same choice. One root file is enough for reviewers and a future agent.
---
### D11. Per-skill effort overrides on top of the depth+level rule
* **When:** day 2 · **Area:** data
* **Context:** The D7 hours rule treated every skill at the same depth alike, so Kubernetes or Machine Learning got the same base as a narrower skill.
* **Options considered:** leave the rule as-is; hand-tune hours for every skill; a small optional multiplier table on top of depth+level.
* **Choice:** `SKILL_EFFORT_OVERRIDES` in `effort.ts` multiplies the depth-based base hours for a few heavyweight skills, then the existing level reduction and 4-hour floor still apply. Skills not in the table are unchanged. The step description names the multiplier. The table is deterministic and documented. Rust is not in `skills.json`, so it has no entry.
* **Why:** Keeps the explainable rule and only adjusts skills that are clearly heavier than their graph depth suggests. Trade-off: the multipliers are still a heuristic, not measured learner data.
* **Agent's role:** I asked for a richer effort model along these lines; the agent implemented the table, tests and this entry.
* **Commits:** `371deb1`
* **Looking back:** The table is a first cut; multipliers can be calibrated later without changing the rule.
---
### D12. More official documentation links, only after an HTTP check
* **When:** day 2 · **Area:** data
* **Context:** Resource slots stay empty unless we have a confident official docs URL. Many starter-kit skills still had no link.
* **Options considered:** leave the list as-is; add any plausible URL; add only official docs URLs that return HTTP 200 (following redirects).
* **Choice:** Extended `OFFICIAL_DOCS` with official product or standards docs (Jenkins, Android, iOS, C++, JWT, Claude Code, and others). Each new URL was checked with `curl -sI` (and GET if HEAD was not 200), following redirects; a Jira `/docs/` path 404d and was replaced by the support root that returned 200. Skills with no single official docs site (for example DevOps, SQL as a generic topic) stay empty. No invented URLs.
* **Why:** A wrong link is worse than an empty slot. Trade-off: coverage is still incomplete.
* **Agent's role:** I asked for more official links with a live HTTP check; the agent verified each URL, dropped or replaced failures, and drafted this entry.
* **Commits:** `92e3006`
* **Looking back:** Same choice. A few skills still have no link because there is no single official docs URL.
---
### D13. Partial progress and timestamped notes on path steps
* **When:** day 2 · **Area:** data / interface
* **Context:** Progress only supported fully done or todo, so a half-finished step and any working notes were lost, including on regenerate.
* **Options considered:** keep binary done/undo; add `--percent` only; add percent and timestamped notes, and carry both over on regenerate.
* **Choice:** `progress done <step> --percent N` (0–100; 100 is done, 1–99 stays `todo` with a percent). Remaining effort and hour-percent use that weight. `progress note <step> <text>` stores `{text, at}` and shows them in `status` / `path show`. `undo` clears done/percent but keeps notes. Existing done/undo with no `--percent` is unchanged. On `path generate`, percent and notes carry over for matching skill ids, same as done; dropped skills that had progress are reported.
* **Why:** Partial work should survive a regenerate the same way done steps already did. Trade-off: a 50% step does not count as done for unlocking the next step, and it still does not update the profile.
* **Agent's role:** I asked for `--percent` and notes with carry-over; the agent implemented them, tests, docs and this entry.
* **Commits:** `d8d8b1d`
* **Looking back:** Same choice. Carry-over of percent and notes stops a regenerate from wiping partial work.
---
### D14. Ship cleaned agent session logs with the work log
* **Choice / why:** Redacted, phase-by-phase logs in `.worklog/session-logs/` (index first) so reviewers can see how the agent was directed; provenance and redaction rules are stated in the index. **Agent's role:** exported, redacted and scanned them; I reviewed.
* **Commits:** the commit that adds this entry.
