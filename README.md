# Proxify Learning Paths

Learning path service for the Proxify "Go beyond your stack" hackathon.

**Stack:** TypeScript (Node.js)

## Core capabilities

- Skill profile
- Gap analysis (from skills.json)
- Learning path
- Progress check
- Agent feature

## Running locally

Requires Node.js 20+ (built and tested on Node 24).

```bash
npm ci
npm run build

# skill tree (prerequisite graph); parent -> child means "learn parent first"
npm start -- tree
npm start -- tree --from JavaScript

# gap analysis: uses the profile by default (known skills + goal).
# --known replaces profile skills; --target replaces the goal mapping.
# --add / --remove adjust the known set for this run and do not write the profile.
npm start -- gap
npm start -- gap --add Jest --remove TypeScript
npm start -- gap --known JavaScript --target "Next.js,Jest"
npm start -- gap --no-profile --target "Next.js"

# learning path: turns the gap into versioned steps with effort estimates.
# Saved as ~/.learning-paths/paths/path-v<N>.json (or $LEARNING_PATHS_HOME/paths/).
# Regenerating writes vN+1 and keeps older versions.
npm start -- path generate
npm start -- path show
npm start -- path show --version 1
npm start -- path list
npm start -- path generate --known JavaScript --target "Next.js,Jest"

# progress: mark steps done on the latest path (or --version N), then check what's next
npm start -- progress done 1
npm start -- progress done 1 --percent 50
npm start -- progress done "Node.js"
npm start -- progress note 1 "finished the intro"
npm start -- progress status
npm start -- progress show --version 1
npm start -- progress undo 1

# skill profile (stored at ~/.learning-paths/profile.json;
# set LEARNING_PATHS_HOME to use a different directory)
npm start -- profile init
npm start -- profile add TypeScript --level 3 --years 2
npm start -- profile add "React Native" --level 2
npm start -- profile set-goal "Ship a Next.js storefront"
npm start -- profile show
npm start -- profile remove TypeScript
npm start -- profile init --force   # overwrite an existing profile

# dev mode without building, and tests
npm run dev -- gap --target TypeScript
npm test
```

Skills can be given by name (case-insensitive) or id and are stored under
their canonical name. `skills.json` is the starter-kit skill graph;
`parent_id` is treated as the prerequisite skill. The profile lives outside
the repository and is never committed.

`gap` with no flags reads known skills from the profile and maps the profile
goal to targets. Mapping is deterministic: it looks for skill names, common
aliases (`ts`, `nextjs`, `node`, `react`, `dotnet`, and others) and
punctuation variants, using word boundaries so `C#`, `Node.js` and `Next.js`
match, while `Java` does not match inside `JavaScript`. It will not interpret
a goal that only describes a role or stack in prose. If nothing matches, pass
`--target` or put skill names in the goal with `profile set-goal`. The later
agent feature can do a richer mapping. Missing skills are listed root-first
along the `parent_id` chain. Knowing a skill counts as knowing its
prerequisites, unless `--remove` drops a skill for that run.

`path generate` uses the same inputs as `gap` and writes a new versioned file
under `$LEARNING_PATHS_HOME/paths/` (default `~/.learning-paths/paths/`).
Older versions are never overwritten. Each step is a missing skill with a
status of `todo`, a short description, the targets it serves, and an effort
estimate: 16 hours for a root skill, 10 hours at depth 1, 8 hours deeper in
the graph. A few heavyweight skills (for example Kubernetes, Machine
Learning, major cloud platforms) then get a documented multiplier in
`effort.ts` before any level reduction. If you already have a profile level
on that skill or a closer ancestor, the estimate is reduced by 15% per level
above 1 (level 5 keeps 40%), with a floor of 4 hours. Days are shown at 4
hours per day. A resource slot is filled only when we have a known
official-docs URL; otherwise it is left empty. `path show` prints the latest version
(`--version N` selects an older one). `path list` summarises saved versions.
If a regenerate produces the same steps as the latest path, the new file
notes that nothing changed.

`progress done` and `progress undo` take a step number or a skill name
(case-insensitive) and default to the latest path, or `--version N`. They
update that version's `path-v<N>.json` atomically. `progress done 1` marks
the step fully done (`status` and `completedAt`). `progress done 1 --percent
50` stores 50% complete (still `todo` until 100). `progress note 1 "text"`
appends a timestamped note. `progress undo` clears done/percent but keeps
notes. Older versions are left alone unless you point a progress command at
them. Marking an already-done step, or the same percent again, is a no-op.
`progress status` (also `progress show`) lists done steps, the next step
whose path prerequisites are fully done, remaining steps (with any percent
and notes), remaining effort weighted by percent complete, and overall
percent (by fully done steps, and by hours including partial work).

Completing a step does not add it to the profile, and `gap` / `path generate`
still take known skills from the profile (or `--known`). When you generate a
new path after a profile or goal change, done status, percent complete and
notes from the latest previous version are copied onto the new one when the
skill id is still present, including `completedAt`. Skills with progress that
no longer appear are reported as dropped, and the older file is not
modified. Add the skill to your profile if you want later gap analysis to
treat it as already known.

## Agent (optional LLM)

The agent does two jobs, and everything still works without it.

1. **Goal to target skills.** `gap` and `path generate` send the goal text and the
   list of valid skill names to an LLM, which must reply with JSON
   (`{targets, rationale}`). The reply is checked against `skills.json`: unknown
   names are dropped with a warning, duplicates removed, canonical names used.
   When at least one valid skill comes back, the agent result is used instead of
   the built-in matcher (they are not merged). `--target` always wins and skips
   the agent.
2. **A tip per step.** `path generate` adds a short personalised tip to each step,
   based on your profile levels, years and goal. Tips are stored as
   `tip: {text, source: "agent"}`. Tips that contain links are discarded, and the
   documentation links stay the built-in ones: the model never supplies URLs.

Each saved path records `agent: {used, model, error?}`, and `path show` prints it.

### Configure

Set an API key in your shell. Never put it in the repo or in the profile.

OpenAI or xAI (OpenAI-compatible `/chat/completions`):

```bash
export LP_LLM_API_KEY=...        # or OPENAI_API_KEY / XAI_API_KEY / GROK_API_KEY
# optional:
export LP_LLM_PROVIDER=xai       # or openai; see precedence below
export LP_LLM_BASE_URL=https://api.x.ai/v1
export LP_LLM_MODEL=grok-4.7
export LP_LLM_TIMEOUT_MS=15000
```

Claude (native Anthropic Messages API):

```bash
export LP_LLM_PROVIDER=anthropic
export ANTHROPIC_API_KEY=...     # or LP_LLM_API_KEY
# optional:
export LP_LLM_MODEL=claude-haiku-5-5    # default; also e.g. claude-sonnet-5-5
export LP_LLM_TIMEOUT_MS=15000
```

| Variable | Meaning |
| --- | --- |
| `LP_LLM_PROVIDER` | `anthropic`, `openai` or `xai`. When set, this chooses the API. |
| `LP_LLM_API_KEY` | Generic API key. If set, it is used for whichever provider was chosen. |
| `ANTHROPIC_API_KEY` | Anthropic Developer API key, used when the provider is `anthropic` and `LP_LLM_API_KEY` is unset. |
| `OPENAI_API_KEY` | OpenAI key, used when the provider is `openai` and `LP_LLM_API_KEY` is unset. |
| `XAI_API_KEY` / `GROK_API_KEY` | xAI keys, used when the provider is `xai` and `LP_LLM_API_KEY` is unset. |
| `LP_LLM_BASE_URL` | Override the API base. Defaults: OpenAI `https://api.openai.com/v1`, xAI `https://api.x.ai/v1`, Anthropic `https://api.anthropic.com/v1`. |
| `LP_LLM_MODEL` | Model name. Defaults: `gpt-5.4-mini` (OpenAI), `grok-4.7` (xAI), `claude-haiku-5-5` (Anthropic). |
| `LP_LLM_TIMEOUT_MS` | Per-request timeout, default 15000. |
| `LP_AGENT=off` | Disable the agent. `--no-agent` does the same for one command. |

Provider detection (first match):

1. `LP_LLM_PROVIDER` if set (`anthropic`, `openai` or `xai`).
2. Else the host of `LP_LLM_BASE_URL`: `api.anthropic.com` → anthropic, `api.x.ai` → xai, any other host → OpenAI-compatible.
3. Else infer from keys. If several vendor keys are set, this order is used: `LP_LLM_API_KEY` (treated as OpenAI-compatible) > `OPENAI_API_KEY` > `ANTHROPIC_API_KEY` > `XAI_API_KEY` > `GROK_API_KEY`.

So `OPENAI_API_KEY` and `ANTHROPIC_API_KEY` together, with no `LP_LLM_PROVIDER`, talk to OpenAI. To use Claude in that situation, set `LP_LLM_PROVIDER=anthropic`. A localhost or other custom base URL is treated as OpenAI-compatible unless you also set `LP_LLM_PROVIDER` (needed for the Anthropic mock). Once the provider is known, `LP_LLM_API_KEY` overrides that provider's own key.

Anthropic uses the native Messages API (`POST /v1/messages`) with headers `x-api-key`, `anthropic-version: 2026-10-21` and `content-type: application/json`. There is no JSON `response_format`; the client asks for JSON in the system prompt and prefills the assistant turn with `{`. The default model `claude-haiku-5-5` comes from Anthropic's models overview (classification, extraction, routing); `LP_LLM_MODEL` overrides it.

What is sent: the goal text, skill names, and your profile skills with levels and
years. Nothing else, and the key is never printed or stored.

### When the agent fails

A missing key, network error, invalid key (401/403), rate limit (429), timeout,
5xx, Anthropic 529 (overloaded), malformed JSON or a reply with no valid skills
never stops the command. The built-in behaviour runs, a one-line notice that
names the provider goes to stderr, and the exit code stays 0:

```
Agent unavailable (anthropic: timeout after 15s): using built-in goal matching.
Agent unavailable (openai: invalid or unauthorized API key, HTTP 401): using built-in step descriptions.
```

Requests retry once on 429, 5xx, 529 and network errors (not on timeouts). The saved
path then shows `Agent: not used (<reason>)`.

### Demo without a key (mock)

`npm run demo:mock` starts a **mock** server on `127.0.0.1:8787`. It is not a
language model: it answers from a few keyword rules and templates, and labels
its output `MOCK`. It is for tests and screen recordings. It serves both
OpenAI-compatible `/v1/chat/completions` and Anthropic-shaped `/v1/messages`.

```bash
# terminal 1 (OpenAI-compatible mock)
npm run demo:mock                 # add: -- --mode 401|429|500|529|timeout|malformed|unknown-skills

# terminal 2
export LP_LLM_API_KEY=mock-key
export LP_LLM_BASE_URL=http://127.0.0.1:8787/v1
npm start -- profile set-goal "Build an online shop and a mobile app"
npm start -- path generate
```

Claude against the same mock:

```bash
# terminal 1
npm run demo:mock -- --provider anthropic

# terminal 2
export LP_LLM_PROVIDER=anthropic
export ANTHROPIC_API_KEY=mock-key
export LP_LLM_BASE_URL=http://127.0.0.1:8787/v1
npm start -- path generate
```

Using a different key against the mock (for example `ANTHROPIC_API_KEY=wrong`) shows
the invalid-key fallback.

## Decisions

See `.worklog/README.md`
