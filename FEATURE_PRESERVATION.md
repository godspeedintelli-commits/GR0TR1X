# FEATURE PRESERVATION & RECOVERY INVENTORY (`gr0tr1x`)

This document captures the forensic Phase 0 audit of the existing `gr0tr1x` codebase before UI redesign or schema expansion. Every existing route, API endpoint, database table, mode, agent, and capability is inventoried and preserved.

---

## 1. Existing Routes & Surfaces

| Route | Purpose | Current Status | Data Dependencies | Target UX & Preservation Plan | Verification Plan |
| --- | --- | --- | --- | --- | --- |
| `/` | Entry / Genesis control room | Working (currently card-heavy light theme) | `dashboard` API (`knowledgeNodes`, `goals`, `forgeProjects`, `vaultItems`, `absorbSessions`, `brainstormSessions`, `assessments`, `reviewItems`, `events`) | Redesign into clean **Source-First Workspace** entry offering **Option A — Add Sources** and **Option B — Start Blank**, plus compact drawer for recent notebooks, sessions & projects, and clean collapsible access to Genesis insights. | Load `/`, test **Add Sources** + **Start Blank**, resume notebook, verify Genesis metrics drawer accessible. |
| `/absorb` | Primary Module 1 — Learn | Working (`guided` & `intuitive` modes, `DiscoveryWorkspace`, `ImportPicker`, `ModuleWorkspace` debate toggle) | `absorbSessions`, `preferences`, `reviewItems`, `knowledgeNodes`, `evidence`, `agentRuns` | Keep as standalone module route AND seamlessly reachable inside any active Notebook via persistent module switcher; preserve Guided Learning + 10-stage Learn Intuitively + add **Story Mode** capability tab inside Absorb. | Test Guided Learning, Learn Intuitively, Story Mode, Debate, source citations, reload persistence. |
| `/brainstorm` | Primary Module 2 — Think | **Incomplete** (has all 5 modes + Notes + Findings + Scratch steps, **missing Thinking Canvas** & **missing Story Mode**) | `brainstormSessions`, `preferences`, `debates`, `agentRuns` | Keep all 5 modes (`normal`/Collaborate, `scratch`/From Scratch, `sparring`, `strategy`, `research`), Notes, Findings, Debate, AND restore full interactive **Thinking Canvas** + **Story Mode** inside Brainstorm. | Test all 5 modes, Thinking Canvas (add/edit/drag/connect/AI proposals/save/reload), Story Mode, Debate. |
| `/forge` | Primary Module 3 — Build | **Partially Broken** (`builder` & `learning` modes, files, versions, restore work; `forgePersonality` calls fail with 404 resource unknown; **missing Story Mode** & live preview) | `forgeProjects`, `projects`, `preferences`, `agentRuns` | Keep Builder + Learning modes, files, version history/restore, Debate; fix `forgePersonality` backend + link `projects` context + add live project HTML/JS/Markdown preview & **Story Mode** technical mission inside Forge. | Test Builder/Learning modes, file preview, version restore, personality save/reset, Story Mode, Debate. |
| `/new-project` | Create reusable project + AI personality | **Broken** (`api("projects", { action: "create" })` omits `method: "POST"`, sending GET with empty body) | `projects` table (`handlers.ts`) | Fix `method: "POST"`, restyle in Obsidian theme, allow linking directly to notebooks & opening in Absorb / Brainstorm / Forge. | Create project on `/new-project`, verify redirect to `/project/[projectId]` and persistence. |
| `/project/[projectId]` | View project overview & tasks | **Incomplete / Legacy Styling** (missing effect dep, uses legacy Tailwind classes, no edit/delete/launch actions) | `projects`, `tasks` tables | Restyle in Obsidian theme, add edit/archive/task controls and direct launch into Absorb / Brainstorm / Forge / Notebook with project instructions active. | Open `/project/[projectId]`, create tasks, edit project personality, launch into modules. |
| `/sim` | Simulation Studio (supporting surface) | Working (6-agent orchestration, RK4/expr compiler, verification, sensitivity, versions, `ImportPicker`) | `generatedSimulations`, `simulations`, `agentRuns` | Restyle in Obsidian theme; make accessible both at `/sim` and inside active Notebooks. | Generate/open a deterministic simulation, adjust sliders, step/play/reset, verify metrics update. |
| `/agents` | Agent Universe (3D stage & router inspector) | Working (18 prebuilt + personal agents, R3F 3D floor, GSAP handoffs, routing simulator) | `AGENTS`, `personalAgents`, `agentRuns`, `preferences.agentConfig` | Restyle in Obsidian theme; upgrade 3D character expressions & interactive controls cleanly. | Open `/agents`, select 3D characters, route a request, verify GSAP handoff arc. |
| `/agents/studio` | Agent Studio | Working (per-agent enable/disable, tier/provider/model override, tools, personal agents, live run test) | `preferences.agentConfig`, `personalAgents`, `agentRuns` | Restyle in Obsidian theme; preserve all studio controls and personal agent CRUD. | Toggle agent config, inspect prompt, run live Studio test. |
| `/settings` | Global Settings (sole Theme controller) | Working (currently defaults to `light` theme) | `preferences`, `aiProviders`, `users`, `model-router` | Switch default appearance to **Near-Black Obsidian Dark**, keep Light option in Settings; preserve providers, AES-256-GCM vault, routing, learning defaults, memory export/purge. | Toggle Dark/Light theme, test providers/routing/export controls. |
| `/review` | Spaced Repetition Review | Working | `reviewItems`, `knowledgeNodes`, `evidence` | Preserve completely, restyle cleanly in Obsidian theme. | Load `/review`, verify due items / start review flow. |
| `/assess` | Assessment Lab | Working | `assessments`, `knowledgeNodes`, `evidence` | Preserve completely, restyle cleanly in Obsidian theme. | Load `/assess`, create/submit assessment. |
| `/transfer` | Transfer Lab | Working | `transferChallenges`, `knowledgeNodes`, `evidence` | Preserve completely, restyle cleanly in Obsidian theme. | Load `/transfer`, create/submit challenge. |
| `/goals` | Goal Compiler | Working | `goals`, `knowledgeNodes` | Preserve completely, restyle cleanly in Obsidian theme. | Load `/goals`, verify goal roadmap generation. |
| `/missions` | Missions | Working | `missions` | Preserve completely, restyle cleanly in Obsidian theme. | Load `/missions`, verify mission creation/list. |
| `/vault` | Knowledge Vault | Working | `vaultItems` | Preserve completely, restyle in Obsidian theme, connect as importable source/note target. | Create/delete vault item, import into notebook. |
| `/portfolio` | Capability Portfolio | Working | `knowledgeNodes`, `evidence`, `forgeProjects`, `assessments` | Preserve completely, restyle in Obsidian theme, keep honest export. | Load `/portfolio` and test export. |
| `/lenses` | Profession Lenses | Working | `LENSES`, `preferences.customLenses`, `users.lens` | Preserve completely, restyle in Obsidian theme. | Switch lens, create custom lens. |
| `/privacy` | Memory & Privacy | Working | `knowledgeNodes`, `knowledgeEdges`, `evidence`, `misconceptions` | Preserve completely, restyle in Obsidian theme. | Inspect learner model records. |
| `/login` | Auth / Account sign-in | Working (open guest mode in sandbox) | `users`, `authSessions` | Preserve completely, restyle in Obsidian theme. | Verify `/login` renders cleanly without error. |

---

## 2. Features Missing or Incomplete in Current Codebase (To Restore in Phases 1–5)

1. **Story Mode (Missing)**
   - **Current state**: Zero files, routes, handlers, or DB tables exist.
   - **Restoration target**: Persistent interactive investigation/learning/technical-mission engine inside **Absorb** (concept-mystery), **Brainstorm** (SQL-Murder-Mystery-inspired deductive case), and **Forge** (technical incident/log/code debugging mission). Never a 4th primary module.
   - **Mechanics**: Server-side locked `canonicalTruth` (culprit/root cause locked before turn 1), world locations, character knowledge boundaries, timeline, suspects/witnesses, structured query table (SQL-like filter/query over evidence, interviews, access logs, timeline), evidence board, branching state consequences, named checkpoints + rewind/replay, final verified solution check.

2. **Brainstorm Thinking Canvas (Missing)**
   - **Current state**: `brainstorm/page.tsx` only has `Dialogue`, `Notes`, and `Findings`. Zero visual canvas exists.
   - **Restoration target**: Interactive zoom/pan/drag node-and-edge Thinking Canvas persisted per brainstorm session/notebook in `thinkingCanvases` table.
   - **Capabilities**: All 12 node categories (`Main idea`, `Question`, `Hypothesis`, `Fact`, `Evidence`, `Assumption`, `Argument`, `Counterargument`, `Alternative`, `Decision`, `Conclusion`, `Open problem`), labeled connections, clusters/groups, evidence attachment from selected notebook sources, visually distinct AI-proposed nodes/edges requiring explicit user approval/dismissal, autosave & reload persistence.

3. **Source-First Notebooks & Real Ingestion / Grounded Citations (Incomplete)**
   - **Current state**: Only basic `material` textarea in Absorb + `ImportPicker` (`resource=brain`). No `notebooks` or `notebookSources` tables, no real PDF/DOCX/PPTX/CSV/URL/YouTube parsing, no per-source inclusion checkboxes across modules, no clickable citation excerpts.
   - **Restoration target**: Full `notebooks` + `notebookSources` backend & 3-pane collapsible/resizable workspace (`SourcePanel` + Center Module Workspace + `ContextInspector`), real file parsing (`unpdf` for PDF, `jszip` for DOCX/PPTX, CSV/JSON/MD/TXT/Code, SSRF-safe public web URL + YouTube caption extraction, honest `failed`/`unsupported` reporting for binary/encrypted/untranscribed files), **Previous Session Summaries as Sources** snapshot importer with manual refresh, strict `selected === true` AI grounding, and clickable `[S1#c1]` citations jumping directly to the source chunk.

4. **Near-Black Obsidian Design System (Incomplete — Light Default Currently)**
   - **Current state**: `layout.tsx`, `theme.ts`, `schema.ts`, and `globals.css` default to warm-paper light (`#f5f4f0`), and dark mode uses `#101618` slate.
   - **Restoration target**: Switch default theme to Near-Black Obsidian (`#090B0F` / `#0E1117` / `#141922` / `#1A202A`, `#F3F5F7` text, restrained cyan-teal `#2DD4BF` / `#38BDF8` accent), keep optional Light toggle exclusively in Settings (`src/lib/theme.ts`).

5. **Swarm Cursor, Cursor-Reactive Effects & 13-State 3D Agent Choreography (Partially Built)**
   - **Current state**: `SpotlightTiltCard`, `MagneticWrap`, `BlurText`, `AnimatedContent`, `ElasticMeshBackdrop`, and `AgentCharacter3D` exist, **missing** `SwarmCursor`, hover smile/mouth & wave reaction on `AgentCharacter3D`, click inspection feedback card, drag spring-settle cue, WebGL context-lost safeguard, and real event hooks for Story Mode / Thinking Canvas / Source Ingestion.
   - **Restoration target**: Build `SwarmCursor.tsx`, polish 3D agent expressions/gestures across all 13 behavioral states, wire real events across notebooks, sources, Story Mode, Canvas, Debates, and Simulations.

---

## 3. Existing Database Tables & API Contracts (100% Preserved)

All 24 existing Drizzle tables in `src/db/schema.ts` remain intact without destructive modifications:
`users`, `authSessions`, `preferences`, `aiProviders`, `goals`, `knowledgeNodes`, `knowledgeEdges`, `evidence`, `misconceptions`, `absorbSessions`, `brainstormSessions`, `forgeProjects`, `vaultItems`, `assessments`, `missions`, `reviewItems`, `transferChallenges`, `agentRuns`, `simulations`, `events`, `generatedSimulations`, `personalAgents`, `debates`, `projects`, `tasks`.

Additive tables to introduce cleanly (and verify in `src/db/mock.ts`):
`notebooks`, `notebookSources`, `thinkingCanvases`, `storySessions`.

All existing `/api/gx` resources (`dashboard`, `absorb`, `brainstorm`, `forge`, `review`, `assess`, `transfer`, `goals`, `missions`, `sim`, `brain`, `vault`, `projects`, `tasks`, `portfolio`, `agents`, `debate`, `preferences`, `providers`, `premium`, `profile`, `lens`, `intel`, `memory`, `history`) remain intact, with `forgePersonality`, `notebooks`, `sources`, `canvas`, and `story` added cleanly.
