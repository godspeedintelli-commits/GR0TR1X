# gr0tr1x — product documentation

> Think better. Learn better. Grow faster.

gr0tr1x is an environment for becoming capable, not dependent. It has exactly
**three modules** — Absorb (learn), Brainstorm (think), Forge (build) — connected
by one shared model of what the learner can actually do.

---

## 1. Module and mode model

A **module** is a top-level environment. A **mode** is a way of working inside it.
Modes are first-class: they change the AI contract, the workspace and the record,
not just the wording.

### Absorb — where you learn

| Mode | What it is for | How the AI behaves |
| --- | --- | --- |
| **Guided Learning** | Efficient understanding of a topic at a chosen level. | Tutor builds the path, explains, gives examples, checks understanding, adapts difficulty, revisits prerequisites. |
| **Learn Intuitively** | Understanding something as an inventor or explorer would — by deriving it. | Mentor guides Observe → Wonder → Predict → Experiment → Discover → Hypothesize → Challenge → Derive → Formalize → Master, then teaches the established account and assesses mastery. |

**Learn Intuitively is not "never tell them".** It is a complete pedagogical arc:
discovery first, formalisation second, mastery third. The topic coverage map
guarantees the learner does not spend the whole session on one interesting corner
and never meet the rest. Numerical experiments always come from validated models.

### Brainstorm — where you think

| Mode | What it is for |
| --- | --- |
| **Collaborate** (`normal`) | Open collaboration: frame the problem, generate distinct options, weigh trade-offs, decide. |
| **From Scratch** | Derive something yourself. The mentor questions, checks and hints; it may withhold indefinitely. |
| **Socratic Sparring** | Stress-test a belief or decision: assumptions, counterexamples, evidence, cost of error. |
| **Strategic Planning** | Turn an ambition into a sequenced plan with skills, dependencies, risks and milestones. |
| **Research & Exploration** | Organise an investigation: question, source types, viewpoints, verification. |

### Forge — where you build

| Mode | What it is for |
| --- | --- |
| **Builder Mode** | Inspect, plan, implement, verify. Proposed changes land as reviewable versions you can restore. |
| **Learning Mode** | A programming tutor: explanations, questions and hints; you write the code. |

Mode choice is remembered per module. **Switching modes never destroys work** —
each session stores the mode it was created in, so history stays interpretable.

## 2. Why Learn Intuitively exists

Reading an explanation produces recognition. Deriving it produces ownership. But
pure discovery has two failure modes: learners get stuck, or they explore one
corner and never meet the rest.

Learn Intuitively is designed against both:

- **The arc terminates.** After the learner derives something defensible, the
  established terminology, equations, evidence and a comparison with their own
  derivation are presented. Explanations are never withheld permanently.
- **Coverage is planned.** 6–9 essential objectives are set at the start and
  tracked. Open objectives steer the questioning.
- **Experiments are real.** Simulations compute; the model never invents numbers.
- **Mastery is measured.** Retrieval questions and unfamiliar applications are
  graded and recorded as evidence — separately from "we discussed it".

## 3. The shared intelligence system

One learner model underpins every module. Concepts carry four independent scores
— recognition, explanation, application, transfer — plus attempts and evidence
records with sources. Ability only rises from verified evidence; unverified
attempts are logged as attempts.

Consequences:

- A recursion weakness found while building in Forge can target the next Absorb lesson.
- Review scheduling follows demonstrated forgetting, not a fixed deck.
- The Capability Portfolio exports claims with their evidence attached.
- Discussing a topic never awards mastery.

## 4. Interfaces

- Genesis dashboard: continue learning/thinking/building, goals, revision needs,
  discoveries, evidence-based recommendations.
- Review Center: spaced retrieval with rotating formats (recall, explain, apply, contrast).
- Assessment Lab: assisted and independent modes; no-AI attempts are the strongest evidence.
- Transfer Lab: apply a concept in a domain you did not learn it in.
- Simulation Studio: **agent-powered & generative**. A team of six specialists in
  the central agent system (Director, Domain Expert, Model Architect, Simulation
  Engineer, Visualization Designer and Verification Agent) plans, models,
  visualizes and stress-tests arbitrary user requests — sending flawed models back
  for correction before release and never releasing unverified models as
  scientifically accurate. Reopening a saved simulation reuses its stored artifact
  with version history, snapshots, multi-view diagrams and specialist Q&A.
- Goal Compiler, Missions, Vault, Portfolio, Agent Studio, Agent Universe.
- Settings, Memory & Privacy, universal light/dark and reduced motion.

## 4a. Appearance and continuity

Appearance is a single, user-level setting in **Settings** — light or dark, plus
reduced motion. It applies to every module at once and persists across navigation,
reloads and sessions. Modules do not own independent themes.

The left navigation pane collapses to an icon rail (toggle in the sidebar header, or
press `[`) and stays that way across modules and reloads. It is a per-device
preference; icons remain labelled for assistive technology, and phones keep the
slide-over drawer.

Each module remembers its own selected mode per user. Changing modes never
disturbs existing sessions, and starting a new session never resets the choice.

## 4b. Learning experiments

Experiments inside Learn Intuitively use the learner's own generated simulations.
If none exist yet, the workspace says so and links to the studio rather than
offering a fixed set of demos.

## 4c. Shared memory and premium simulation

gr0tr1x has one memory, not four. In **Absorb, Brainstorm, Forge and Simulation Studio**
an optional *Import from your sessions* panel lets you pull in any lesson, thinking
session, project, simulation or saved note as context — for example, build a simulation
from a lesson, turn a simulation into a thinking session, or start a project from both.
You pick what is shared, see exactly what the agents will read, and can click equations
found in those sessions to drop them into your request. Imports are frozen with the new
session, only ever come from your own workspace, and never count as proof that anything
is true.

Simulation Studio is a **premium surface** (open while testing). The shared memory and
the three modules stay free; only building and editing simulations is gated.

## 5. Design language

Three personalities, one system: Absorb is calm and focused; Brainstorm is
exploratory and analytical; Forge is a professional workspace. Mode selectors are
compact but unmistakable — icon, name, one-line description, clear selected state
and a per-mode accent. Motion is meaningful and can be reduced globally.

## 5a. Settings and AI providers

Settings is one professional surface with sections for appearance, AI providers, model
routing, learning defaults, memory, plan and data. It is **not** premium: connecting
Groq, OpenRouter, NVIDIA NIM or any compatible endpoint, and choosing which model
answers each kind of request, is available to everyone — including guest workspaces.

Keys are encrypted at rest, never shown after saving and never sent to the browser.
Model choices affect real requests everywhere (Absorb, Brainstorm, Forge, registered
agents, Simulation Studio and debates), with provider fallbacks and an honest labelled
local mode when nothing is connected. See `docs/PROVIDERS.md`.

Sign-in is currently dormant for testing: `/login` returns you to the workspace and
the real form is preserved but not loaded. See `PREMIUM_AND_AUTH.md`.

## 6. Principles

1. Help people become capable, not dependent.
2. Minimum assistance necessary for progress.
3. Never fabricate evidence, execution or research.
4. Keep the human doing the important thinking.
5. Preserve the learner's work, and make its history legible.

## 7. Access

- **Open mode** (`OPEN_MODE=1`): per-browser guest workspaces, no sign-in required.
- **Premium surfaces** (Settings, Agent Studio, Agent Universe) are premium but
  currently open for testing (`PREMIUM_TEST_MODE=1`).

See `PREMIUM_AND_AUTH.md` for the exact switch and SQL to change either.


## Agent debates, within the existing modules

Absorb debates explanations; Brainstorm debates ideas and strategies; Forge debates
technical decisions. The same six-stage debate engine appears through an **Agent
debate** button inside each module. Users pick registered agents, assign roles and
perspectives, and control pause/resume, continue, repeat and skip. The independent
Judge evaluates the exchange rather than advocating a position.

Each contribution links to the earlier argument it addresses. Saved turns survive
navigation and reloads; repeated attempts and downstream superseded rounds are
archived rather than deleted. The original workspace drafts stay mounted when the
debate experience is opened.

Premium users may create personal agents in Agent Studio and select their own
agents for debates. The existing testing bypass opens that access during testing;
prebuilt-agent debates are available without Premium. Explicit protocol preview is
available without model credentials and is never presented as a live AI debate.
