# AGENTS.md — gr0tr1x agent map and AI contract

This document describes the agents, the mode registry, the routing engine and the
prompt rules that govern each environment. It reflects the code, not an
aspiration: every claim below maps to a file in `src/lib/`.

## 1. Three modules, many modes

gr0tr1x has **exactly three main modules**. Modes live *inside* them and share
one registry.

| Module | Route | Purpose | Modes |
| --- | --- | --- | --- |
| Absorb | `/absorb` | Learn | `guided` (Guided Learning), `intuitive` (**Learn Intuitively**) |
| Brainstorm | `/brainstorm` | Think | `normal` (Collaborate), `scratch` (From Scratch), `sparring` (Socratic Sparring), `strategy` (Strategic Planning), `research` (Research & Exploration) |
| Forge | `/forge` | Build | `builder` (Builder Mode), `learning` (Learning Mode) |

Registry: `src/lib/modes.ts` → `MODES`, `DEFAULT_MODE`, `getMode`, `isValidMode`.

Notes:

- Brainstorm's first mode keeps the original id `normal` (previously labelled
  "Normal Brainstorm"). Only the label changed to **Collaborate**; no data was
  migrated or discarded.
- Supporting surfaces (Review, Assessment Lab, Transfer Lab, Simulation Studio,
  Goals, Missions, Vault, Portfolio, Agent Studio, Agent Universe, Settings,
  Memory & Privacy) are **not** main modules. They are tools around the three.
- Do not add a fourth top-level module. Extend the registry instead.

### Mode persistence

`src/components/ModeSelector.tsx` → `useModuleMode(module)` stores the selection
per user in `preferences.modes` (`localStorage` is only a first-paint cache).
`PATCH /api/gx?resource=preferences&action=update` validates the id against the
registry and merges it for that module, so Absorb, Brainstorm and Forge keep
independent values that survive navigation, reloads and new sessions. Each *session* stores its own
mode in the database, so switching the selector never mutates, closes or
reinterprets existing work. Forge's project-level selector persists the mode on
the project itself (`PATCH /api/gx?resource=forge&action=mode`).

## 2. Agent roster

Defined in `src/lib/agents.ts` (`AGENTS`), mapped to environments with
`ENVIRONMENT_AGENT`, and to personas/tasks with `AGENT_TASK`.

| Agent | Environment | Default task tier |
| --- | --- | --- |
| Orchestrator | routing / missions | strong |
| Tutor | Absorb (guided) | fast |
| Thinker | Brainstorm · Collaborate | strong |
| Mentor | Brainstorm · From Scratch, Absorb (intuitive reasoning checks) | strong |
| Challenger | Brainstorm · Socratic Sparring | strong |
| Strategist | Brainstorm · Strategy, Goal Compiler | strong |
| Researcher | Brainstorm · Research | strong |
| Architect | Forge (planning) | strong |
| Engineer | Forge · Builder | strong |
| Examiner | Assessment Lab, mastery checks | strong |
| Curator | Review Center | fast |
| Simulation Director (`sim_director`) | Simulation Studio (`sim`) triage & coordination | strong |
| Domain Expert (`domain_expert`) | Simulation Studio domain laws & constraints | strong |
| Model Architect (`model_architect`) | Simulation Studio equations, state & bounds | strong |
| Simulation Engineer (`sim_engineer`) | Simulation Studio safe grammar & RK4 binding | strong |
| Visualization Designer (`viz_designer`) | Simulation Studio views, diagrams & presets | fast |
| Verification Agent (`sim_verifier`) | Simulation Studio stress-testing & send-back gating | strong |

Absorb's **Learn Intuitively** mode uses the `mentor` persona while the learner is
deriving, and the `teach` persona only once formalisation is permitted. This is
enforced in code (`src/lib/discovery.ts` → `mayExplain(stage)`), not just in prose.

## 3. Routing (`src/lib/routing.ts`)

`ROUTING_TECHNIQUES` is the single source of truth rendered in Agent Universe and
used by the router itself. Evaluation order:

1. **Explicit override** — `@mention` or "ask the tutor".
2. **Environment affinity** — the originating surface owns the agent (`+6`).
3. **Intent keyword scoring** — phrase `+2`, token `+1`.
4. **Capability matching** — `+0.5` per matched capability term.
5. **Availability filter** — agents disabled in Agent Studio are removed *before* scoring.
6. **Tier selection** — reasoning-heavy tasks use the strong tier.
7. **Single-agent default** — orchestration keeps the work rather than spraying it.

`routeRequest()` returns agent, technique, confidence, tier, rationale and a full
score breakdown. Every route is written to real execution history.

## 4. Prompt assembly

`buildAgentPrompt(agentId, instruction)` produces the exact system prompt:

Configuration order: Settings → AI Providers supplies the endpoint and key; Settings →
Model Preferences sets the per-purpose model; Agent Studio overrides for one agent.
See `docs/PROVIDERS.md`.

```
## Identity                (agent name, purpose, capabilities)
## Environment rules       (persona for the mapped task)
## Non-negotiable honesty rules
## Owner instruction       (from Agent Studio)
```

The same function feeds `GET /api/gx?resource=agents&action=prompt` (inspector)
and real executions, so the displayed prompt cannot drift from what is sent.

Honesty rules that no owner instruction can override:

- Never fabricate sources, citations, studies, measurements or simulation output.
- Never claim code was executed, tested or verified unless it was.
- Never award mastery for a topic that was merely discussed.
- Uncertainty must be labelled, not smoothed over.

## 5. Learn Intuitively — discovery contract

Stages (`DISCOVERY_STAGES`, ten of them): **Observe → Wonder → Predict →
Experiment → Discover → Hypothesize → Challenge → Derive → Formalize → Master**.

Rules enforced in `evaluateStep()`:

- Before `formalize`, the stage directive forbids stating the established
  explanation, law, definition or final formula.
- Exactly one question per turn.
- Incorrect or unclear reasoning **cannot** advance the stage
  (`earnedAdvance` requires `correct`, or `partial` with explicit `advance`).
- The learner cannot skip ahead by asserting readiness.
- Hint level persists, escalates through an eight-step ladder
  (`HINT_LADDER`), and resets on a correct answer.
- Coverage: the session carries 6–9 essential objectives; only evidenced ones
  become `derived`, and the learner can mark/reopen them.
- Prerequisites are recorded at planning time and surfaced before complex stages.
- Experiments call `src/lib/sim.ts` models; numeric output is computed, never
  generated by a language model.
- At `Formalize` the established account, terminology, equations, evidence and an
  explicit comparison with the learner's derivation are produced; at `Master` a
  retrieval + unfamiliar-application assessment is graded and recorded as evidence.

Difference from Brainstorm · From Scratch: From Scratch may withhold
indefinitely. **Learn Intuitively must eventually teach the whole topic** — the
arc always terminates in formalisation and mastery.

## 6. Appearance

`src/lib/theme.ts` is the only writer of `data-theme` / `data-motion`. Settings is
the only control surface; the module header has no theme toggle. The value is
persisted in `preferences.theme` and in `localStorage`, with a pre-paint script in
`layout.tsx` to avoid a flash. On load, a **local choice always wins** and the
account value only fills a gap — so a theme the user picked can never be reverted
by a stale server value. This makes one appearance apply to every module and every
reload. Do not add per-module theme state. While `PREMIUM_TEST_MODE=1` the premium
gate is lock-immune (the lock-preview flag is ignored), so Settings and the agent
surfaces are always reachable during testing.

## 7. Agent-powered simulations (`src/lib/sim-agents.ts` + `src/lib/gen-sim.ts`)

Simulation Studio reuses the central agent registry (`AGENTS`), Agent Studio
(`preferences.agentConfig`), prompt assembly (`buildAgentPrompt`), and execution
logging (`agent_runs`).

Workflow:
`User request → Simulation Director → (Domain Expert) → Model Architect → Simulation Engineer → (Visualization Designer) → Verification Agent → [Send-back correction loop up to 2 rounds if flawed] → User preview → Saved simulation.`

- **Dynamic specialist assignment**: `Simulation Director` classifies complexity
  (`simple`, `standard`, `complex`). Simple single-equation curves use a lean
  4-agent pipeline (`sim_director`, `model_architect`, `sim_engineer`,
  `sim_verifier`), skipping `domain_expert` and `viz_designer`. Complex coupled
  systems engage all six specialists.
- **Safe deterministic execution**: The only executable form is the expression
  grammar in `src/lib/expr.ts` (no `eval`, no `Function`, no unrestricted code).
  ODE systems integrate deterministically with RK4 up to 600 samples.
- **Independent Verification & Send-Back**: `Verification Agent` independently
  tests compilation, baseline finiteness, parameter `min`/`max`/`0` extremes,
  dead/unused parameters, stated positivity/bound constraints, and (when an AI
  provider is connected) scientific domain behaviour. Flawed blueprints are sent
  back (`status: "sent-back"`) to `Model Architect` / `Simulation Engineer` for
  correction before release; irredeemable models are blocked (`verification-failed`)
  and never saved.
- **Honest scientific accuracy**: Simulations verified offline without an AI
  domain model are marked `mathematically-verified` (`scientificAccuracyVerified:
  false`) rather than certified as scientifically accurate.
- **Persistence & Learning Interaction**: Reopening runs `compileAndRun()` on the
  stored spec with zero AI calls. Version history (`versions`) snapshots prior
  states on edit, modification, or regeneration and supports restoration. Learners
  can ask the simulation specialists questions grounded in live computed metrics or
  request verified assumption/equation modifications (`action=ask`).

## 7a. Shared memory — the shared brain (`src/lib/shared-memory.ts`)

Absorb, Brainstorm, Forge and Simulation Studio read and write the same
user-scoped records, and **any of them can import any session from any of them**:
lessons (`absorb`), thinking sessions (`brainstorm`), projects (`forge`),
simulations (`simulation`) and saved notes (`vault`).

- `resource=brain` lists importable items (search + kind filter) and previews what
  agents would read. `importRefs: [{kind,id}]` is accepted by every create route
  (`absorb`, `brainstorm`, `forge`, `sim generate`) and by `sim memory` for an
  existing simulation. Maximum **5** items per import.
- An import is a **frozen, size-capped digest** (≤ 3 600 chars each, ≤ 11 000 in a
  prompt) stored with the new session: Absorb stores it in `sources` (kind
  `imported:<kind>`), the others in an `imports` column. Later turns reuse it, so
  deleting or editing the original never changes an existing session.
- Prompts receive it as `sharedMemory`, framed as *the user's own earlier work*,
  never as verified fact (`MEMORY_DIRECTIVE` in `sim-agents.ts`). The simulation
  agents also receive the learner model (`strong`, `weak`, `mistakes`, `goals`).
- **Equations** are extracted only when the user or lesson wrote them
  (`extractEquations`): derivative/function forms are found even inside sentences.
  Each is flagged `ready` if it compiles unchanged in the safe grammar. Nothing is
  ever invented; offline, a request with no runnable equation returns
  `needs-relationships` plus a hint naming how many imported equations are runnable.
- Authorization: every lookup is `WHERE id = ? AND user_id = ?`. Another user's id
  returns `404`; malformed ids/kinds return `400`. A simulation cannot import itself.
- Privacy: only the user's own workspace; content leaves the server only when an AI
  provider is configured and the user starts the action. The UI says so.

Repair rule (`repairSpecFromCritique`): verification repairs may widen or narrow
slider **bounds** but must never change a **default** the user stated or imported.

## 7b. Provider routing (`src/lib/model-router.ts`)

Every AI call resolves a chain instead of a single hardcoded provider. Order: the
agent's own Studio configuration → the saved route for the request's purpose → the
workspace default provider → user-ordered fallbacks → remaining enabled providers →
server-environment providers → gr0tr1x's local engine (labelled, never impersonating a
model). Purposes: `general`, `reasoning`, `learning`, `coding`, `research`,
`simulation`, `debate`; tasks map onto them in `TASK_PURPOSE`.

The acting user arrives through `AsyncLocalStorage`
(`src/lib/request-context.ts`), set once in `/api/gx`. No call site needs a user
parameter, so Absorb, Brainstorm, Forge, registered agents, Simulation Studio and
debates all inherit routing automatically. `executeRegisteredAgent` accepts a
`purpose` (debates pass `debate`) and honours a per-agent `providerId`.

Provider records live in `ai_providers` with AES-256-GCM encrypted keys
(`src/lib/secret-vault.ts`). The API returns only `hasKey` plus a masked hint, and all
provider errors pass through `redact()`. Base URLs are validated to a public https
OpenAI-compatible root (`/models`, `/chat/completions`) with an SSRF guard. Never log
or echo a key; never display pricing or context limits the endpoint did not report.

## 8. Failure behaviour

`generate()` (`src/lib/ai.ts`) resolves a provider, falls back to the other
provider, then to the local engine. In Learn Intuitively the local engine
**never fabricates** content: it states that it cannot judge the reasoning,
offers the stage directive, and only advances when the learner has recorded the
artefact that stage requires. Formalisation without a provider returns an
explicit `503` with an explanation instead of inventing a scientific account.

## 9. Adding a mode

1. Add an entry to `MODES[module]` in `src/lib/modes.ts` (unique id, label,
   description, icon, accent).
2. Teach the server: extend the enum/validation and branch on the stored mode.
3. Add mode-specific instructions in `src/lib/ai.ts` or `src/lib/discovery.ts`;
   never reuse discovery restrictions outside discovery.
4. Persist the mode on the session at creation so history stays interpretable.
5. Add tests/verification for: mode isolation, session preservation, and that
   the mode's AI contract is enforced.
6. Update this file, `STATE.md`, `docs/PRODUCT.md` and `docs/AI.md`.


## Agent-based debate integration

The registered **Judge** joins the prebuilt roster. Owned agents are stored in
`personal_agents` and resolved alongside `AGENTS` by `src/lib/agent-runtime.ts`;
Agent Studio, Agent Universe and debates use the same resolver. No separate debate
agent catalogue exists.

`src/lib/debate-engine.ts` implements six stages and validates direct contribution
references; `src/lib/api/debate-handlers.ts` persists every turn with a lease and a
cursor. `src/components/DebateWorkspace.tsx` is reused inside Absorb, Brainstorm and
Forge through `ModuleWorkspace`. Primary module count remains three.

Personal-agent ownership, Premium access (subject to the existing test bypass),
disabled agents and revoked tools are enforced server-side on execution. Saved
identities and old arguments remain readable. Role/perspective instructions add to
an identity; they never replace its registered system prompt or configured model.

See `docs/DEBATES.md` for lifecycle semantics, tool policy and runnable test commands.
Live mode never substitutes local templates for failed model responses. The optional
protocol preview is clearly labeled and produces no substantive judgment.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
