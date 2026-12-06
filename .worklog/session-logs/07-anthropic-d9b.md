# Phase 7: Native Anthropic (Claude) support (D9b) and the push of phases 6 and 7

Decision: D9b, native Anthropic Messages API (a follow-on to D9).

## Iurie's instructions (verbatim)

> Continue the Proxify learning-paths CLI. The agent feature (Core 5) is already implemented locally in 12 commits (latest 30704e4) with OpenAI-compatible support.
>
> Add native Anthropic (Claude) support before we push:
>
> Requirements:
> - Detect Anthropic via ANTHROPIC_API_KEY or LP_LLM_PROVIDER=anthropic (or LP_LLM_BASE_URL pointing at api.anthropic.com).
> - Use Anthropic's native Messages API (https://api.anthropic.com/v1/messages) with native fetch.
> - Support the same two jobs: free-text goal → target skills, and personalized tip per path step.
> - Same graceful fallback on any failure (clear message, continue with built-in behavior, exit 0).
> - Add or extend tests for the Anthropic path and failure cases.
> - Update README and add a short note in the D9 worklog entry (or a small D9b if cleaner).
> - Keep zero runtime dependencies.
> - Commit locally with Decision trailer(s). Keep history linear. Do not push yet.
>
> Report the new local commit SHA(s) and a short usage example for Claude when done.

Push instruction (token redacted):

> New GitHub token for the final agent-feature + Anthropic push:
>
> [REDACTED_TOKEN]
>
> Use it only for this push. Push all 18 local commits (agent feature D9 + Anthropic D9b) to main on https://github.com/IDproIT/proxify-learning-paths. Keep history linear. After push, confirm the new tip SHA, that Decision trailers are intact, and give a one-line confirmation that all five core capabilities are now in the repo. Do not store the token.

## Coordinator's replies (verbatim)

> On it. I'll add native Claude support through Anthropic's Messages API, with the same two jobs, the same fallback, tests, README and worklog updates. It'll be committed locally with nothing pushed.

> Claude support is done and committed locally, but not pushed. It added 6 commits, each with a `Decision: D9b` trailer: `d0ad4aa`, `21b8c50`, `9c8adf3`, `e6eb0f3`, `ea1191f`, and the latest, `dfa005a`. Local `main` is now 18 commits ahead of GitHub, all 63 tests pass, there are still no runtime dependencies, and the secret scan came back clean.
>
> It calls Anthropic's own Messages API directly with `fetch`, sending your key in the `x-api-key` header. It does the same two jobs (goal mapping and step tips), runs through the same checks, and falls back the same way. Error notices now say which provider failed, and Anthropic's "overloaded" error (HTTP 529) gets a retry like other server errors.
>
> To set it up for Claude:
> ```
> export LP_LLM_PROVIDER=anthropic
> export ANTHROPIC_API_KEY=...          # or LP_LLM_API_KEY
> export LP_LLM_MODEL=claude-haiku-5-5  # optional, this is the default
> npm start -- path generate
> ```
> If more than one key is set, `LP_LLM_PROVIDER` decides. Without it, the order is `LP_LLM_API_KEY` (treated as OpenAI-compatible), then OpenAI, Anthropic, xAI, and Grok. Your Claude-only setup gets picked up automatically, but setting `LP_LLM_PROVIDER=anthropic` makes it explicit.
>
> To demo it without a key, run `npm run demo:mock -- --provider anthropic` in one terminal. Then point the CLI at it with `LP_LLM_BASE_URL=http://127.0.0.1:8787/v1` and `ANTHROPIC_API_KEY=mock-key`. With the goal "Build an online shop and a mobile app", it returns Next.js, PostgreSQL, React Native and Mobile, and the output says it's a mock. With a wrong key, it prints `Agent unavailable (anthropic: invalid or unauthorized API key, HTTP 401): using built-in goal matching.`, falls back to only `Mobile`, and exits with code 0. I also sent one request to the real Anthropic API with a fake key, and it got the same 401 error format the code expects.
>
> Send a new token whenever you're ready, and I'll push all 18 commits as they are.

Push replies:

> Pushing all 18 commits now.

> I pushed all 18 commits, and `main` on [proxify-learning-paths](https://github.com/IDproIT/proxify-learning-paths) is now at `dfa005a`. History stays linear: it went straight on from `4f8c36c` with no merge commits and no force push. Every new commit still has its trailer, with 12 tagged `Decision: D9` and 6 tagged `Decision: D9b`.
>
> All five core capabilities are now in the repo: skill profile, gap analysis, learning path, progress check, and the agent feature with OpenAI, xAI and Claude support.
>
> The token isn't saved anywhere on my computer or in the repo, and I'd revoke it on GitHub since it was posted in chat.

## Coding agent's work (condensed, from the repo and work log)

Source: work log entry D9b, commit messages, coordinator's reports. The first-hand build session was not readable.

- **Options weighed (work log).** Treat Anthropic as another OpenAI-compatible base URL; call `POST /v1/messages` with native `fetch`; add the official SDK. The SDK was rejected because of the zero-runtime-dependency rule.
- **Choice.** A provider abstraction behind the same agent session, so goal mapping, tips, validation and fallback are shared. Detection order, first match wins: `LP_LLM_PROVIDER`; otherwise the host in `LP_LLM_BASE_URL` (Anthropic host, xAI host, or otherwise OpenAI-compatible); otherwise whichever keys are set, in a fixed precedence. `LP_LLM_API_KEY` then overrides the provider's own key.
- **Anthropic specifics (commit message and work log).** `POST /v1/messages`; the key goes in the `x-api-key` header together with an `anthropic-version` header and no `Authorization` header; JSON output is requested through the system prompt and a `{` prefill rather than `response_format`; HTTP 529 is retried like a 5xx; failure notices name the provider; the key is never printed. Default model `claude-haiku-5-5`, overridable with `LP_LLM_MODEL`.
- **Why (work log).** Sending only `x-api-key` matches Anthropic's native key flow and lets the tests assert that no `Authorization` header is sent. Stated trade-off: a custom base URL that is not the Anthropic host needs `LP_LLM_PROVIDER=anthropic`.
- **Checks against official pages.** Work log: "the agent checked the official pages, implemented the client and drafted this entry."
- **Mock.** The local mock gained an Anthropic-shaped `/v1/messages` endpoint and a `--provider` flag so the extra path is testable and demonstrable without a key.
- **Tests.** Anthropic success, provider precedence and forced fallbacks. Suite total reported: 63, all passing. Reported checks: no runtime dependencies, secret scan clean.
- **Real-API check.** The coordinator sent one request to the real Anthropic API with a fake key and saw the 401 error shape the code expects. No real key was used.
- **Who decided what.** Work log: "I specified native Messages API support, detection, failure handling, tests and docs".

## Commits (Chisinau time, Dec 6)

| Commit | Time | Subject | Trailer |
|---|---|---|---|
| d0ad4aa | 00:59 | Log planned native Anthropic support in the worklog | D9b |
| 21b8c50 | 00:59 | Add a provider abstraction and a native Anthropic Messages client | D9b |
| 9c8adf3 | 00:59 | Serve an Anthropic-shaped /v1/messages mock and a --provider demo flag | D9b |
| e6eb0f3 | 00:59 | Test Anthropic success, provider precedence and forced fallbacks | D9b |
| ea1191f | 00:59 | Document Claude env vars, detection precedence and the Anthropic mock | D9b |
| dfa005a | 01:00 | Fill in commit hashes for D9b in the worklog | D9b |

## Push

Per the coordinator's report: after Iurie supplied a token for this one push, all 18 local commits (12 for D9, 6 for D9b) went to `main` together. It fast-forwarded from `4f8c36c` to `dfa005a`. No force, no merge commits, every trailer intact, token not saved. The token is redacted above.
