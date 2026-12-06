# Phase 4: Learning path (D7)

Decision: D7, versioned learning paths with deterministic effort estimates.

## Iurie's instructions (verbatim)

> Continue the Proxify learning-paths CLI (https://github.com/IDproIT/proxify-learning-paths).
>
> Implement Core capability 3: Learning path.
>
> Requirements:
> - New command: `path generate` (and `path show` if useful).
> - Take the ordered missing skills from gap analysis (profile + goal by default).
> - Turn each missing skill into a learning step that includes:
>   - skill name
>   - estimated effort (hours or days – simple deterministic rules based on level or fixed per skill is fine)
>   - short description or resource slot
> - Save generated paths with a version number (e.g. in ~/.learning-paths/paths/ or similar, outside the repo).
> - Support regenerating when profile/goal changes while keeping previous versions.
> - Add D7 worklog entry explaining the path design and effort estimation.
> - Commit with Decision: D7 trailer. Keep history linear.
> - Update README and ensure tests pass. Add at least one test for path generation.
>
> Commit locally first. Do not push until I provide a new token. Report the local commit SHA(s) and a short usage example when done.

Push instruction (token redacted):

> New GitHub token for the learning-path push:
>
> [REDACTED_TOKEN]
>
> Use it only for this push. Push your 6 local learning-path commits (with Decision: D7) to main on https://github.com/IDproIT/proxify-learning-paths. Keep history linear. After push, confirm the new commit SHA(s), that Decision trailers are intact, and give a short usage example of path generate. Do not store the token.

## Coordinator's replies (verbatim)

> On it. I'm adding `path generate` and `path show`, with paths saved as numbered versions outside the repo, plus a D7 worklog entry and tests. It'll be committed locally only, waiting for your token.

> Learning paths are done and committed locally, but not pushed. There are 6 new commits on `main`, all with a `Decision: D7` trailer: `3f5d301`, `c10942a`, `1b9735c`, `0336a7a`, `4db9085`, and the latest, `a7c24d3`. All 33 tests pass, 7 of them new.
>
> Here it is with JavaScript at level 4 and the goal "Ship a Next.js storefront with Jest":
> ```
> $ npm start -- path generate
> Generated learning path v1
>   1. Node.js  [todo]  6 hours  (~1.5 days at 4 h/day)
>      Resource: https://nodejs.org/docs/latest/api/
>   2. Next.js  [todo]  4 hours  (~1 day at 4 h/day)
>      Resource: https://nextjs.org/docs
>   3. Jest  [todo]  6 hours  (~1.5 days at 4 h/day)
>      Resource: https://jestjs.io/docs/getting-started
> Total: 16 hours  (~4 days at 4 h/day)  (3 steps)
>
> $ npm start -- path list
>   v1  ...  3 steps, 16 hours
>   v2  ...  3 steps, 16 hours  (no changes from v1)
> ```
> Each step also gets a short description and a `todo` status, ready for progress tracking. `path show` prints the latest version, and `path show --version 1` shows an older one. `path generate` takes the same override flags as `gap`.
>
> Paths are saved as `~/.learning-paths/paths/path-v<N>.json`. Running generate again always creates a new version, keeps the old ones, and notes when nothing changed.
>
> Effort starts from the skill's depth in the graph: 16 hours for a root skill, 10 one level down, and 8 deeper. If your profile has a level for that skill or a closer prerequisite, the hours shrink by 15% per level above 1, never below 4 hours. Days assume 4 hours a day. Resource links are filled in only for well-known official docs; the rest are left empty for the agent feature to fill.
>
> Send a new token whenever you're ready and I'll push these 6 commits as they are.

Push replies:

> Pushing the 6 learning-path commits now.

> The 6 learning-path commits are pushed, and [proxify-learning-paths](https://github.com/IDproIT/proxify-learning-paths) `main` is now at `a7c24d3`. They went straight on top of `920e290`, with no force and no merge commits, so history stays linear. The new commits are `3f5d301`, `c10942a`, `1b9735c`, `0336a7a`, `4db9085` and `a7c24d3`, and each still has its `Decision: D7` trailer.
>
> Here's `path generate` in use:
> ```
> npm start -- profile add JavaScript --level 4
> npm start -- profile set-goal Ship a Next.js storefront with Jest
> npm start -- path generate
> # Generated learning path v1
> #   1. Node.js  [todo]  6 hours  (~1.5 days at 4 h/day)
> #   2. Next.js  [todo]  4 hours  (~1 day at 4 h/day)
> #   3. Jest     [todo]  6 hours  (~1.5 days at 4 h/day)
> # Total: 16 hours  (~4 days at 4 h/day)  (3 steps)
>
> npm start -- path list               # every saved version
> npm start -- path show --version 1   # an older version
> ```
>
> The token wasn't saved anywhere. Since it was posted in chat, I'd revoke it on GitHub.

## Coding agent's work (condensed, from the repo and work log)

Source: work log entry D7, commit history, coordinator's reports. The first-hand build session was not readable.

- **Design.** `path generate` reuses the same gap resolution as `gap`, so it accepts the same override flags. Each missing skill becomes a `todo` step with hours, days at 4 hours a day, a short description, the target it serves, and a resource slot.
- **Options weighed (work log).** Overwrite one path file versus versioned files under the profile home directory; hand-tuned hours versus a depth+level rule; guessed URLs versus only known official docs.
- **Choice and why.** Versioned files (`paths/path-v<N>.json`, written atomically, never overwriting an older version), so earlier paths survive a profile change. Effort is a transparent rule needing no extra data in `skills.json`. Resource slots are filled only from a small explicit list of official docs; unknown ones stay empty, because the log says an empty slot is safer than an invented URL. Stated trade-off: hours are a rough heuristic.
- **Effort rule.** Base 16 / 10 / 8 hours by graph depth, reduced when a closer ancestor (or the skill itself) has a profile level, with a floor of 4 hours.
- **Who decided what.** Work log: "I specified the commands, versioning, effort rules and resource constraint; the agent implemented them and drafted this entry."
- **Tests.** 7 new tests (generation, effort rules, versioning). Suite total reported: 33, all passing.
- **Later note in the work log.** "Versioned files made progress carry-over straightforward. The depth+level rule was too flat for some heavyweight skills." That observation led to D11 in the polish phase.

## Commits (Chisinau time, Dec 5)

| Commit | Time | Subject | Trailer |
|---|---|---|---|
| 3f5d301 | 23:39 | Log D7: versioned learning paths with deterministic effort estimates | D7 |
| c10942a | 23:40 | Add deterministic effort estimates and official-docs resource slots | D7 |
| 1b9735c | 23:40 | Add versioned learning-path storage under the profile home directory | D7 |
| 0336a7a | 23:40 | Add path generate, show and list commands and document them | D7 |
| 4db9085 | 23:41 | Add tests for path generation, effort rules and versioning | D7 |
| a7c24d3 | 23:41 | Fill in commit hashes for D7 in the worklog | D7 |

## Push

Per the coordinator's report: after Iurie supplied a token for this one push, `main` fast-forwarded from `920e290` to `a7c24d3`. No force, no merge commits, all six trailers intact, token not saved. The token is redacted above.
