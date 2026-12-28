---
name: software-factory
description: Run or work in a bb software factory with the `bb factory` CLI. Use when the user asks to create a factory, start its Lead, assign a task to a planner, builder, QA, designer, reviewer or security agent, record a PR review verdict, mark a task blocked, or see the factory board; or when your own prompt says you are the Lead or a specialist of a factory.
---

# Software factory

A factory ties one bb project to one Tasks tracker project. Its **Lead** thread
coordinates ready tasks and assigns **specialists** (Planner, Builder, QA,
Designer). The Planner owns PRDs, architecture, acceptance criteria and task breakdown. Each specialist runs as the Lead's child thread, so the Lead is
notified when it finishes. PR reviewers use stuck-only parent notifications;
Factory reports their combined review round. The **Factory** page in the left navigation rail
shows the agents and a board with the columns Backlog, To do, In progress,
In review, Done and Blocked; cards show their pull request and its verdicts.

## Spec-Driven Alignment & Greenfield vs. Brownfield Onboarding

When starting or resuming a factory, the plugin inspects the project repository to detect whether it is **Greenfield** (new project) or **Brownfield** (existing codebase and commit history), or uses the explicit `--mode greenfield|brownfield` setting:

- **Living Repository Truth (`AGENTS.md`, `.specify/memory/constitution.md`, `docs/architecture.md`, `docs/roadmap.md`):** Task comments (`Factory plan: READY`) hold per-task execution plans, while the repository holds the living system truth. Scaffolding missing files with `bb factory init-specs APP` (or via the Factory page) ensures every agent (Lead, Planner, Builder, QA, Reviewers) shares one Constitution and architecture router without overwriting existing docs.
- **Greenfield Playbook:** The Lead confirms vision and constraints, scaffolds the Constitution and initial specs (`bb factory init-specs APP`), routes Milestone 1 architecture and task breakdown through the Planner, and waits for `Factory plan: READY` before spawning Builders.
- **Brownfield Playbook:** The Lead runs `bb factory status APP` and `bb factory doctor APP`, reads existing docs (`AGENTS.md`, `.specify/memory/constitution.md`, `docs/architecture.md`, `docs/roadmap.md`), reconciles any merged PRs or orphaned In-Progress tasks (`bb factory reconcile APP`), and gives the person a concise status and next-step brief before dispatching new work.
- **Spec-Bound Review Convergence:** Reviewers grade diffs against the task's `Factory plan: READY` acceptance criteria and `.specify/memory/constitution.md`. On re-review rounds (Round 2+), reviewers check only whether prior blocking findings were fixed and whether the new delta introduced regressions—never inventing new out-of-scope redesign requests.

## On-demand planning

Preserve the original request verbatim, its source message references and constraints
in a task before summarizing it. For new features, unclear acceptance criteria,
migrations, cross-cutting changes or a technical dispute, assign
`bb factory assign APP-12 --role plan`. A small, well-specified fix can skip planning.
The Planner defaults to Opus 5.5/high. Keep existing Lead settings unless the person
asks to change them.

The Planner reads the project checkout without editing code or git state. It saves
a complete Markdown PRD and plan as an agent task comment (scratch files belong
in thread storage). A ready comment starts with `Factory plan: READY` and includes
`## Problem and scope`, `## Acceptance criteria`, `## Implementation plan`,
`## Dependencies`, and `## Open questions`. Product questions go to the person
through the Lead; unresolved plans stay DRAFT and the task is blocked.

After posting, the current Planner runs
`bb factory plan-ready APP-12 --comment <comment-id>`. Factory checks its identity,
comment authorship and required sections. This is a readiness declaration, not
an automated assessment of the plan's quality. New Builder assignments on that
task are refused until it is ready; assigning another Planner resets readiness.
Builders receive the canonical comment reference and read it directly.

The Lead routes work; it must not rewrite requirements, waive security findings,
or resolve architectural disputes itself. Reuse the Planner for substantive
changes (a new Planner assignment invalidates readiness); ask the person about
product intent. Stop or steer any running Builder before replanning: the gate
controls new assignments, not running threads. When splitting into child tasks,
carry the parent plan reference and applicable acceptance criteria into each.

Keep handoffs concise: status, task/plan references, evidence links and decisions
needed. Do not paste full plans or logs into the Lead thread, or poll active workers.

## Pull request flow

1. When a builder is done (and QA passed, if assigned), it has run the full
   local suite and pushed its branch; the Lead opens a **draft** PR for it with
   `gh pr create --draft`.
2. Within about two minutes the factory sees the PR (it matches the PR's head
   branch to the task's builder worktree) and starts **Reviewer 1** and the
   **Security** reviewer, plus **Reviewer 2** when the diff is large or touches
   sensitive paths. With a Rafter API key set, the factory first runs a Rafter
   scan of the PR branch and gives its results to the Security reviewer.
3. Each reviewer posts one PR comment starting with APPROVE or REQUEST CHANGES,
   then records it with `bb factory verdict`.
4. When the round is complete, the factory tells the Lead once, and the Lead
   sends the builder PR/comment and reviewer-thread references in one handoff;
   the builder reads and addresses every finding directly, so fixes land in a
   single push. New commits re-review only the delta, and only by Security and the
   reviewers who requested changes. A push that makes a PR large or sensitive adds
   Reviewer 2, and the PR stays that way even if a later push shrinks it.
5. When every required verdict is APPROVE, reviewers who haven't seen the head
   check the delta. Once all approvals cover it, the factory marks the PR ready for
   review (which also runs full CI) and, with Rafter, runs the PR's one final scan, which a later return to ready doesn't repeat unless the attempt failed for a reason other than quota. If
   the PR touches files another open factory PR also touches, the message saying
   it's ready carries a merge-train note, in full once per pair of PRs, so the Lead
   can suggest an order. The factory's merge policy says who
   merges: the person, or under `when-green` the Lead with `bb factory merge`, except
   large or sensitive PRs, which only the person can merge. The factory then moves
   the task to Done. A ready PR that gets new commits or a blocking verdict and is
   approved again is announced again. If handling one PR keeps failing, the others
   carry on and the Lead is told after five passes.

## Evidence contract

`bb factory evidence-contract APP` shows whether this factory has it. It's on for new factories.
With it on, QA records its verdict with `bb factory qa`, and the PR can't be marked ready or
merged until QA passes or the Lead records a reason with `bb factory qa-skip`, which covers one
commit and needs the PR to be open. A pass carries through later commits, and the ready message
and PR comment say which commit it covers and how many came after. A QA result belongs to one PR, and `--pr` says which if a task
has several open. An approval must
pass `--coverage` with one line per file not yet accounted for: `reviewed <path>` or
`skipped <path> -- <reason>`. A blocking finding needs a concrete failing case, proven with a narrow
run when one exists (a failing test or a repro script under `.factory-tmp/`) or labeled "traced, not
run"; one root cause is one finding, and other concerns go under "Design notes (not blocking)". Every report ends with "Not checked:". After 3 rounds of
requested changes the Lead involves the Planner, and after 5 it brings the PR to the person.
If a PR the factory marked ready stops qualifying, the factory puts it back to draft and marks it
ready again once that's resolved. Don't merge a draft or mark it ready by hand to get around this.

## Stop reports

If you're a Builder and an acceptance criterion, a rule or a check (a test, the type check, lint,
a size or performance budget) can't be met after honest attempts, don't work around it: never
weaken, skip or delete a test, change a threshold, switch off a check, or bend code to pass a
check. Commit what you have without pushing, post a task comment starting "Factory stop report:"
with what can't be met, the exact numbers or error output, what you tried and the options you
see, then run `bb factory block APP-12 --stop-report <comment-id> --reason "<one line>"` and
stop. That's a valid result, not a failure. If you're the Lead, read the comment, take a conflict
with the plan, a rule or the criteria to the Planner and a product, scope or budget choice to the
person, and don't send the Builder back until something has changed.

## Holdout scenarios

`bb factory holdouts APP` shows whether this factory has them. They're on for new factories.
When a Builder is assigned, the factory starts a Scenario writer that writes end-to-end checks
from the task's description and the person's answers, never the plan. Only the task's latest
QA thread and the person can read them (`bb factory scenarios APP-12`). QA runs each at the
commit it checks and records it with `bb factory scenario APP-12 S2 --result pass|fail|invalid
--sha <commit>`, invalid needing a `--note`. A QA pass is refused while one has failed or hasn't
run at that commit, or while the writer is at work. Report a failure as a symptom; never copy a
scenario into a comment, a message or a PR. If you're the Lead or a Builder, don't ask for them
or look for them.

## Merge risk

`bb factory risk-summary APP` shows whether this factory rates merge risk. It's on for new
factories. Once a PR is ready, the factory rates Impact, Rollback, Verification and Error
detection, Low, Medium or High, and shows them on the merge card, as a PR comment and with
`bb factory risk APP-12`. When the diff touches sensitive paths, migrations, dependencies or
deploy config, or is large, it starts a Risk reviewer, which records its three ratings with
`bb factory risk APP-12 --impact <level> --impact-why "..." --rollback <level> --rollback-why "..."
--errors <level> --errors-why "..."`. It's informational: it doesn't change who may merge. If
you're the Lead, you don't start or wait for the Risk reviewer.

## Visual proof

`bb factory visual-proof APP` shows whether QA records screenshots of UI changes. If you're QA
and the change touches something a person sees, start the app, screenshot the changed screens,
attach each with `bb tasks attachment add APP-12 --file <shot> --json` and record it with
`bb factory proof APP-12 --sha <commit> --attachment <id> --caption "..."`. If you can't, record
why with `--none --reason "..."`; it doesn't block your verdict. Follow `.factory/verification.md`
when the repo has one, and pass `--gotchas` with tips for the next QA. If you're the Lead and the
factory forwards QA's gotchas, make one task for a Builder to add them to that file through a PR.

## Outcome signals

`bb factory outcomes APP` shows whether the factory watches merged PRs. For 14 days after a
merge, a revert opens a Backlog task ("Find out why PR #N was reverted") and CI failing on
the base branch at the merge commit is noted on the task. If you're the Lead, treat such a
Backlog task like any other: the person decides when it moves to To do. Only the person
records outcomes, with `bb factory outcome APP-12 --kind bug|incident|revert --note "..."`.

## Recurring review findings

Reviewers (not the shadow): when a check (type, lint rule, test) or a repository rule would have prevented a blocking
finding, and it is not a one-off bug, check `bb factory lessons APP`. If one matches,
run `bb factory lesson APP-12 --same-as <id>`; otherwise run
`bb factory lesson APP-12 --rule "<one imperative sentence>"`. If `AGENTS.md` or the
Constitution already states the rule, cite it in the finding instead.

On a second task, the factory sends the Lead one `[factory]` message. The Lead creates
one task and assigns the Planner, who checks the rule against the cited PRs and picks
how to enforce it: a check where one can express it, otherwise the document and wording.
A Builder makes the PR and the person decides whether to merge. Never add the rule directly or hold the current PR for it.

## Run ledger and nightly check

`bb factory runs APP` shows finished turns by role and model: outcomes, time, tokens
and review verdicts. It records tokens, not money. `bb factory health APP` shows review
rounds per merged PR, how often changes are requested, time to ready, tokens per merged
task and PRs closed without merging, each with its sample size. Add `--since YYYY-MM-DD`
or `--before YYYY-MM-DD` to count only PRs opened in that window, for example to compare
before and after a change.

A nightly check updates the ledger, moves merged tasks to Done and looks for stalled
work, for Backlog or To do tasks whose blocker has finished and for agents that have gone
silent. Write a blocker in the task's description as `Depends on: APP-12`. The check
messages no agent; the person reads its findings on the Factory page or with
`bb factory nightly`. Mark a long-running coordination task, or one only the person can
finish, with `bb factory task-kind APP-88 coordination|person` so it isn't reported.

An agent at work whose thread shows nothing for 2 hours is reported as silent, on the
Factory page and by `bb factory doctor`, with the last thing it did. Its task then counts
as having no active worker. Nothing is stopped or restarted: the person decides. So don't
wait with one sleep of 2 hours or more; an agent doing that looks hung.

## Keeping CI costs down

Every push to a PR branch re-runs the repo's CI and the re-reviewers, so the
factory is built to minimize pushes and rounds: batched findings per round,
delta-scoped re-reviews, builders that push only a locally green branch, and
reviewers that never re-run CI jobs to probe flakes (they reproduce locally).

On the repo side, keep expensive workflows for when they matter: fast Linux
checks on `pull_request`, macOS/Windows matrices on `main`, nightly, a label
such as `ci-full`, or platform-sensitive paths only; cancel superseded runs;
skip docs-only changes. PRs stay drafts until every reviewer approves, so
"ready for review" can gate the heavy jobs.

## Commands

| Command | Effect |
| --- | --- |
| `bb factory list` | List factories with their prefix, project and Lead; archived ones are marked `[archived]`. |
| `bb factory agents` | Show the provider, model and reasoning level each agent runs on. Leave changes to the person unless they ask. |
| `bb factory archive APP` | Archive a factory: it leaves the Factory page tabs, takes no new agents, and gets no automatic PR reviews. |
| `bb factory restore APP` | Restore an archived factory. Deleting a factory is only possible from the Factory page. |
| `bb factory create --prefix APP [--project proj_...] [--name "..."] [--mode auto\|greenfield\|brownfield] [--init-specs]` | Create a factory and its Tasks tracker (or reuse a tracker with that prefix). Optionally set the project mode and scaffold missing Spec-Driven alignment files. |
| `bb factory start APP [--goal "..."] [--mode auto\|greenfield\|brownfield] [--init-specs]` | Start the Lead thread with Greenfield/Brownfield detection and optional spec scaffolding. |
| `bb factory doctor [APP] [--mode auto\|greenfield\|brownfield]` | Inspect Greenfield/Brownfield mode, Spec-Driven alignment files (`AGENTS.md`, `.specify/memory/constitution.md`, `docs/`), and board health (merged PRs still open, In-Progress tasks without live workers, READY plans awaiting Builders, agents gone silent or waiting for the person). |
| `bb factory init-specs [APP] [--mode greenfield\|brownfield]` | Scaffold missing Spec-Driven alignment files in the repository without overwriting existing files. |
| `bb factory reconcile [APP] [--notify-lead]` | Move tasks with already-merged PRs to Done, audit stalled In-Progress tasks, and optionally send a status/alignment brief to the Lead thread. |
| `bb factory assign APP-12 --role plan\|build\|qa\|design\|review1\|review2\|security [--instructions "..."]` | Spawn a specialist for the task as the Lead's child. Planner uses the project checkout; Builder and Designer get a new worktree, except that a Builder for a task with an open PR continues in the worktree on that PR's branch (refused if none is left or a Builder is still running there); QA and reviewers reuse the task's builder worktree. PR reviewers are normally started automatically instead. |
| `bb factory assign APP-12 --role review1\|review2\|security --pr N` | Replace a reviewer that failed (dead provider, removed model) with a fresh one on the current roster, reviewing that PR. Retrying the old thread keeps the model it was spawned with, so it cannot recover from a provider that ran out. |
| `bb factory plan-ready APP-12 --comment <id>` | Current Planner only: validate its READY planning comment and allow Builder assignments. |
| `bb factory plan-outcome APP-12 needs-spike\|recommend-close --comment <id>` | Current Planner only, with a comment starting "Factory plan: NEEDS SPIKE" or "Factory plan: RECOMMEND CLOSE": move the task to the explore track, or advise the person to close it. |
| `bb factory assign APP-12 --role explore [--candidates 1-3] [--instructions "..."]` | Tracks on only. Start an Explorer in its own worktree with a 45-minute time box and no PR. With several candidates, `--instructions` lists one numbered approach for each. Refused while an exploration of the task is still running. |
| `bb factory explore-report APP-12 --comment <id>` | That Explorer only: record its report, a task comment starting "Factory exploration:" with Hypothesis, What was tried, What was learned, Recommendation (first line `Recommendation: build\|plan\|explore more\|close`) and Not checked. The Lead hears once every candidate has reported. |
| `bb factory design-review APP [on\|off]` | Show whether READY plans get fresh design reviewers before any Builder, or set it (person only). |
| `bb factory design-fix-checks APP [on\|off]` | Show whether design review's rounds from round 3 are fix checks, or set it (person only; off by default). In a fix check reviewers check the last fixes, only Blockers hold the plan, and Majors go to the Builder. |
| `bb factory design-depth APP-12 full\|core` | Lead or person, before the plan is READY: review at full depth, adding Design Critic and Implementation Readiness. Plans naming sensitive paths get full depth anyway. |
| `bb factory design-findings APP-12 --comment <id>` | That design reviewer only: record its findings, a task comment starting "Factory design review:" with each finding as `### 1. Blocker\|Major\|Nit: <title>`, or "No findings.". |
| `bb factory design-resolve APP-12 --finding <id> --as fix\|contest\|escalate\|decline --note "..."` | Current Planner only: resolve a finding. Contest needs evidence the reviewer could read; Comprehension can't be contested; only Nits are declined. A finding the person has answered can't be resolved again. After any fix, post a new READY plan and run plan-ready again. |
| `bb factory design-decide APP-12 keep\|fix --finding <id>` | Lead or person: record the person's answer to an escalated finding. |
| `bb factory plan-answer APP-12 keep\|change --question Q1 [--answer "..."]` | Lead or person: record the person's answer to a question the READY plan lists for them. keep: the plan's assumption holds; change: a different answer, which sends the plan back to the Planner. A Builder waits for every answer. |
| `bb factory design-accept APP-12 --reason "..."` | Lead or person: accept the current READY plan as it is, ending its design review. |
| `bb factory track APP-12 [direct\|plan\|explore]` | Lead or person: show or set the task's track. A Builder waits for a READY plan on plan, and isn't started on explore. |
| `bb factory tracks APP [on\|off]` | Show whether the factory uses tracks, or set it (person only). |
| `bb factory plan APP-12` | Print only the task's READY plan, then any Majors its design review left for the Builder. Reviewers use this because `bb tasks show` also prints other reviewers' verdicts. |
| `bb factory verdict APP-12 --role review1\|review2\|security\|shadow --verdict approve\|changes [--pr N] [--coverage "..."]` | Record a reviewer's verdict on the task's PR, after posting it (as a PR comment; the shadow reviewer posts a task comment). Only the reviewer thread the factory started can record it. |
| `bb factory qa APP-12 --verdict pass\|fail --sha <commit> [--pr N]` | Latest QA thread only: record QA's verdict on the task's PR. |
| `bb factory qa-skip APP-12 --reason "..." [--pr N]` | Lead or person: record why the open PR's current commit doesn't need QA. Only the person can skip QA once it's been assigned on the task. |
| `bb factory evidence-contract APP [on\|off]` | Show the evidence contract, or set it (person only). |
| `bb factory risk APP-12 [--pr N]` | Show the PR's merge-risk summary. The Risk reviewer the factory started for the PR's latest commit records its ratings with `--impact`, `--rollback` and `--errors` (each low, medium or high) and a `-why` line for each. |
| `bb factory proof APP-12 --sha <commit> (--attachment <id> --caption "..." \| --none --reason "...") [--gotchas "..."]` | The task's latest QA thread: record a screenshot attached to the task, or why there's none. |
| `bb factory cleanup APP [on\|off]` | Show whether finished tasks' worktrees are cleaned up (caches at Done, worktree a day later), or set it (person only). |
| `bb factory visual-proof APP [on\|off]` | Show whether QA records screenshots of UI changes, or set it (person only). |
| `bb factory outcome APP-12 --kind bug\|incident\|revert --note "..." [--pr N]` | The person only: record what happened after the task's PR merged. |
| `bb factory outcomes APP [on\|off]` | Show whether merged PRs are watched for reverts and post-merge CI failures, or set it (person only). |
| `bb factory risk-summary APP [on\|off]` | Show whether ready PRs get a merge-risk summary, or set it (person only). |
| `bb factory holdouts APP [on\|off]` | Show whether a Scenario writer drafts holdout scenarios for QA, or set it (person only). |
| `bb factory scenarios APP-12 [--json]` | The task's latest QA thread, or the person: show its holdout scenarios and QA's latest results. |
| `bb factory scenarios-set APP-12 --text "..."` | The task's Scenario writer, once, or the person: save the scenarios, each under a `## S1. <title>` heading. A person's save is a new version, and earlier results stop counting. |
| `bb factory scenario APP-12 S2 --result pass\|fail\|invalid --sha <commit> [--note "..."]` | Latest QA thread only: record one scenario's result at a commit. Invalid needs a note. |
| `bb factory merge APP-12 [--pr N]` | Lead under the `when-green` policy, or the person: squash-merge after checking approvals and the checks GitHub requires (every check, if none are required) on the exact head. Large or sensitive PRs are the person's only. Fix what it names if it refuses. |
| `bb factory merge-card APP-12` | Show the merge card again in the Lead's chat after the person chose Not now. It only shows the card: merging stays with the person. |
| `bb factory merge-policy APP [person\|when-green]` | Show the policy. Only the person can set it, from outside an agent thread. |
| `bb factory nightly [APP]` | Show the latest nightly check's findings. |
| `bb factory task-kind APP-12 [coordination\|person\|work]` | Lead or person: stop reporting a task as stalled, or undo that with `work`. |
| `bb factory lesson APP-12 --rule "..."\|--same-as <id>` | Task's reviewers only: record a blocking finding a repository rule would have prevented. |
| `bb factory lessons APP` | List the factory's recurring review findings and their tasks. |
| `bb factory runs APP [--task APP-12] [--sync]` | Show finished agent turns by role and model. `--sync` first reads every agent thread, including older ones. |
| `bb factory health APP [--since YYYY-MM-DD] [--before YYYY-MM-DD]` | Show review rounds, changes requested, time to ready and tokens per merged task, with sample sizes, optionally for PRs opened in a date window. Also where tokens go, for turns started in the window: by role, by what became of the task, in failed turns, and the Lead's growth per turn. |
| `bb factory lead-context APP [--json]` | Show how full the Lead's context is, the size above which the factory compacts it while it's idle, and when it last did. |
| `bb factory dismiss APP-12 --reason "..."` | Dismiss the shadow Security reviewer's REQUEST CHANGES. Only the task's Security reviewer can run this; the person can also dismiss from the task on the Factory page. |
| `bb factory rafter check` | Check the Rafter API key and show the scan quota (never prints the key). |
| `bb factory rafter scan APP-12` | Rescan the task's open PR with Rafter and hand the results to its Security reviewer. |
| `bb factory rafter report APP-12` | Save the full report of the latest finished scan and print its path. |
| `bb factory shadow compare [--now]` | Start the shadow reviewer comparison if its condition is met, or say what it waits for. |
| `bb factory shadow backfill APP-12` | Add an already-reviewed open PR to the shadow reviewer trial. |
| `bb factory block APP-12 --reason "..."` | Mark the task Blocked and record why. |
| `bb factory block APP-12 --stop-report <comment-id> --reason "..."` | Task's latest Builder only: record a stop report, a task comment starting "Factory stop report:", block the task and tell the Lead. |
| `bb factory unblock APP-12 [--note "..."]` | Clear Blocked. |
| `bb factory status [APP]` | Print the board, the agents on each task, and each task's branch or PR with its verdicts. |

Add `--json` to `list`, `create`, `start`, `assign`, `status`, `runs` and `lessons`
when the output drives code.

Tasks themselves are managed with `bb tasks` (`create`, `show`, `update
--status`, `comment`, `attach`). The prefix of a task key names its factory.

## Settings

Factory history is stored in the plugin database; `factory:<PREFIX>` KV entries
are fixed-size locators. The first upgraded load backs up and migrates legacy
state automatically without pruning Done tasks or review history.

Recovery commands:
- `bb factory recover-agent APP-12 --thread <id>` reattaches an existing Factory
  thread after an assignment save failed; it validates ownership and never spawns.
- `bb factory assign APP-12 --role review1 --pr N --track-only` tracks and validates
  a matching open PR without starting reviewers or writing GitHub. Without
  `--track-only`, assignment also starts the reviewer. Forks and unrelated builder
  branches are rejected.
- `bb factory reviews pause APP` pauses automatic PR actions for that factory
  during local recovery; `bb factory reviews resume APP` starts them again.
  Verdict recording and manual assignments remain available while paused.

`bb factory agents` shows the provider, model and reasoning level each agent
runs on (every role plus the reviewer-trial comparison); the person changes them
in the Agents section of the plugin settings, or with `bb factory agents set`. It and
`bb factory doctor` warn when the Builder, Reviewer 1 and Security share a provider, or
a seat's provider isn't available.
`bb factory agents preset balanced|lower-cost|max-depth` previews a roster
preset: for each seat, the provider and reasoning level it proposes and why.
Only the person applies one (`--apply`, refused from an agent thread). Reviewer
seats are applied only when the person names them. To suggest a preset, show the person the
preview and let them apply it.
An unset level follows the model's default. A level the model's catalog doesn't
list is still sent as the person set it — provider capabilities lag behind what
a provider accepts — with a warning in the plugin log.
`bb plugin config factory` shows the rest: agent permissions, automatic PR reviews on or off, the changed-line threshold for
Reviewer 2, the secret Rafter API key and optional GitHub token for Rafter, and
the shadow security reviewer (when it runs: off, the next N
PRs, or every sensitive PR, judged by changed paths and the PR title). The shadow
reviewer posts only task comments, and a comparison thread scores it against the
incumbent. With **Shadow REQUEST CHANGES blocks the ready gate** on, its REQUEST
CHANGES keeps the PR in draft until a new commit fixes it (the shadow re-reviews)
or the Security reviewer or the person dismisses it with a reason. The Lead sends
real findings to the builder; it never dismisses them.

With **Retry a failed agent once** on, a factory agent whose turn fails, or is
cut off by a daemon restart, a lost connection or a stalled provider, is retried
once automatically, and the Lead gets a `[factory]` message saying so: wait for
that agent's result before reassigning. If the retry fails too, the task is
marked Blocked and the Lead is told. Overloads, rate limits, server errors and connection failures are left to bb's
Provider retry plugin, even when its retry budget is exhausted or it is disabled.

## Rules

- Spawn factory agents only with `bb factory assign`, never with `bb thread
  spawn`, so they appear on the board and report to the Lead.
- Assign a Builder before QA or a reviewer: they check the builder's worktree.
- Blocked is a label on top of the status. Use `bb factory block`, not a
  status change, and always give the reason.
- The Lead may push builder branches and open draft PRs. Never force-push or push
  to the base branch. Merge only as the factory's merge policy allows, and only with
  `bb factory merge`, never `gh pr merge`.
