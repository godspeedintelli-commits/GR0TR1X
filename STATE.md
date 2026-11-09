# STATE.md — implementation status

Last updated with **Settings & AI Provider Management** (plus dormant sign-in).

## Shipped and verified

### Environments (exactly three)

| Module | Modes | Status |
| --- | --- | --- |
| Absorb | `guided`, `intuitive` | ✅ both working, sessions coexist |
| Brainstorm | `normal` (Collaborate), `scratch`, `sparring`, `strategy`, `research` | ✅ all five create and persist |
| Forge | `builder`, `learning` | ✅ switchable per project, work preserved |

### Learn Intuitively (`/absorb`, mode `intuitive`)

- ✅ Ten-stage discovery rail: Observe → Wonder → Predict → Experiment →
  Discover → Hypothesize → Challenge → Derive → Formalize → Master.
- ✅ Coverage map generated per topic (6–9 essential objectives) with editable status.
- ✅ Prerequisite checklist recorded at planning time.
- ✅ Discovery board: observations, assumptions, discoveries, reconstructed misconceptions.
- ✅ Verified experiments via `src/lib/sim.ts` (9 models), prediction captured,
  numeric results computed (e.g. pendulum period `2.006 s` at L=1 m).
- ✅ Escalating hints (8 levels), reset on progress.
- ✅ Formalisation gate: refused before a discovery
  (`409 Not yet — make a discovery in your own words first`).
- ✅ Mastery check: retrieval + unfamiliar applications, scored and written to the learner model.
- ✅ Distinct from Guided Learning in UI, prompts, storage and evaluation.
- ✅ Guided Learning unchanged (`verdict` never appears; discovery field stays `null`).

### Mode selectors

- ✅ Shared accessible component (`role="group"`, `aria-pressed`, keyboard focus rings).
- ✅ Visible name, short description, selected state and per-mode accent.
- ✅ Persisted per module (`gr0tr1x_mode_<module>`), and per project in Forge.
- ✅ Switching never deletes sessions; Forge keeps files, messages and versions.

### Retained from earlier work

- ✅ Genesis dashboard derived from real activity.
- ✅ Brainstorm findings labelled fact/opinion/assumption/hypothesis/uncertainty.
- ✅ Forge reviewable versions + restore; no fake execution claims.
- ✅ Review Center (SM-2 style scheduling, rotating formats).
- ✅ Assessment Lab (assisted vs independent kept separate).
- ✅ Transfer Lab, Simulation Studio, Goal Compiler, Missions, Vault, Portfolio.
- ✅ Agent Studio (per-agent enable/instruction/tier, real test runs).
- ✅ Agent Universe (prompt inspector + routing techniques + live router test).
- ✅ Universal light/dark and reduced-motion (single writer: `src/lib/theme.ts`).
- ✅ Settings, Memory & Privacy, export/delete.
- ✅ Premium gating for Settings / Agent Studio / Agent Universe — currently in
  **test mode** (`PREMIUM_TEST_MODE=1`). See `PREMIUM_AND_AUTH.md`.
- ✅ Open mode — per-browser guest workspaces (`OPEN_MODE=1`). See the same file.

### Data compatibility

- `absorb_sessions.mode` defaults to `guided`; existing rows were untouched.
- `absorb_sessions.discovery` is nullable; guided sessions keep it `null`.
- No table was dropped or renamed. No Brainstorm/Forge rows migrated.

## Verification performed (this change)

| Requirement | Evidence |
| --- | --- |
| Learn Intuitively ≠ Guided | separate creation path, `mode` persisted, discovery state only on intuitive |
| No premature answers | stage directive + `mayExplain()` gate; formalize blocked (409) pre-discovery |
| Hints escalate | hint levels 2 → 3 → 4 returned distinct ladder steps |
| Coverage maintained | objectives editable, progress `1/6` persisted |
| Established explanation eventually | `formalize` action + mastery assessment; without a provider it returns an explicit 503 rather than fabricating |
| All existing modes accessible | all five Brainstorm modes created; Forge both modes |
| Mode switching preserves sessions | Brainstorm history held all five; Forge kept name/messages across switches |
| Exactly three main modules | `absorb`, `brainstorm`, `forge` |
| Existing functionality intact | 18 API resources returned 200; all pages 200 |

## Known limitations (honest)

- Without `OPENAI_API_KEY`/`ANTHROPIC_API_KEY`, the local engine cannot judge
  discovery reasoning. It says so, advances only on recorded artefacts, and
  refuses to invent formal explanations or grades.
- Mode selection is stored per browser (`localStorage`) rather than synced to the
  account, so it is intentionally device-scoped; sessions themselves are
  server-side and follow the account.
- The premium gate is open for testing by design.


## Appearance, modes and simulation (latest change)

### One appearance source of truth
- ✅ The workspace theme toggle was **removed** from the module header. Settings is
  the only place appearance changes (`/settings#appearance`).
- ✅ `src/lib/theme.ts` is the sole writer of `data-theme` / `data-motion`
  (plus the pre-paint bootstrap in `layout.tsx`).
- ✅ Theme is stored per user in `preferences.theme` and adopted from `/api/auth`
  on every module load, so it survives navigation, reloads and new sessions.
- ✅ Verified: `PATCH preferences {theme:"dark"}` persists; `/api/gx?resource=preferences`
  and `/api/auth` both still report `dark` afterwards; the pre-paint script ships on
  every page (checked `/`, `/absorb`, `/brainstorm`, `/forge`, `/sim`, `/settings`,
  `/login`, `/agents`); no page keeps independent theme state.
- ✅ Fixed a revert bug: the account value now only fills a gap — a locally chosen
  theme always wins, so dark cannot flip back to light on navigation or reload.
- ✅ Test mode is now lock-immune: while `PREMIUM_TEST_MODE=1` the client gate ignores
  the "preview locked" flag, and the Settings toggle is disabled, so testing can
  never be blocked by a paywall.

### Modes are per-user preferences
- ✅ `preferences.modes` stores `{absorb, brainstorm, forge}` independently.
- ✅ `useModuleMode()` reads the account value (localStorage only as a first-paint
  cache) and writes on explicit selection. Invalid ids are rejected server-side.
- ✅ Verified: setting all three modes independently retained each value; starting
  new sessions never resets a mode; the navigation between modules does not change
  either selection.

### Generative Simulation Studio
- ✅ The hardcoded catalogue (`src/lib/sim.ts`, 9 fixed models) is **deleted**.
- ✅ Studio is now: request → generated structured spec → grammar validation →
  numerical validation → saved library → interactive run.
- ✅ Safe execution: `src/lib/expr.ts` is a hand-written recursive-descent parser
  and evaluator (no `eval`, no `Function`, no generated code executed).
- ✅ `generated_simulations` stores id, user, request, spec, version, model source,
  experiments, timestamps.
- ✅ Opening a simulation runs the **stored** spec (`reused: true`); generation is
  only called on explicit generate/regenerate — verified `version`/`updatedAt`
  unchanged after reopening.
- ✅ Library: search, rename, duplicate, edit model (validated), regenerate
  (version bump), delete, save/load parameter configurations.
- ✅ Learn Intuitively experiments now run **the user's generated simulations**
  (`provider: validated-simulation`) instead of fixed models.
- ✅ Honest failure: with no provider, plain-language requests return
  `needs-relationships` rather than a fabricated model; requests containing their
  own equations are compiled by the equation parser.

### Verification performed
| Requirement | Evidence |
| --- | --- |
| Theme changes globally | single writer + server adoption; DB `theme=dark` retained |
| No workspace toggle | `grep toggleTheme src/components/Shell.tsx` → 0 |
| Theme survives navigation/reload | account value re-adopted on every load |
| Independent module modes | all three stored simultaneously |
| New session keeps mode | mode lives in preferences, not session creation |
| Unsupported topics | `needs-relationships` / `unsupported` with explanation |
| Auto-persisted | generation returns a saved row immediately |
| Reopen ≠ regenerate | `reused: true`, version/timestamp unchanged |
| Configurations persist | `save-experiment` stored on the row |
| No catalogue | `src/lib/sim.ts` removed; only generic engine remains |

### Known limitation (honest)
Without `OPENAI_API_KEY`/`ANTHROPIC_API_KEY`, generation is limited to models the
user states mathematically (the equation parser). Plain-language requests are
refused with guidance rather than invented. Open the same studio with a provider
key and the full generation path activates; validation, storage, library and
execution are identical.

## Agent-Powered Simulation Studio (latest change)

- ✅ Registered six simulation specialists in the central `AGENTS` registry (`src/lib/agents.ts`), `ENVIRONMENT_AGENT.sim`, `AGENT_TASK`, and `src/lib/routing.ts`:
  `sim_director`, `domain_expert`, `model_architect`, `sim_engineer`, `viz_designer`, `sim_verifier`. All 17 agents appear in Agent Universe and Agent Studio.
- ✅ Implemented `src/lib/sim-agents.ts` reusing `buildAgentPrompt`, `generate`, `preferences.agentConfig`, and `logAgentRun`.
- ✅ **Dynamic complexity triage**: verified `y(x) = sin(x) * exp(-x/10)` classified as `simple` (4 agents assigned; `domain_expert` and `viz_designer` skipped), while coupled predator-prey ODEs classified as `complex` (all 6 agents assigned).
- ✅ **Verification send-back loop & release blocking**: verified `f(x) = 10 / r + x with r in [-5, 5]` failed Round 1 boundary stress test at `r=0`, was sent back (`status: "sent-back"`), repaired to `r in [0.2, 5]` in Round 2, and approved; verified `f(x) = 1 / (x - x)` was blocked (`verification-failed`) and never saved to the library.
- ✅ **Honest accuracy certification**: offline equation-compiled simulations carry `status: "mathematically-verified"` and `scientificAccuracyVerified: false` — unverified models are never released as scientifically accurate.
- ✅ **Reusable interactive visualizations** (`src/components/SimVisuals.tsx`): Trajectories/Curves, 2D Phase-Space Portrait, Animated System Flow & Coupling Diagram, Parameter Sensitivity view, and axis playback scrubber.
- ✅ **Persistence, Version History & Learning Q&A**: additive columns (`viz`, `verification`, `collaboration`, `versions`, `chat`) on `generated_simulations`; verified reopening makes zero `agent_runs` calls (`reused: true`); verified `@sim_verifier` Q&A, assumption/equation modification (`v1 → v2`), and version restoration (`restore-version`).
- ✅ Preserved exactly three main modules (`absorb`, `brainstorm`, `forge`).

## Premium Simulation Studio + shared memory (latest change)

- ✅ `simulationStudio` added to the premium registry; page, API (`402`) and Absorb
  simulation experiments are gated. Open while `PREMIUM_TEST_MODE=1`. Verified on an
  isolated `PREMIUM_TEST_MODE=0` instance: free user → `402` on `sim`, `200` on `brain`
  and Absorb; after `UPDATE users SET plan='premium'` → `200`. PRO tags in the nav.
- ✅ **Shared memory / "shared brain"** (`src/lib/shared-memory.ts`, `resource=brain`):
  lessons, thinking sessions, projects, simulations and notes are importable into
  **all four** environments (verified: Brainstorm, Forge, Absorb guided + intuitive and
  Simulation Studio each stored their imports, including a simulation imported into a
  lesson, thinking session and project).
- ✅ Additive columns: `imports` on `brainstorm_sessions`, `forge_projects`,
  `generated_simulations`. Absorb reuses `sources` with kind `imported:*`.
- ✅ Shared `ImportPicker` (search, type filter, ≤5 selection, "what will the agents
  read?", clickable equations, privacy note) used on all four create panels, plus a
  **Shared memory** panel on each simulation (attach / remove; duplicate keeps it).
- ✅ Authorization verified: another user importing my lesson → `404`; bad id/kind →
  `400`; >5 → `400`; another user's `sim memory` → `404`; self-import ignored.
- ✅ Equations the user wrote inside a lesson sentence are found (`dN/dt = r*N*(1 - N/K)`,
  `ready: true`); imported equations make the offline path usable without inventing any.
- 🐛 Fixed while testing: the verification **repair** loop had silently moved a
  user-stated default (`b=0.04` → `0.05`). Repairs now only adjust bounds; verified the
  defaults `a=0.8, b=0.04, P(0)=5` are preserved.
- ⚠️ Not exercised without a provider key: the model-side use of `sharedMemory` (it is
  present in every Director / Domain Expert / Architect / Q&A / lesson / thinking /
  project payload; offline the local engine ignores prose by design).

## Collapsible left navigation pane

- The sidebar collapses to a 78px icon rail on wide screens and expands to 256px,
  via a toggle in the brand row (also bound to `[`). It is a real button with
  `aria-expanded` and `aria-controls`.
- Choice is device-scoped (`localStorage: gr0tr1x_sidebar_collapsed`) and applied to
  `<html data-sidebar>` by the existing pre-paint bootstrap, so first paint is already
  correct — no flash and no hydration mismatch. Collapsed visuals are entirely
  CSS-driven; the React tree renders the same markup either way.
- Labels/hints/PRO chips are hidden while collapsed, but every link keeps an
  `aria-label` and a native tooltip, so icons remain named and reachable. Premium
  surfaces still show as an accent dot.
- Mobile is untouched: under 760px the toggle is hidden, the collapsed preference is
  ignored, and the existing off-canvas drawer (open, overlay, close on navigation)
  still behaves as before. Reduced motion suppresses the width transition.
- Verified by `tests/sidebar.browser.spec.ts` (2 Playwright tests): settled computed
  widths, hidden labels, named links, persistence across client navigation and a
  reload, the `[` shortcut, typing `[` in a field not toggling, and the phone drawer
  still sliding off-screen. Full suite: 9 browser tests and 18 node tests pass.

## Next candidates

1. ~~Sync the selected mode to `preferences`~~ — done.
2. Per-mode coverage templates for common subjects (physics, programming, economics).
3. Assessment Lab → Learn Intuitively hand-off when a mastery check is weak.
4. Optional diagram generation for the observation area (validated SVG, not prose).


## Agent-Based Debate System — current implementation

- Added an Agent debate workspace inside each of the three existing modules.
- Six saved stages: opening, rebuttal, cross-examination (questions then answers),
  revision, closing and independent Judge evaluation.
- Registered identities retain instructions, capability lists, tool permissions
  and provider/model/tier configuration. Personal agents are owned records in the
  central registry, created and managed in Agent Studio; Premium checks run server-side.
- Every turn persists before the next starts. Cursor/lease checks prevent duplicate
  commits; pause/reload/resume, repeat archives and explicit skipped stages work.
- Personal agents appear in Agent Universe. Real or preview executions use its
  existing `agent_runs` history. Debates appear in shared history and data export.
- Schema is additive: `personal_agents`, `debates`; existing sessions untouched.
- Unit/database tests: 10 passed, including concurrent requests, ownership,
  subscriptions, configured-model transport, cross-exam references, tools,
  in-flight pause/skip and provider-failure recovery.
- Browser checks: 4 passed—desktop six-stage lifecycle and saved reopen, mobile
  integration in all three modules, personal-agent creation/reuse, and global dark
  appearance. Cross-round response links navigate to the referenced stage.
- Final production validation: route type generation, TypeScript, production build
  and the platform startup/healthcheck are run after all source changes.
- Live argument quality was NOT tested against an external provider: the sandbox
  has no model key. Controlled provider-response tests and explicit protocol preview
  test the orchestration honestly. A failed live call never inserts a fabricated turn.

Detailed operating contract and test commands: `docs/DEBATES.md`.


## Settings redesign, AI providers and dormant sign-in — current state

### Sign-in removed for testing, kept dormant
- `/login` is a server route: with `OPEN_MODE=1` it redirects to `/`. The previous
  form is preserved untouched at `src/app/login/AuthForm.tsx` and loaded only when
  `OPEN_MODE=0`.
- `POST /api/auth` register/login returns **423 `login-dormant`** while open mode is on;
  `logout`, `guest` and the session cookie still work.
- Nothing in the client redirects to `/login` any more. `api()` provisions/restores the
  device workspace once and retries; the shell never bounces. Privacy-page deletion now
  returns to `/` and its button reads "Release this device workspace" in open mode.
- Restore instructions: `PREMIUM_AND_AUTH.md`.

### Settings is a real settings surface
- Sectioned, deep-linkable (`#general`, `#providers`, `#models`, `#learning`,
  `#memory`, `#access`, `#data`), single visible section, sticky nav on desktop and a
  horizontal scroller on phones (asserted at 390px, no horizontal overflow).
- **Un-gated**: `settings` is no longer in `PREMIUM_FEATURES` and the page has no
  `PremiumGate`. Agent Studio / Agent Universe / Simulation Studio remain gated.
- Appearance is edited **only** here; verified that no other file writes the theme and
  that the choice survives navigation to `/forge` and back. Save failures now surface
  through the shared appearance hook instead of being swallowed.

### Providers and model routing
- New tables/columns (additive): `ai_providers`, `preferences.default_provider_id`,
  `provider_fallbacks`, `model_routes`. Existing prefs, sessions, debates and
  simulations are untouched; `drizzle-kit push` only added fields.
- Groq / OpenRouter / NVIDIA NIM presets at their documented base URLs, plus arbitrary
  custom OpenAI-compatible endpoints. Connect/disconnect, test, real `/models`
  discovery, manual model add, per-provider default model, edit, delete, enable,
  workspace default, and status (`ready` / `error` / `not tested`) with latency.
- Keys: AES-256-GCM at rest; masked hint only; redacted errors; SSRF-guarded base URLs.
  Model context/pricing are shown only when the endpoint reports them.
- 7 routing purposes wired into `generate()` through `AsyncLocalStorage`, so real
  requests in Absorb, Brainstorm, Forge, Simulation Studio and debates use the chosen
  provider/model, then the fallback chain, then labelled local scaffolds.
- Free-tier labels carry `verified: false` and point at the provider for limits.

### Verification
- 18 node tests pass (8 providers/security/routing + 10 debate), covering crypto
  round-trip, URL rejection list, no-raw-key in responses, redaction, discovery/manual
  merge rules, route persistence, real request shape (`chat/completions`, chosen model,
  bearer header), fallback order, total-failure labelling, and settings-not-premium.
- 7 Playwright tests pass, including connecting a genuinely unreachable endpoint and
  asserting the failure state, masked key, absence of the key in the DOM, model add,
  routing persisted across reload, and route release after delete.
- Two real defects were found and fixed by tests: manual-model addition wiped
  discovered models, and "set as default" sent no provider id (would have cleared it).

### Known limits (honest)
- No live provider key exists in this sandbox, so end-to-end generation quality with a
  real remote model is unverified; transport, payload and fallback behaviour are proven
  with controlled fetches, and the browser test proves the failure path is real.
- `APP_ENCRYPTION_KEY` is unset here, so the key file is used; the `.env.example`
  documents the preferred setting for multi-instance deployments.
- Private/LAN endpoints are blocked unless `ALLOW_PRIVATE_PROVIDER_HOSTS=1`.
