# Phase 3: Gap analysis (D6)

Decision: D6, gap analysis defaults to the profile, with explicit override precedence.

## Iurie's instructions (verbatim)

> Continue the Proxify learning-paths CLI (https://github.com/IDproIT/proxify-learning-paths).
>
> Implement Core capability 2: Gap analysis.
>
> Requirements:
> - `gap` command must use the local profile (~/.learning-paths/profile.json) by default.
> - Support: `gap` (uses profile skills + goal) and still allow manual overrides like `gap --known A,B --target C,D`.
> - List missing skills in prerequisite order (root-first) based on skills.json parent_id.
> - Allow adding/removing skills for the analysis without permanently changing the profile (or provide clear flags).
> - If a goal is free text, map it reasonably to target skills when possible, or document the limitation.
> - Add D6 worklog entry explaining the gap-analysis design.
> - Commit with Decision: D6 trailer. Keep history linear.
> - Update README and ensure tests pass. Add at least one test covering profile-based gap.
>
> Commit locally first. Do not push until I provide a new token. Report the local commit SHA and a short usage example when done.

Push instruction (token redacted):

> New GitHub token for the gap-analysis push:
>
> [REDACTED_TOKEN]
>
> Use it only for this push. Push your 6 local gap-analysis commits (with Decision: D6) to main on https://github.com/IDproIT/proxify-learning-paths. Keep history linear. After push, confirm the new commit SHA(s), that Decision trailers are intact, and give a short usage example of the profile-based gap command. Do not store the token.

## Coordinator's replies (verbatim)

> On it. I'll make `gap` read your profile by default, add D6 to the worklog, and commit locally, waiting for your token before pushing.

> Gap analysis is done and committed locally, but not pushed. There are 6 new commits on `main`, each with a `Decision: D6` trailer: `933cb60`, `78e7744`, `8402cd4`, `c8108b3`, `47f1a08`, and the latest, `920e290`. All 26 tests pass, 10 of them new, including a gap run from a profile.
>
> Here's what it gives with JavaScript in your profile and the goal "Ship a Next.js storefront with Jest":
> ```
> $ npm start -- gap
> Known:   JavaScript  (from profile)
> Targets: Next.js, Jest  (from goal: "Ship a Next.js storefront with Jest")
>
> Missing skills, in learning order:
>   1. Node.js  (for Next.js)
>   2. Next.js  (for Next.js)
>   3. Jest  (for Jest)
> ```
> Plain `gap` uses your profile. `--known` and `--target` replace your profile skills and goal for that run. `--add` and `--remove` adjust your known skills for one run without touching the saved profile. `--no-profile` ignores the profile completely and needs `--target`.
>
> The goal is read by spotting skill names and common short forms like `ts`, `nextjs` or `node`, so `Java` doesn't match inside `JavaScript`. A goal written as plain prose with no skill names gets a clear error suggesting `--target`, and the README and the D6 worklog entry explain this limit. Smarter goal reading can come with the agent feature.
>
> Send a new token whenever you're ready, and I'll push these 6 commits as they are.

Push replies:

> Pushing the 6 gap-analysis commits now.

> The 6 gap-analysis commits are pushed, and [proxify-learning-paths](https://github.com/IDproIT/proxify-learning-paths) `main` is now at `920e290`. The push went straight on from `3b83b00`, with no force and no merge commits. The new commits are `933cb60`, `78e7744`, `8402cd4`, `c8108b3`, `47f1a08` and `920e290`, and each still has its `Decision: D6` trailer.
>
> Here's the profile-based gap command in use:
> ```
> npm start -- profile add JavaScript --level 3
> npm start -- profile set-goal Ship a Next.js storefront with Jest
> npm start -- gap
> # Known:   JavaScript  (from profile)
> # Targets: Next.js, Jest  (from goal: "Ship a Next.js storefront with Jest")
> # Missing skills, in learning order:
> #   1. Node.js  (for Next.js)
> #   2. Next.js  (for Next.js)
> #   3. Jest  (for Jest)
>
> npm start -- gap --add Node.js   # one-off what-if, profile file untouched
> ```
>
> I didn't save the token anywhere, and since it was posted in chat, I'd revoke it on GitHub now that the push is done.

## Coding agent's work (condensed, from the repo and work log)

Source: work log entry D6, commit history, and the coordinator's reports. The first-hand build session was not readable.

- **Design.** `gap` reads the profile by default. `--known` replaces the profile skills, `--target` replaces goal mapping, `--add` / `--remove` adjust the known set for that run only and never write the profile, and `--no-profile` skips the file.
- **Options weighed (work log).** Always require `--known` and `--target`; always read the profile and treat flags as merges; profile as the default with replace/adjust flags; a deterministic matcher versus an LLM right away.
- **Choice and why.** Profile as default with replace/adjust flags, and a deterministic goal matcher (skill names plus a small synonym table, word boundaries, longest match first). Reason in the log: one command shows the core from a saved profile, flags still work for demos, a deterministic matcher needs no key. The log states the cost: it misses paraphrases, "which the later agent covers", and goals must mention recognisable names or aliases.
- **Ordering rule.** Missing skills are unknown targets plus unknown ancestors, root-first. Knowing a skill implies its prerequisites, except skills dropped by `--remove`.
- **Who decided what.** Work log: "I specified the default, flags, ordering and matcher limits; the agent implemented them and drafted this entry."
- **Problem handled by design.** A goal in plain prose with no skill names produces a clear error pointing at `--target`, rather than a guess. The README and the work log document the limit.
- **Tests.** 10 new tests: profile-based gaps, goal mapping, override precedence. Suite total reported: 26, all passing. Word-boundary behaviour (`Java` must not match inside `JavaScript`) is mentioned in the coordinator's report.
- **Later note in the work log (added in the polish phase).** "The matcher was weak on prose goals, which is why the agent feature was added."

## Commits (Chisinau time, Dec 5)

| Commit | Time | Subject | Trailer |
|---|---|---|---|
| 933cb60 | 22:52 | Log D6: gap analysis defaults to the profile, with explicit overrides | D6 |
| 78e7744 | 22:52 | Add deterministic goal-to-skill matcher with aliases and word bounds | D6 |
| 8402cd4 | 22:52 | Resolve gaps from the profile by default, with replace and add/remove flags | D6 |
| c8108b3 | 22:53 | Default the gap command to the profile and document override precedence | D6 |
| 47f1a08 | 22:53 | Add tests for profile-based gaps, goal mapping and override precedence | D6 |
| 920e290 | 22:53 | Fill in commit hashes for D6 in the worklog | D6 |

## Push

Per the coordinator's report: local commits first, as Iurie asked; after Iurie supplied a token for this one push, `main` fast-forwarded from `3b83b00` to `920e290`. No force, no merge commits, all six trailers intact, token not saved. The token is redacted above.
