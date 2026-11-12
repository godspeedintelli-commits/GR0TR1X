# gr0tr1x Project Architecture Overview

## 1. Directory Structure

```
C:/Users/admin/GR0TR1X/
├── .git/                        # Git repository
├── .next/                       # Next.js build output
├── node_modules/                # Dependencies
├── src/                         # Source code
│   ├── app/                     # Next.js app router pages
│   ├── components/              # UI components (React)
│   ├── db/                      # Drizzle ORM schema
│   │   └── schema.ts            # Full database schema
│   ├── lib/                     # Core libraries
│   │   ├── modes.ts             # Mode registry (3 modules, many modes)
│   │   ├── agents.ts            # Agent definitions (22 agents)
│   │   ├── routing.ts           # Request routing engine
│   │   ├── ai.ts                # AI generation pipeline
│   │   ├── model-router.ts      # Provider/model routing
│   │   ├── shared-memory.ts     # Cross-module shared memory
│   │   ├── providers.ts         # Provider management
│   │   ├── secret-vault.ts      # AES-256-GCM encrypted keys
│   │   ├── local-json.ts        # Local engine scaffolds
│   │   ├── expr.ts              # Safe expression grammar
│   │   ├── request-context.ts   # AsyncLocalStorage context
│   │   ├── types.ts             # Shared type definitions
│   │   ├── pedagogy.ts          # Teaching/learning logic
│   │   ├── gen-sim.ts           # Simulation generation
│   │   ├── sidebar.ts           # Navigation sidebar
│   │   └── premium.ts           # Premium features
│   ├── db/schema.ts             # Database tables (29+ tables)
│   └── …                        # Other lib files
├── docs/                        # Documentation
│   ├── PROVIDERS.md             # Provider configuration docs
│   ├── PRODUCT.md               # Product overview
│   ├── AI.md                    # AI system docs
│   └── DEBATES.md               # Debate system docs
├── STATE.md                     # Current system state
├── AGENTS.md                    # Agent map and AI contract
├── package.json                 # Project metadata and scripts
└── .env                         # Environment configuration
```

## 2. Mode System

### Structure
- **Three modules**: `absorb`, `brainstorm`, `forge`
- Each module has its own mode registry
- Modes are pure data: `{ id, module, label, short, description, kind, icon, accent, badge? }`

### Module Mode Definitions

**Absorb** (2 modes):
- `guided` (DEFAULT) — Guided Learning: tutor builds path: explain, example, check understanding, adapt
- `intuitive` — Learn Intuitively: discover first, then meet formal version; covers whole topic

**Brainstorm** (5 modes):
- `normal` (DEFAULT, labelled "Collaborate") — Open collaboration
- `scratch` — From Scratch: mentor questions/hints, never answers
- `sparring` — Socratic Sparring: assumptions tested, counterexamples
- `strategy` — Strategic Planning: ambition → sequenced plan
- `research` — Research & Exploration: investigate subject, organize evidence

**Forge** (2 modes):
- `builder` (DEFAULT) — Builder Mode: inspect, plan, implement, verify
- `learning` — Learning Mode: programming tutor: hints/questions, user writes code

### Key Functions
- `MODES[module]` — Complete mode registry
- `DEFAULT_MODE[module]` — Default mode per module: `guided`, `normal`, `builder`
- `getMode(module, id)` — Find mode by id, fallback to first
- `isValidMode(module, id)` — Validate mode existence
- `modesFor(module)` — Return all modes for a module

### Mode Persistence
- Each session stores its own mode in `preferences.modes` (JSONB in database)
- `PATCH /api/gx?resource=preferences&action=update` validates mode id against registry
- Forge project-level mode persists on the project itself
- localStorage is only first-paint cache; server value persists

### Learn Intuitively Discovery Stages
Ten stages in order: Observe → Wonder → Predict → Experiment → Discover → Hypothesize → Challenge → Derive → Formalize → Master
- `FORMALIZE_STAGE` = index 8, `MASTER_STAGE` = index 9
- `mayExplain(stageIndex)` — Allows explanation from Formalize onward
- `HINT_LADDER` — 8-step hint escalation ladder
- Rules enforced in discovery logic: before Formalize, cannot state established explanation; exactly one question per turn; incorrect reasoning cannot advance stage

## 3. Agent System

### Agent Definitions (22 agents in `AGENTS`)
Each agent has: `id`, `name`, `purpose`, `capabilities`, `accent`

Key agents:
- `orchestrator` — Task routing, context assembly, handoff management
- `tutor` — Teaches in Absorb; builds paths, scaffolding, retrieval practice
- `thinker` — Works with user in Brainstorm; frames problems, generates options
- `mentor` — Guides From Scratch derivations without handing over answer
- `challenger` — Sparring partner; finds load-bearing assumptions
- `strategist` — Turns ambitions into sequenced plans
- `researcher` — Organizes investigation, source framing
- `architect` — Codebase understanding, structural change planning
- `engineer` — Implements changes in Forge
- `examiner` — Builds assessments measuring ability
- `judge` — Evaluates debates impartially
- `curator` — Maintains learner memory, review scheduling
- `sim_director` — Simulation Studio triage & coordination
- `domain_expert` — Domain accuracy, conservation laws
- `model_architect` — Designs simulation equations & state variables
- `sim_engineer` — Converts math blueprint to safe expression grammar
- `viz_designer` — Interactive graphs, phase portraits, diagrams
- `sim_verifier` — Stress-tests calculations, constraints

### Agent Routing Mappings
- `ENVIRONMENT_AGENT` maps environments to default agents:
  - `absorb` → `tutor`
  - `brainstorm` → `thinker`
  - `scratch` → `mentor`
  - `sparring` → `challenger`
  - `strategy` → `strategist`
  - `research` → `researcher`
  - `forge_learning` → `tutor`
  - `forge_builder` → `engineer`
  - `assessment` → `examiner`
  - `review` → `curator`
  - `goals` → `strategist`
  - `missions` → `orchestrator`
  - `sim` → `sim_director`

- `AGENT_TASK` maps agents to task kinds for model tier selection

### Routing Engine (`routing.ts`)
Seven techniques in evaluation order:
1. **Explicit override** — `@mention` or "ask the tutor" wins immediately
2. **Environment affinity** — +6 bonus if request surface maps to agent
3. **Intent keyword scoring** — Phrase matches +2, single tokens +1
4. **Capability matching** — +0.5 per matched capability term
5. **Availability filter** — Disabled agents removed before scoring
6. **Tier selection** — Reasoning tasks use "strong" model, routine uses "fast"
7. **Single-agent default** — Orchestrator keeps work rather than delegating

`routeRequest()` returns: agent, agentName, task, tier, technique, confidence, rationale, full score breakdown

### Prompt Assembly (`buildAgentPrompt`)
System prompt constructed in order:
1. Identity (agent name, purpose, capabilities)
2. Environment rules (persona for mapped task)
3. Non-negotiable honesty rules (cannot override)
4. Owner instruction (from Agent Studio)

Honesty rules that no owner instruction can override:
- Never fabricate sources, citations, studies, measurements or simulation output
- Never claim code was executed, tested or verified unless it was
- Never award mastery for a topic merely discussed
- Uncertainty must be labelled, not smoothed over

## 4. AI Call System

### Task kinds: `teach | think | mentor | challenge | code | review | assess | plan | research | grade | synthesize`

### Provider Resolution
- `resolveProvider(task)` — Determines openai/anthropic based on env vars and available keys
- `modelSet(provider)` — Returns `{ fast, strong }` model names per provider
- `COMPLEX_TASKS` — Tasks that use "strong" tier by default

### AI Generation Pipeline (`ai.ts`)
1. Determine task and tier (complex → strong, routine → fast)
2. Build system prompt from PERSONAS[task] + optional custom system
3. Call `candidatesForTask()` to get provider chain
4. Try each candidate in order; fall through to local engine if all fail
5. Local engine never fabricates — provides honest scaffolds

### Provider Chain Resolution (`model-router.ts`)
Order of precedence:
1. Agent's own Studio configuration (providerId)
2. Saved per-purpose route in preferences
3. Workspace default provider
4. User-ordered fallbacks
5. Any other enabled provider (MRU order)
6. Server environment providers
7. Local engine (last resort)

### Encrypted Keys
- API keys stored as AES-256-GCM ciphertext in `ai_providers` table
- `secret-vault.ts` handles encryption/decryption with `APP_ENCRYPTION_KEY` or generated `master.key`
- API keys never displayed; only masked hints returned
- Base URLs validated against SSRF (private IP ranges blocked)

## 5. Database Schema (29+ tables)

Core tables:
- `users` — User accounts with display name, lens, plan, theme settings
- `auth_sessions` — Authentication tokens
- `preferences` — User preferences including modes, provider configs, model routes
- `ai_providers` — Provider API keys (encrypted), models, status tracking
- `goals` — Learner goals with roadmaps
- `knowledge_nodes` / `knowledge_edges` — Structured knowledge graph
- `evidence` — Learning evidence records
- `misconceptions` — Tracked misconceptions
- `absorbSessions` — Absorb mode sessions
- `brainstormSessions` — Brainstorm mode sessions
- `forgeProjects` — Forge projects
- `vaultItems` — Vault storage
- `assessments` — Assessment items and results
- `missions` — Mission steps
- `reviewItems` — Review center items
- `simulations` — Simulation definitions
- `generatedSimulations` — Generated simulation instances
- `agentRuns` — Agent execution history
- `events` — Event log
- `personalAgents` — User-owned personal agents
- `debates` — Debate records

Key JSONB columns:
- `preferences.modes` — Per-module mode selections
- `preferences.providerFallbacks` — Fallback provider order
- `preferences.modelRoutes` — Per-purpose model routing
- `preferences.agentConfig` — Agent Studio configurations
- `preferences.customLenses` — Custom lens definitions

## 6. Shared Memory System

### Architecture
- **Any module can import any session**: Absorb, Brainstorm, Forge, Simulation Studio
- Maximum 5 imports per session
- Each import is a frozen, size-capped digest (≤3,600 chars each, ≤11,000 in prompt)
- Imports stored with new session; later turns reuse original, deleting/editing original doesn't change existing sessions

### Import Mechanics
- `resource=brain` lists importable items with kind filter
- `importRefs: [{kind, id}]` accepted by create routes (`absorb`, `brainstorm`, `forge`, `sim generate`)
- Simulation memory uses `sim memory` for existing simulations
- Each import kind stores differently: Absorb → `sources` (kind `imported:<kind>`), others → `imports` column

### Prompt Framing
- Shared memory framed as "the user's own earlier work," never as verified fact
- `MEMORY_DIRECTIVE` in `sim-agents.ts` frames it for simulation agents
- Simulation agents also receive learner model (strong/weak/mistakes/goals)

### Equation Extraction
- `extractEquations()` finds derivatives/function forms even inside sentences
- Each equation flagged `ready` if compiles unchanged in safe grammar
- Never invents equations; offline with no runnable equation → `needs-relationships` + hint

### Authorization
- Every lookup: `WHERE id = ? AND user_id = ?`
- Another user's id returns 404; malformed ids/kinds return 400
- Simulation cannot import itself

### Privacy
- Only user's own workspace
- Content leaves server only when AI provider configured and user initiates action

## 7. Simulation System

### Agent Pipeline
Workflow: `User request → Simulation Director → (Domain Expert) → Model Architect → Simulation Engineer → (Visualization Designer) → Verification Agent → User preview → Saved simulation`

### Dynamic Specialist Assignment
- **Simple** (single equation): 4-agent pipeline — `sim_director`, `model_architect`, `sim_engineer`, `sim_verifier`
- **Standard**: Engages additional specialists
- **Complex** (coupled systems): All six specialists

### Safe Deterministic Execution
- Only executable form: expression grammar in `expr.ts`
- No `eval`, no `Function`, no unrestricted code
- ODE systems integrate deterministically with RK4 up to 600 samples

### Verification & Send-Back
- `Verification Agent` independently tests: compilation, baseline finiteness, parameter extremes (min/max/0), dead/unused parameters, stated positivity/bound constraints
- If AI provider connected: also tests scientific domain behaviour
- Flawed blueprints sent back (`status: "sent-back"`) to Model Architect/Simulation Engineer for correction
- Irredeemable models blocked (`verification-failed`), never saved

### Honest Scientific Accuracy
- Without AI domain model: marked `mathematically-verified`, `scientificAccuracyVerified: false`
- Never certified as scientifically accurate without verification

### Persistence & Learning Interaction
- Reopening runs `compileAndRun()` on stored spec with zero AI calls
- Version history snapshots prior states on edit/modification/regeneration
- Supports restoration of prior versions
- Learners can ask simulation specialists questions grounded in live computed metrics
- Can request verified assumption/equation modifications (`action=ask`)

## 8. Provider Routing

### Chain Resolution (from model-router.ts)
1. Agent's own Studio configuration
2. Saved route for request's purpose
3. Workspace default provider
4. User-ordered fallbacks
5. Remaining enabled providers (MRU order)
6. Server environment providers
7. Local engine (never impersonating a model)

### User Context
- Acting user arrives through `AsyncLocalStorage` (`request-context.ts`)
- Set once in `/api/gx`
- All modules inherit routing automatically
- `executeRegisteredAgent` honors per-agent `providerId`

## 9. Key Honesty & Failure Behaviors

### Never Fabricate
- AI outputs labeled as such; never claim verification
- Local engine states cannot judge, offers stage directive
- Simulations marked `mathematically-verified` only if actually verified

### Fallback Behavior
- `generate()` tries: provider1 → provider2 → local engine
- If no provider: explicit message about unavailable provider
- If no config: message to add provider in Settings

### Mode-Specific Failure
- Learn Intuitively without provider: returns 503 with explanation, doesn't invent scientific account
- Assessment without provider: no hints or worked solutions

## 10. How to Add a New Mode (from AGENTS.md)

1. Add entry to `MODES[module]` in `src/lib/modes.ts` (unique id, label, description, icon, accent)
2. Teach server: extend enum/validation and branch on stored mode
3. Add mode-specific instructions in `src/lib/ai.ts` or `src/lib/discovery.ts`; never reuse discovery restrictions outside discovery
4. Persist mode on session at creation so history stays interpretable
5. Add tests/verification for: mode isolation, session preservation, mode's AI contract enforced
6. Update `STATE.md`, `docs/PRODUCT.md`, `docs/AI.md`

## 11. Agent-Based Debate Integration

- **Judge** agent joins prebuilt roster
- Personal agents stored in `personal_agents`, resolved alongside `AGENTS` by `agent-runtime.ts`
- Agent Studio, Agent Universe and debates use same resolver
- No separate debate agent catalogue
- `debate-engine.ts` implements six stages, validates direct contribution references
- `api/debate-handlers.ts` persists every turn with lease and cursor
- `DebateWorkspace.tsx` reused through `ModuleWorkspace`
- Personal-agent ownership, Premium access, disabled agents, revoked tools enforced server-side

---

## Key Files Summary

| File | Purpose |
|------|---------|
| `src/lib/modes.ts` | Mode registry (MODES, DEFAULT_MODE, getMode, isValidMode, modesFor) |
| `src/lib/agents.ts` | Agent definitions (AGENTS, SIM_AGENT_IDS, ENVIRONMENT_AGENT, AGENT_TASK) |
| `src/lib/routing.ts` | Request routing engine (ROUTING_TECHNIQUES, routeRequest, buildAgentPrompt) |
| `src/lib/ai.ts` | AI generation pipeline (generate, PERSONAS, task kinds) |
| `src/lib/model-router.ts` | Provider chain resolution (candidatesForTask, resolveCandidates, callProvider) |
| `src/lib/shared-memory.ts` | Cross-module shared memory (listMemoryItems, memoryBlock, extractEquations) |
| `src/lib/secret-vault.ts` | AES-256-GCM encrypted key storage |
| `src/lib/providers.ts` | Provider management and discovery |
| `src/db/schema.ts` | Full database schema (29+ tables) |
| `docs/AI.md` | AI system documentation |
| `docs/PROVIDERS.md` | Provider configuration docs |
| `STATE.md` | Current system state |
| `AGENTS.md` | Agent map and AI contract |

## Environment Configuration

Key environment variables (from `.env` and `src/lib/`):
- `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` — Provider API keys
- `OPENAI_MODEL_FAST`, `OPENAI_MODEL_STRONG` — OpenAI model names
- `ANTHROPIC_MODEL_FAST`, `ANTHROPIC_MODEL_STRONG` — Anthropic model names
- `AI_PROVIDER` — Default provider (openai/anthropic)
- `APP_ENCRYPTION_KEY` — Key encryption (hex 32 bytes or 8+ char string)
- `ALLOW_PRIVATE_PROVIDER_HOSTS` — Allow private host providers