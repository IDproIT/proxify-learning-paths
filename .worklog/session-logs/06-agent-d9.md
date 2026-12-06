# Phase 6: Agent feature (D9)

Decision: D9, an optional LLM agent with strict validation and a deterministic fallback.

## Iurie's instructions (verbatim)

> Continue the Proxify learning-paths CLI (https://github.com/IDproIT/proxify-learning-paths).
>
> Implement Core capability 5: Agent feature.
>
> Requirements (must be demonstrable on video and scored on quality + failure handling):
> - Use an LLM (read API key from environment variable, e.g. OPENAI_API_KEY or GROK_API_KEY; never hardcode or commit secrets).
> - The agent must do real work that changes the experience. Good options (pick one or two, keep it focused):
>   1. Turn free-text goal into structured target skills (better than the current deterministic mapper).
>   2. Generate a short personalized reason / learning tip for each path step.
>   3. Suggest skill-level adjustments or missing skills from a short user description.
> - If the LLM call fails (network, invalid key, rate limit, timeout), fall back gracefully to the non-agent behavior and clearly tell the user.
> - Add a test that forces the failure path (mock or invalid key).
> - Add D9 worklog entry explaining the agent design, the chosen LLM role, and the failure strategy.
> - Commit with Decision: D9 trailer. Keep history linear.
> - Update README (mention the env var and the agent behavior).
> - Keep zero runtime dependencies if possible (use native fetch); otherwise justify a single small dependency.
>
> Commit locally first. Do not push until I provide a new token. Report the local commit SHA(s), how to set the env var, and a short usage example (success + failure) when done.

(The push for this phase happened together with phase 7. See `07-anthropic-d9b.md`.)

## Coordinator's replies (verbatim)

> On it. I'll build the agent feature with two jobs: turning a free-text goal into target skills, and writing a short personal tip for each path step. Both read the API key from an environment variable and fall back to the current behavior, with a clear message, if the LLM call fails. I'll commit it locally with D9 and wait for your token before pushing.

> The agent feature is done and committed locally, but not pushed. That's 12 commits on `main`, all with a `Decision: D9` trailer, running from `46427db` to the latest, `30704e4`. All 59 tests pass without any network access, there are still no runtime dependencies, and a secret scan found no keys in the files or the commits.
>
> The agent does two things:
> - **Goal mapping:** it turns a free-text goal into target skills for `gap` and `path generate`. Any skill name the model invents is dropped with a warning.
> - **Step tips:** it writes a short personal tip for each step in `path generate`. It isn't allowed to add links, so the resource links stay the fixed official-docs ones.
>
> Each saved path records whether the agent was used.
>
> To turn it on:
> ```
> export LP_LLM_API_KEY=...     # or OPENAI_API_KEY, XAI_API_KEY, GROK_API_KEY
> export LP_LLM_MODEL=...       # optional
> export LP_LLM_BASE_URL=...    # optional
> # off: --no-agent per command, or LP_AGENT=off
> ```
> An xAI or Grok key goes to `https://api.x.ai/v1`. Anything else goes to `https://api.openai.com/v1`. The default models are `gpt-5.4-mini` and `grok-4.7`, so check those match what your account can use, or set `LP_LLM_MODEL`.

> I don't have a real API key, so the success example below runs against a local mock server, `npm run demo:mock`, and the output says it's a mock. With a goal of "Build an online shop and a mobile app":
> ```
> $ LP_LLM_API_KEY=mock-key LP_LLM_BASE_URL=http://127.0.0.1:18794/v1 npm start -- gap
> Targets: Next.js, PostgreSQL, React Native, Mobile  (from goal via agent)
> Missing skills, in learning order:
>   1. Node.js  2. Next.js  3. SQL  4. PostgreSQL  5. React Native  6. Mobile
> ```
> The built-in matcher alone only finds `Mobile` for that goal, which makes a good before-and-after for your video.
>
> When the agent fails:
> ```
> $ npm start -- gap        # no key
> Agent unavailable (no API key set, see LP_LLM_API_KEY): using built-in goal matching.
> Targets: Mobile           # exit code 0
>
> $ LP_LLM_API_KEY=wrong-key ... npm start -- gap
> Agent unavailable (invalid or unauthorized API key, HTTP 401): using built-in goal matching.
> ```
> A timeout, rate limit, server error, network error or bad reply also prints one line and falls back, with exit code 0. Network errors, rate limits and server errors get one retry first. The mock can fake each of these failures for a demo with `--mode 401|429|500|timeout|malformed|unknown-skills`.
>
> I also sent one request each to OpenAI and xAI with a fake key. xAI returns HTTP 400 for a bad key rather than 401, so that case is handled too. Send a new token whenever you're ready and I'll push these 12 commits as they are.

## Coding agent's work (condensed, from the repo and work log)

Source: work log entry D9, commit messages and diffs, coordinator's reports. The first-hand build session was not readable.

- **Roles chosen.** Two of the three suggested options: (1) free-text goal to target skills, (2) a personalised tip per path step. Reason in the log: goal mapping is where the deterministic matcher is weakest, and tips are where personalisation is visible.
- **Options weighed (work log).** LLM for goals only; tips only; both; a vendor SDK versus native `fetch`; trusting the JSON versus validating against `skills.json`; failing the command versus falling back.
- **Design choices.**
  - Native `fetch`, no SDK, so runtime dependencies stay at zero.
  - OpenAI-compatible `POST {base}/chat/completions`, 15 second timeout, one retry on 429, 5xx or network errors, `response_format: json_object` (dropped once if the server rejects it).
  - Goal mapping: the model gets the goal and the list of valid skill names and returns targets plus a rationale. Names are validated against the graph: unknown names are dropped, the rest canonicalised. A non-empty valid result is preferred over the deterministic matcher, which is the fallback and is not merged in.
  - Tips: stored as `tip: {text, source: "agent"}`; tips containing URLs are discarded, so the built-in official-docs links stay untouched.
  - Configuration by environment variables only (`LP_LLM_API_KEY`, then `OPENAI_API_KEY`, `XAI_API_KEY`, `GROK_API_KEY`; plus base URL, model, timeout, and `--no-agent` / `LP_AGENT=off`). Keys are never printed or stored.
  - Failure strategy: any failure prints a one-line notice on stderr, falls back to the built-in behaviour, and exits 0.
  - A clearly labelled local mock server (`npm run demo:mock`) serves tests and the key-free demo.
- **Stated trade-offs (work log).** Goal text, skill names, levels and years are sent to the configured provider; model output can vary between runs.
- **Who decided what.** Work log: "I specified the two roles, env vars, failure strategy and tests; the agent implemented them, checked base URLs and default models against official docs, and drafted this entry."
- **Commit sequence.** Work log entry first (`46427db`), then the client, the mock server, the saved-path agent record, the agent session with validation, the gap-resolution change, test isolation from LLM environment variables, CLI wiring, agent tests, a wording/port tidy, and the 400 fix.
- **Problems hit and how they were resolved.**
  - *Tests must never reach a provider.* Commit `ffb4e26` isolates the CLI tests from LLM environment variables, so tests never reach a provider (commit message wording).
  - *Busy demo port.* Commit `c552ad1` makes the mock report a busy port clearly, and tidies the failure notice wording.
  - *xAI returns HTTP 400 for a bad key, not 401.* Found when the coordinator sent one request each to OpenAI and xAI with a fake key (not a real key; the report says no real key was available). Commit `83b8073` treats an invalid-key reply carried in a 400 as an authentication failure, with a test.
- **Tests.** Agent tests cover mock success, forced failures, validation and the deterministic fallback. Suite total reported: 59 tests, all passing, no network. Reported checks: no runtime dependencies; a secret scan of files and commits found no keys.
- **Honest limit, stated by the coordinator.** No real API key was available, so the success path was demonstrated against the mock only, and the output says so.

## Commits (Chisinau time, Dec 6)

| Commit | Time | Subject | Trailer |
|---|---|---|---|
| 46427db | 00:28 | Log D9: optional LLM agent with strict validation and a deterministic fallback | D9 |
| de9cb39 | 00:28 | Add OpenAI-compatible LLM client on native fetch with timeout, retry and typed failures | D9 |
| e9fc93e | 00:29 | Add clearly labelled mock LLM server and demo:mock script for key-free demos and tests | D9 |
| 6aa0187 | 00:29 | Store the agent record and per-step agent tips in saved paths | D9 |
| 9768545 | 00:29 | Add agent session: goal mapping and step tips with strict validation and fallback | D9 |
| df3116e | 00:30 | Prefer validated agent targets over the deterministic goal matcher in gap resolution | D9 |
| ffb4e26 | 00:30 | Isolate CLI tests from LLM environment variables so tests never reach a provider | D9 |
| 8a2a9f1 | 00:30 | Wire the agent into gap and path generate with --no-agent and document it | D9 |
| 0c33478 | 00:32 | Add agent tests: mock success, forced failures, validation and deterministic fallback | D9 |
| c552ad1 | 00:32 | Tidy agent failure notice wording and report a busy demo port clearly | D9 |
| 83b8073 | 00:33 | Treat an invalid key reported as HTTP 400 (xAI) as an auth failure | D9 |
| 30704e4 | 00:33 | Fill in commit hashes for D9 in the worklog | D9 |

## Push

These 12 commits were held locally and pushed together with phase 7 (see next file).
