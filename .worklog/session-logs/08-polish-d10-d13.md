# Phase 8: Polish and optional improvements (D10 to D13)

Decisions: D10 work log and AGENTS.md, D11 per-skill effort overrides, D12 more official docs links, D13 partial progress and notes.

## Iurie's instructions (verbatim)

> Continue the Proxify learning-paths CLI (https://github.com/IDproIT/proxify-learning-paths). All five cores are already pushed.
>
> Do the following polish and optional improvements (aiming for 1st place). Commit locally with new Decision trailers (D10+). Do not push until I provide a token.
>
> 1. Work-log polish:
>    - Fill the empty "Looking back" fields with honest short notes.
>    - Confirm the file stays under 200 lines.
>    - Update the "About your build" table (LLM used, extensions if any).
>
> 2. Add AGENTS.md (or equivalent agent configuration file) at the repo root describing:
>    - How the coding agent (IDPROIT) was used.
>    - Decision trailer convention.
>    - Key constraints (zero runtime deps, no secrets, linear history).
>    - How to continue the work.
>
> 3. Optional improvements (implement the highest-value ones that stay clean):
>    - Richer per-skill effort model (or a small improvement to the existing depth+level rule).
>    - More official resource links.
>    - Partial progress on steps (e.g. progress done --percent 50) and/or notes/timestamps (timestamps already exist; notes are nice).
>    - Keep all existing tests passing; add tests for new behavior.
>
> Report the new local commit SHAs and a short summary of what changed when done.

Push instruction (token redacted):

> New GitHub token for the polish push:
>
> [REDACTED_TOKEN]
>
> Use it only for this push. Push your 9 local polish and improvement commits (D10–D13) to main on https://github.com/IDproIT/proxify-learning-paths. Keep history linear. After push, confirm the new tip SHA, that Decision trailers are intact, and give a one-line summary of what was added. Do not store the token.

## Coordinator's replies (verbatim)

> On it. I'll tidy the worklog, add `AGENTS.md`, and make the strongest of the optional improvements, committing locally with D10 and up. Nothing gets pushed until you send a token.

> The polish is finished and committed locally, not pushed yet. There are 9 new commits on `main`, and the latest is `d142295`. All 67 tests pass, up from 63, and the secret scan is clean.
>
> - **D10, worklog and AGENTS.md** (`c7b7215`, `3032b9c`, `caf8b31`): every "Looking back" field now has a short, factual note. The build table lists IDPROIT as the coding agent, plus the optional runtime LLMs (OpenAI, xAI, Claude) with the built-in fallback, and the extensions. The new `AGENTS.md` explains how you directed IDPROIT and how the decision trailers and worklog rule work. It also lists the constraints (no runtime dependencies, no secrets, linear history, tests that don't need the network) and next ideas.
> - **D11, effort model** (`371deb1`, `85093a6`): heavy skills now take longer. Machine Learning gets twice the base hours, Kubernetes and AI Engineering 1.75 times, and the major clouds, C++, Terraform and the mobile skills also get a multiplier. Your level discount and the 4-hour minimum still apply on top, and the step description says when a multiplier was used.
> - **D12, docs links** (`92e3006`, `9824497`): I added 31 more official docs links, keeping only the ones that loaded successfully. Jira's docs page returned "not found", so it links to Atlassian's support site instead.
> - **D13, partial progress and notes** (`d8d8b1d`, `d142295`): `progress done 2 --percent 50` records partial work, and the remaining effort counts it. `progress note 2 "text"` saves a note with a timestamp. Both carry over when you regenerate a path.
>
> The worklog is at 199 lines, one under the 200 limit, so any new entry will need some trimming first. Send a token whenever you're ready and I'll push these 9 commits as they are.

Push replies:

> Pushing the 9 polish commits now.

> I pushed all 9 commits, so `main` on [proxify-learning-paths](https://github.com/IDproIT/proxify-learning-paths) is now at `d142295`. It's a straight fast-forward from `dfa005a` with no merge commits, so history stays linear. Every commit still has its `Decision:` trailer, from D10 through D13.
>
> This push adds the polished worklog and `AGENTS.md`, extra effort time for heavy skills, 31 more official docs links that I checked, and partial progress with `--percent` plus timestamped step notes.
>
> The token wasn't saved anywhere, and since it was posted in chat, I'd revoke it on GitHub.

## Coding agent's work (condensed, from the repo and work log)

Source: work log entries D10 to D13, commit messages and diffs, coordinator's reports. The first-hand build session was not readable.

### D10, work log and AGENTS.md
- The first commit rewrote the work log (about 81 lines added and 100 removed): filled each "Looking back" field, set the "About your build" table, tightened wording, and restored the starter log format. The D10 entry was logged in that same commit, ahead of the file it describes.
- `AGENTS.md` was added at the repo root: how IDPROIT was used, repo layout and commands, the Decision trailer and work log rules, constraints, and how to continue. Options weighed in the log: no agent file, a tool-specific folder, or a single root `AGENTS.md`. The log's reason: one file is easy for reviewers and a future agent to find; the trade-off is that it is not a hook or plugin pack for a specific tool.
- One rule recorded in `AGENTS.md`: do not push, and do not use GitHub credentials, unless Iurie has just provided a token for that push. For manual LLM checks, use a clean environment and a fake or mock key, and never read or print real keys.
- **Problem: the 200-line limit.** The work log must stay under 200 lines. After this phase it is 199 lines (checked again on the pushed commit). The coordinator warned that any new entry needs trimming first.

### D11, per-skill effort overrides
- Problem: the D7 rule gave every skill at the same graph depth the same hours, so Kubernetes or Machine Learning got the same base as a narrower skill.
- Options weighed: leave the rule; hand-tune hours for every skill; a small optional multiplier table on top of depth and level.
- Choice: a table of multipliers for a few heavyweight skills, applied to the depth-based base hours. The profile level reduction and the 4-hour floor still apply afterwards. Skills not in the table are unchanged, and the step description names the multiplier. The log notes that Rust is not in `skills.json`, so it has no entry, and that the multipliers are a heuristic, not measured learner data.
- One commit changed the effort module, the path code and the path tests (21 new test lines).

### D12, more official docs links
- Rule: no invented URLs. Each new URL was checked with `curl -sI`, with a GET if HEAD was not 200, following redirects. Only URLs that returned HTTP 200 were kept.
- **Problem: a 404.** A Jira `/docs/` path returned 404 and was replaced by the product support root, which returned 200.
- Skills with no single official docs site (for example DevOps, SQL as a generic topic) stay empty on purpose. The coordinator reported 31 links added.
- Honest limit in the work log: coverage is still incomplete.

### D13, partial progress and notes
- Problem: progress only supported done or todo, so a half-finished step and working notes were lost, including on regenerate.
- Options weighed: keep binary done/undo; add `--percent` only; add percent plus timestamped notes and carry both over.
- Choice: `progress done <step> --percent N` (0 to 100; 100 means done, 1 to 99 stays `todo` with a percent); remaining effort and the hour percentage use that weight. `progress note <step> <text>` stores the text with a timestamp and shows it in `status` and `path show`. `undo` clears done and percent but keeps notes. Existing done/undo without `--percent` is unchanged. On `path generate`, percent and notes carry over for matching skills, and dropped skills that had progress are reported.
- Stated trade-off: a 50% step does not count as done for unlocking the next step, and it still does not update the profile.
- One commit touched the progress and path modules, the CLI, the README, `AGENTS.md` and the progress tests (about 109 lines of test changes).
- **Tests.** The suite is 67 tests, up from 63, all passing (coordinator's report). As an independent check made while preparing this export, `npm test` was run on the pushed tip `d142295`: 67 tests, 67 passed, 0 failed.

## Commits (Chisinau time, Dec 6)

| Commit | Time | Subject | Trailer |
|---|---|---|---|
| c7b7215 | 01:41 | Polish the work log and record the plan for AGENTS.md | D10 |
| 3032b9c | 01:41 | Add AGENTS.md for reviewers and a future coding agent | D10 |
| caf8b31 | 01:41 | Fill in commit hashes for D10 in the worklog | D10 |
| 371deb1 | 01:42 | Add per-skill effort overrides on top of the depth+level rule | D11 |
| 85093a6 | 01:42 | Fill in commit hashes for D11 in the worklog | D11 |
| 92e3006 | 01:43 | Add more official docs links after verifying each URL | D12 |
| 9824497 | 01:43 | Fill in commit hashes for D12 in the worklog | D12 |
| d8d8b1d | 01:45 | Add partial progress (--percent) and timestamped step notes | D13 |
| d142295 | 01:45 | Fill in commit hashes for D13 in the worklog | D13 |

## Push

Per the coordinator's report: after Iurie supplied a token for this one push, `main` fast-forwarded from `dfa005a` to `d142295`. No force, no merge commits, every `Decision:` trailer from D10 to D13 intact, token not saved. The token is redacted above.
