# Agent-based debates

## Where it lives

Debates are an experience **inside** Absorb, Brainstorm and Forge. Each existing
module has an “Agent debate” workspace button; `?view=debate` opens it directly.
There is no fourth primary module and no separate agent catalogue.

- Absorb defaults to Tutor and Challenger, comparing explanations and foundations.
- Brainstorm defaults to Thinker and Challenger, examining ideas and assumptions.
- Forge defaults to Architect and Engineer, testing implementation trade-offs.

The original workspace remains mounted when its debate surface is opened, so its
in-progress text is not discarded. Existing saved lessons, thinking sessions and
projects are unchanged.

## One registry, actual agent identities

`src/lib/agents.ts` still owns prebuilt identities. It now includes an independent
`judge` agent. `src/lib/agent-runtime.ts` resolves prebuilt agents plus personally
created records in `personal_agents`. Agent Studio, Agent Universe and debates
all use that resolver.

A debate has 2–4 different registered participants and a separate Judge. Each seat
has a user-assigned role and perspective; these are appended to, not substituted
for, the agent’s registered system instructions. Creation snapshots its identity,
capabilities, tools, model provider/ID/tier and instructions for reproducibility.
Access is rechecked on every continued execution. A deleted/disabled agent, revoked
tool permission or lost personal-agent subscription access stops new turns while
leaving the saved transcript readable.

### Personal agents and permissions

Create, edit, disable or delete personal agents in Agent Studio. Personal agents
are private to their creator. Creation and use require `users.plan = premium`,
except when the existing `PREMIUM_TEST_MODE` testing bypass is on. Prebuilt-agent
debates remain available without Premium. Another user’s agent ID always returns
404. Subscription checks are server-side; a client-provided plan is never trusted.

Registered tools are a small shared allow-list:
- `transcript`: returns the debate transcript supplied to the runtime;
- `shared-memory`: returns only source digests explicitly imported by the user;
- `calculator`: evaluates arithmetic with the existing restricted expression parser.

Agents may request at most two allowed read-only tools before a final contribution.
Actual results, including calculator results, are saved with the contribution.
There is no implied browser, code executor, network search or arbitrary tool runner.

Exact model IDs require an explicit provider. These selections do not silently
fail over to a different provider. Automatic provider selection can use the existing
provider failover; the contribution stores the actual provider/model used.

## Six stages

1. **Opening Arguments** — every participant establishes its position and assumptions.
2. **Rebuttal** — every participant must reference another agent’s saved contribution.
3. **Cross-Examination** — N directed questions, then N answers. Each answer must
   reference its exact assigned question. Questions and answers are separate turns.
4. **Revision** — participants identify what changed or defend what survived.
5. **Closing Arguments** — final positions address the strongest remaining objection.
6. **Final Judgment** — the Judge evaluates each participant, reasoning, evidence
   quality, agreements, disagreements and missing evidence. It is not an advocate.

Every live generation gets the active transcript, participant identities, positions,
module-specific framing and skipped-stage markers. Referenced contribution IDs are
validated against the transcript. Unknown references, unrelated non-responsive
replies, missed cross-examination questions and incomplete Judge reports are rejected.
Tool evidence is included in the Judge’s input with explicit truncation flags.
No archived/superseded attempt is treated as active evidence.

## Durable lifecycle

`debates` stores current stage, six rounds, attempts, contributions, archived rounds,
execution mode, immutable participants, Judge, imports, status and error. One API
request generates **one turn**, not a whole unsaved debate.

- Continue/Resume reserves the next unfinished turn and moves to the next stage only
  after the preceding one completed (or the user explicitly skipped it).
- Pause stops future turns; an already in-flight turn may finish and be saved.
- Skip marks a stage explicitly, retains its partial contributions and tells the Judge.
- Repeat archives that attempt and all dependent later rounds, then starts a fresh
  attempt; unaffected earlier rounds retain their original contribution IDs.
- Reopening is a DB read. It does not regenerate completed work or automatically run
  the remaining debate.
- Export downloads the full record, including archived attempts. Global data export
  includes debates and owned agents; deletion removes those records too.

Short PostgreSQL row-lock transactions reserve/commit work; a five-minute lease
covers the provider call outside the transaction. A cursor (`stage:attempt:turn`)
and lease token prevent duplicate or stale commits. Expired leases may be reclaimed
on Resume. Skip/Repeat invalidate a lease so a late model response cannot contaminate
a different stage or attempt. External provider requests could be repeated after a
process crash before commit; saved turns never repeat and stale responses never commit.

## API, using the existing dispatcher

- `GET /api/gx?resource=debate&action=catalogue`
- `GET /api/gx?resource=debate&module=absorb|brainstorm|forge`
- `GET /api/gx?resource=debate&id=<uuid>`
- `POST ...resource=debate&action=create` — topic, module, execution, participants,
  context and optional import refs
- `POST ...resource=debate&action=continue|pause|resume|repeat|skip&id=<uuid>`
- `POST ...resource=debate&action=step&id=<uuid>` — expected cursor
- `DELETE ...resource=debate&action=delete&id=<uuid>`

Personal-agent management stays under `resource=agents`, actions `personal-list`,
`personal-create`, `personal-update`, `personal-delete`. Studio configuration remains
under `agents/config`; the new fields are optional for older saved configurations.

## Live versus preview: no pretend model activity

A live debate needs `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` and a valid configured
model. If an agent’s provider fails, the turn is not saved as an argument; the error
is saved and previous completed work remains intact. Retry after restoring service.

**Protocol preview** is a separate, explicitly selected execution mode. It uses
labeled local scaffolds to test controls, references and persistence. Every turn and
the Judge’s result state that no model adjudicated the question. No substantive
verdict, winner or verified evidence is invented. Preview runs are labeled
`protocol-preview` in the existing Agent Universe execution history.

## Tests

From the project root (database bootstrapped and schema pushed):

    node --env-file=.env --import tsx --test tests/debate.test.ts

Covers six stages, identity/model/tool preservation, direct references, cross-exam
answers, tool execution and permissions, provider failure, Judge completeness,
module framing, user isolation, Premium ownership, concurrent requests, pause and
reopen, repeat archives, skip, in-flight cancellation, and tool revocation. Provider
transport tests use controlled test doubles, not external calls.

With the production preview running:

    npx playwright install --with-deps chromium
    npx playwright test

Covers the visible six-stage lifecycle, saved reopens, stage navigation, repeat/skip,
and mobile entry/layout in all three modules. No external AI provider was available
in the development environment; actual model argument quality remains a live-provider
acceptance check, not a claimed test result.
