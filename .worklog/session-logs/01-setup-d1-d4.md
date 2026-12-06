# Phase 1: Setup (D1 to D4)

Decisions: D1 stack, D2 interface, D3 tooling, D4 data model.

## Iurie's instructions

Not reproduced. Iurie's opening message for the challenge, and the exchange around setup, are older than the part of the conversation this export could read. Nothing is invented here to fill the gap. What follows is taken from the repository, which does record this phase.

## Coordinator's replies

Not available for this phase (same reason as above). The first reply in the readable conversation is in phase 2.

## Coding agent's work (condensed, from the repo and work log)

Source: the work log entries D1 to D4 and the commit history. Both were written by the coding agent in the same commits as the code.

- **D1, stack.** TypeScript (Node.js) was chosen over PHP. Work log reasoning: best agent ecosystem, native JSON for `skills.json`, a realistic chance of polished cores in the timebox. Stated trade-off: less "far" than other stacks. The starter kit was copied in and the full skill graph replaced a partial `skills.json`.
- **D2, interface.** A command-line tool, with a thin command layer over library functions. Reason: one terminal recording can show all five cores in a 3-minute video. Work log: "The agent proposed the CLI shape and subcommands; I confirmed the choice."
- **D3, tooling.** ESM (`"type": "module"`, `NodeNext`), strict tsconfig, `tsc` to build, `tsx` for the dev script, `node:test`, and `parseArgs` instead of a CLI framework. Dev dependencies only (typescript, tsx and the Node type definitions). Runtime dependencies: none. Options weighed: ts-node + Jest, a bundler + Vitest, commander/yargs.
- **D4, data model.** `parent_id` is read as the prerequisite edge. The loader validates on load (unique ids and names, known parents, no cycles). Missing skills are the unknown skill plus its unknown ancestors, root-first. Stated trade-off: one parent per skill is a simplification.
- Built in this phase: a typed loader with runtime validation, a `SkillGraph` (indexed forest with cycle and parent checks), a gap-analysis skeleton and a tree renderer, a CLI entry point with `tree` and `gap` commands, a `node:test` suite for loading, validation and gap ordering, and a README section on running the CLI.
- Last commit of the phase filled the commit hashes into the work log (the log is written first; hashes are added in a follow-up commit with the same trailer).

Test counts for this phase are not recorded in anything this export could read, so none are claimed.

## Commits (all times Chisinau time, Dec 5; from git history)

| Commit | Time | Subject | Decision trailer |
|---|---|---|---|
| 98fd3f2 | 22:14 | Initial commit (starter, no trailer) | none |
| 268e319 | 22:15 | Initial setup: copy starter kit and D1 stack decision | D1 |
| 7f072a9 | 22:15 | Add skills.json skill graph from starter kit | D1 |
| 328e38f | 22:16 | Log D2-D4: CLI interface, tooling and data-model decisions | D2, D3, D4 |
| afa4fb1 | 22:17 | Replace partial skills.json with the full starter skill graph | D4 |
| 972f84b | 22:17 | Scaffold strict TypeScript ESM project with build, start and dev scripts | D3 |
| abc6089 | 22:17 | Add typed skills.json loader with runtime validation | D4 |
| 3d079fc | 22:17 | Add SkillGraph: indexed prerequisite forest with cycle and parent checks | D4 |
| ae6d3d5 | 22:17 | Add gap analysis skeleton and skill tree renderer | D4 |
| 19fb00f | 22:17 | Add CLI entry point with tree and gap commands | D2 |
| 42203d8 | 22:17 | Add node:test suite for loading, validation and gap ordering | D3 |
| a483d29 | 22:17 | Document how to run the CLI | D2 |
| e8a7fb2 | 22:31 | Fill in commit hashes for D1-D4 in the worklog | D1, D2, D3, D4 |

Note: the commit timestamps show the setup code landing within a couple of minutes. That is what git records; the export does not explain it further.

## Push

The push for this phase is not in the readable conversation. What is visible is that the next push (phase 2) moved `main` from `e8a7fb2`, so the setup commits were already on GitHub by then.
