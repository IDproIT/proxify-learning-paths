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
* **Commits:** (will fill after push)
* **Looking back:** 

---
