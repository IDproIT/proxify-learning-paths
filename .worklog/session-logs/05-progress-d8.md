# Phase 5: Progress check (D8)

Decision: D8, progress is stored on the path version, and done steps carry over on regenerate.

## Iurie's instructions (verbatim)

> Continue the Proxify learning-paths CLI (https://github.com/IDproIT/proxify-learning-paths).
>
> Implement Core capability 4: Progress check.
>
> Requirements:
> - Commands: `progress status` (or `progress show`) and `progress done <stepNumber or skillName>`.
> - Work against the latest saved path (or a chosen version).
> - Mark steps as done, show what's completed, what's next, and remaining effort.
> - When the profile or goal changes and a new path is generated, keep previously finished steps where the skill still appears; re-plan the rest.
> - Persist progress with the path versions (outside the repo).
> - Add D8 worklog entry explaining the progress design and how path changes are handled.
> - Commit with Decision: D8 trailer. Keep history linear.
> - Update README and ensure tests pass. Add at least one test for marking progress and path-change handling.
>
> Commit locally first. Do not push until I provide a new token. Report the local commit SHA(s) and a short usage example when done.

Push instruction (token redacted):

> New GitHub token for the progress-check push:
>
> [REDACTED_TOKEN]
>
> Use it only for this push. Push your local progress-check commits (with Decision: D8) to main on https://github.com/IDproIT/proxify-learning-paths. Keep history linear. After push, confirm the new commit SHA(s), that Decision trailers are intact, and give a short usage example of progress status / progress done. Do not store the token.

## Coordinator's replies (verbatim)

> On it. I'm adding `progress status` and `progress done`, carrying finished steps over when a path is regenerated, with a D8 worklog entry and tests. I'll commit locally and wait for your token before pushing.

> Progress tracking is done and committed locally, but not pushed yet. There are 6 new commits on `main`, each with a `Decision: D8` trailer: `38ecb05`, `cf00722`, `4512f15`, `28b06e7`, `09e1625`, and the latest, `4f8c36c`. All 40 tests pass, including 7 new ones.
>
> Here's an example: Node.js and Jest are marked done, then the goal is narrowed to Next.js only.
> ```
> $ npm start -- progress done 1
> Marked step 1 (Node.js) as done.
> Complete: 1 of 3 steps (33%), 6 of 16 hours (38%)
> Next: 2. Next.js  [todo]  4 hours
> Remaining effort: 10 hours  (~2.5 days at 4 h/day)
>
> $ npm start -- progress done jest
> $ npm start -- profile set-goal "Ship a Next.js storefront"
> $ npm start -- path generate
> Generated learning path v2
> Carried over from v1 as done: Node.js
> Dropped (done in v1, no longer in this path): Jest
>
> $ npm start -- progress status
> Complete: 1 of 2 steps (50%), 6 of 10 hours (60%)
> Next: 2. Next.js
> ```
> You can mark a step by its number or its skill name, and `progress undo` reverses it. Progress is saved in the same `path-v<N>.json` file as the path, so an older version only changes if you pass `--version N`. "Next" means the first unfinished step whose prerequisites are already done.
>
> Finishing a step doesn't add that skill to your profile. The profile is still the only source for what you already know, and the README and D8 entry explain this.
>
> Send a new token whenever you're ready and I'll push these 6 commits as they are.

Push replies:

> Pushing the 6 progress-check commits now.

> I pushed the 6 progress-check commits, so `main` on [proxify-learning-paths](https://github.com/IDproIT/proxify-learning-paths) is now at `4f8c36c`. They went straight on top of `a7c24d3` without a force push or merge commits. The new commits are `38ecb05`, `cf00722`, `4512f15`, `28b06e7`, `09e1625` and `4f8c36c`, and each one still has its `Decision: D8` trailer.
>
> Here's how you'd use progress status and progress done:
> ```
> npm start -- path generate
> npm start -- progress done 1          # by step number
> npm start -- progress done jest       # or by skill name
> npm start -- progress status
> # Progress on learning path v1
> # Complete: 2 of 3 steps (67%), 12 of 16 hours (75%)
> # Next: 2. Next.js  [todo]  4 hours  (~1 day at 4 h/day)
> # Remaining effort: 4 hours  (~1 day at 4 h/day)
>
> npm start -- progress undo jest       # reverse a mark
> npm start -- progress status --version 1
> ```
>
> That leaves the agent feature, capability 5, as the last core piece. The token wasn't saved anywhere, and I'd revoke it on GitHub since it was posted in chat.

## Coding agent's work (condensed, from the repo and work log)

Source: work log entry D8, commit history, coordinator's reports. The first-hand build session was not readable.

- **Design.** `progress done`, `undo` and `status` update the chosen path file in place (latest by default, or `--version N`), atomically, writing `status` and `completedAt` onto the step. `path generate` still writes a new version. On regenerate, done steps from the latest previous version are copied onto matching skill ids (with their timestamp); done skills that no longer appear are reported as dropped.
- **Options weighed (work log).** A sidecar progress file versus writing status into `path-v<N>.json`; treating completed steps as "known" in gap analysis versus leaving "known" to the profile.
- **Choice and why.** Progress lives in the version file, so progress and plan stay together. Completing a step does not add it to the profile or to the gap's known set. Reason in the log: this avoids silently shrinking the plan after a mark-done and regenerate. Trade-off stated: the learner has to add a skill to the profile to have it treated as already known.
- **"Next" definition.** The first unfinished step whose prerequisites are already done.
- **Who decided what.** Work log: "I specified the commands, in-file storage, carry-over and the gap/profile choice; the agent implemented them and drafted this entry."
- **Tests.** 7 new tests: marking progress, undo, status, carry-over after a goal change (with a dropped skill reported), and errors for a missing path or unknown step. Suite total reported: 40, all passing.
- **Later note in the work log.** "Later partial progress should carry over the same way." This became D13.

## Commits (Chisinau time, Dec 5 to Dec 6)

| Commit | Time | Subject | Trailer |
|---|---|---|---|
| 38ecb05 | Dec 5, 23:58 | Log D8: progress is stored on the path version, with carry-over on regenerate | D8 |
| cf00722 | Dec 5, 23:59 | Store step progress on the path version and carry done skills into new versions | D8 |
| 4512f15 | Dec 5, 23:59 | Add progress status, done and undo helpers | D8 |
| 28b06e7 | Dec 6, 00:00 | Add progress status, done and undo commands and document them | D8 |
| 09e1625 | Dec 6, 00:00 | Add tests for marking progress, status and carry-over on regenerate | D8 |
| 4f8c36c | Dec 6, 00:00 | Fill in commit hashes for D8 in the worklog | D8 |

## Push

Per the coordinator's report: after Iurie supplied a token for this one push, `main` fast-forwarded from `a7c24d3` to `4f8c36c`. No force, no merge commits, all six trailers intact, token not saved. The token is redacted above.
