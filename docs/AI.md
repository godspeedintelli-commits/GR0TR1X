# gr0tr1x — AI behaviour specification

This is the normative description of how the AI must behave. Code references are
authoritative; if this document and the code disagree, fix the document.

## 1. Provider layer (`src/lib/ai.ts` + `src/lib/model-router.ts`)

Providers are resolved per request, in this order: the agent's own Studio provider,
the user's saved route for the request's purpose, their default provider, their
ordered fallbacks, any remaining enabled providers, then server-environment
providers. `purpose` is `general | reasoning | learning | coding | research |
simulation | debate`.

Users configure this in Settings → AI Providers / Model Preferences (never gated).
Connected endpoints use `POST {base}/chat/completions`; the built-in OpenAI
integration keeps the Responses API and the Anthropic integration keeps Messages, so
existing behaviour is preserved. Keys are AES-256-GCM encrypted server-side, never
returned to the client, and redacted from errors and logs. Base URLs are validated
(public https, no credentials/query/port, no private or metadata addresses) because
the server performs the request. See `docs/PROVIDERS.md`.


- `generate({ task, system, input })` resolves a provider from `AI_PROVIDER`, or
  `OPENAI_API_KEY`, or `ANTHROPIC_API_KEY`.
- Two tiers: **fast** (`*_MODEL_FAST`) and **strong** (`*_MODEL_STRONG`).
  Reasoning-heavy tasks — think, mentor, challenge, code, assess, plan, research —
  use strong.
- On provider error or timeout, the other provider is tried, then the local
  engine. The response always carries `provider`, `model`, `fallback`, `error`.
  A provider is only used if it has a stored key and a selectable model; otherwise it
  is skipped rather than guessed for. A total failure returns a clearly-labelled
  `local-engine` scaffold and lists which providers were tried — never a fabricated
  model answer, and never a silent substitution of a different provider when one was
  explicitly pinned.
- `generateJson()` parses structured output; on failure it falls back to the
  local structured engine rather than guessing.

Never: fabricate sources, citations, measurements, execution results or grades.
Uncertainty must be stated.

## 2. Personas by task (`PERSONAS`)

| Task | Behaves as |
| --- | --- |
| `teach` | Tutor: one idea at a time, examples, retrieval checks, misconception repair. |
| `think` | Thinking partner: decompose, options, trade-offs, label fact/assumption/uncertainty. |
| `mentor` | From Scratch mentor: one question, precise reasoning checks, hint ladder, no ready-made answers. |
| `challenge` | Sparring: strongest counterexample, load-bearing assumption, cost of error. Never attacks the person. |
| `code` | Forge: inspect → plan → implement → verify; states plainly what was not tested. |
| `review` | Retrieval prompts with rotating formats and rubrics. |
| `assess` | Ability-focused items with rubric and key; not recognition trivia. |
| `plan` | Roadmaps from evidence; marks "known" only with supplied evidence. |
| `research` | Investigation framing; no invented sources. |
| `grade` | Honest rubric grading; no inflation; no unsupported verification claims. |
| `synthesize` | Summarises supplied material; separates source from inference. |

## 3. Learn Intuitively contract (`src/lib/discovery.ts`)

### 3.1 Stage directives

Stages 1–8 instruct the model to **withhold** the established account, law,
definition or final formula, and to ask exactly one stage-appropriate question.
Stages 9–10 (`formalize`, `master`) explicitly permit and require the established
account.

`mayExplain(stage) === stage >= 8` is the single gate. It is applied to:

- the system prompt (`STEP_SYSTEM(stage, formalizeAllowed)`),
- extraction of formalisation and assessment payloads (ignored if early),
- the `/formalize` endpoint (which also refuses before a discovery exists).

### 3.2 Evaluation of learner reasoning

Each turn returns: `feedback`, `question`, `verdict`
(`correct|partial|incorrect|unclear`), `mistake`, `advance`, evidence fields and
coverage updates.

- Correct → name the precise step that was right, and why it suffices.
- Partially correct → separate what works from what does not.
- Incorrect → identify the **exact faulty inference** and why it fails.
- Stuck (`intent: "hint"`) → advance the hint ladder, do not repeat the question.

Stage advancement requires `verdict === "correct"`, or `partial` with an explicit
`advance: true`. The client cannot force it; the server recomputes.

### 3.3 Hint ladder

Eight levels (`HINT_LADDER`) from "define your own term" to "connect the
mechanism explicitly". `hintLevel` persists in the session, increments on stuck or
incorrect turns, and resets to zero on a correct one.

### 3.4 Coverage

At planning time the model returns 6–9 essential objectives and any
prerequisites. Progress is only credited when the learner demonstrates an
objective. The learner can mark or reopen objectives; the mentor receives the map
on every turn so gaps steer the questioning.

### 3.5 Experiments

`/absorb?action=experiment` executes a model from `src/lib/sim.ts` with clamped
parameters. Numeric output is produced by the model and returned verbatim. The AI
receives the metrics but may not alter them.

### 3.6 Formalisation and mastery

`/formalize` returns terminology, equations, explanation, evidence types, and a
comparison with the learner's own derivation, plus retrieval and
unfamiliar-application questions with a rubric.

`/assess` grades answers against that rubric, records evidence, and promotes the
session to the master stage only when the score supports it.

### 3.7 No-provider behaviour

When the local engine is active:

- The mentor says it cannot judge the reasoning, offers the stage directive, and
  does not invent feedback.
- Advancement happens only on the recorded artefact each stage requires
  (e.g. an observation for `observe`, a run experiment for `experiment`).
- `/formalize` returns `503` explaining that no established account can be
  produced without a model. Nothing is fabricated in its place.
- `/assess` returns structural feedback with `score: null` when it cannot judge.

## 4. Environment isolation

Discovery restrictions apply **only** to `absorb` sessions with `mode:
"intuitive"`. Guided learning, every Brainstorm mode and both Forge modes keep
their own instructions:

- Brainstorm From Scratch may withhold indefinitely; Learn Intuitively may not.
- Forge never inherits Socratic or discovery rules.
- Guided learning always explains when asked.

## 5. Mode-aware context

Every request receives: the session's stored mode, the learner model snapshot
(strong / weak concepts, misconceptions, goals), the profession lens, the last
concatenated turns, and — for discovery — the coverage map, board, experiments
and hint level. Context is scoped to the session, so switching modes cannot leak
one mode's constraints into another.

## 6. Grading and evidence

- Independent assessment evidence outranks assisted practice.
- Unverified attempts are recorded with `verified: false` and never raise ability.
- Scores come from a rubric; `null` is returned when judgement is impossible.
- The Review Center schedules from demonstrated performance, and formats rotate so
  repetition cannot masquerade as understanding.

## 7. Multi-agent generative simulation contract (`src/lib/sim-agents.ts`)

Simulation Studio coordinates six specialists from the central agent registry:
`sim_director`, `domain_expert`, `model_architect`, `sim_engineer`,
`viz_designer`, and `sim_verifier`. Agents author and audit **specifications**;
they never execute unrestricted code and never invent numerical results.

1. **Director planning**: classifies complexity (`simple` | `standard` | `complex`)
   and assigns only the needed specialists, honouring `preferences.agentConfig`.
2. **Domain analysis** (when assigned): identifies governing principles, invariants
   (e.g. non-negativity), and edge regimes.
3. **Model design & Engineering**: formulates equations, state variables, parameter
   bounds and assumptions, then compiles expressions against `src/lib/expr.ts`.
4. **Visualization design**: configures trajectories, 2D phase-space portraits,
   causal stock-and-coupling diagrams, sensitivity views and clamped parameter presets.
5. **Independent Verification & Send-Back**: stress-tests every parameter at
   `min`, `max` and `0`, checks for dead parameters and violated constraints, and
   audits domain behaviour when an AI provider is connected. Flawed models are sent
   back (`up to 2 revision rounds`) before release; irredeemable models are blocked.
6. **Honest certification**: offline models pass deterministic mathematical and
   boundary verification (`mathematically-verified`, `scientificAccuracyVerified:
   false`) and are never labelled scientifically certified without domain verification.
7. **Deterministic reuse & Learning Q&A**: reopening or scrubbing runs
   `compileAndRun()` locally with zero AI calls. Learning Q&A passes actual computed
   metrics and sensitivities to the answering specialist.

Limits: up to 10 parameters, 8 state variables, 5 series, 600 samples, and
`|value| < 1e9`. The grammar supports arithmetic, powers, trigonometry, exp/log,
roots, min/max/clamp/logistic and the constants `pi`, `e`, `tau`.

When the local engine is active, the model can only come from mathematics the user
supplied (`fromUserEquation`). Otherwise the endpoint returns
`needs-relationships` and explains why nothing was invented.

Simulation output is never passed back through a language model to be "improved";
the explanation field is what the model wrote when the model itself was generated,
and the numeric metrics always come from the runner.

## 8. Shared memory contract (`src/lib/shared-memory.ts`)

All four environments share one memory. A user can import any of their own lessons,
thinking sessions, projects, simulations or notes into any other environment.

1. **Explicit and bounded** — only items the user ticks, at most 5, each frozen as a
   digest of at most 3 600 characters (11 000 per prompt).
2. **Framed honestly** — models are told it is the user's earlier work and may contain
   unverified reasoning; it must not be presented as established fact or as data. The
   Model Architect states which imported item shaped the model.
3. **Learner brain** — the simulation agents also receive strong/weak concepts, recorded
   misconceptions and goals so explanations fit what the learner already knows.
4. **No invention** — equations come only from what was written. An equation counts as
   `ready` only if it compiles unchanged in the safe grammar. Without a provider, the
   local engine never turns prose into a model.
5. **Stable** — the digest is stored with the session, so later turns, regeneration and
   Q&A use the same context even if the source changes or is deleted.
6. **Scoped** — every read is user-scoped; foreign ids return 404.
7. **Defaults are sacred** — verification repairs adjust slider bounds, never a default
   the user stated or imported.


## Agent-based debate execution

Debate participants resolve from the existing central registry plus owner-scoped
`personal_agents`. The full system identity is retained, and the registered provider,
model and tier are passed into the existing `generate()` infrastructure. Exact model
selection does not silently swap providers. An independent registered `judge` is never
allowed to sit as a participant.

The active transcript, positions, current stage and any explicitly supplied context
are sent on every turn. Live responses must contain valid prior contribution IDs;
cross-examination answers must cite their exact question. The Judge must evaluate
all and only the chosen participants. Tools are read-only and allow-listed; their
actual results are saved and available as provenance. Revoked permissions are checked
before resumed execution.

No external AI call is claimed when one did not happen. In live mode, an unavailable
provider or invalid response leaves the turn unfinished and preserves prior work.
Protocol preview is separately selected, labeled on every contribution, and yields
no substantive verdict. Controlled transport tests verify the contract but do not
claim external model performance. See `docs/DEBATES.md`.
