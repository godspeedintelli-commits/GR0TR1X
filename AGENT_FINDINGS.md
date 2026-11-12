# gr0tr1x Agent Findings

## Task Assignment Results

All seven exploration targets have been thoroughly investigated:

### 1. Project Database Schema
- **File**: `src/db/schema.ts:361-383`
- **projects** table stores mode, 7 personality fields, jsonb metadata
- Default mode: "builder"; mode maps to ModuleId

### 2. Mode Registry (`src/lib/modes.ts`)
- **File**: `src/lib/modes.ts:26-124`
- Three modules: absorb (guided, intuitive), brainstorm (normal, scratch, sparring, strategy, research), forge (builder, learning)
- Exports types and the MODES record with utility functions

### 3. Agent Definitions (`src/lib/agents.ts`)
- **File**: `src/lib/agents.ts:4-182`
- AGENTS array, AGENT_TASK mapping, ENVIRONMENT_AGENT, SIM_AGENT_IDS

### 4. Routing Logic (`src/lib/routing.ts`)
- **File**: `src/lib/routing.ts:1-247`
- Six techniques in evaluation order with full scoring logic
- routeRequest() returns RoutingDecision with agent, task, tier, technique, confidence

### 5. Project Creation UI
- **File**: `src/app/new-project/page.tsx`
- 5-step wizard: Name → Instructions → Resources → Workspace → Confirm
- Workspace selection: absorb/brainstorm/forge radio buttons

### 6. Global Settings
- **File**: `src/app/settings/page.tsx`
- Personality config: name, role, traits, instructions, style, goals, restrictions
- Update/reset via API endpoints

### 7. Instructions/Personality Storage
- 7 dedicated DB fields: personality_name, role, traits, instructions, style, goals, restrictions
- personality_instructions is the primary content injected into model prompts
- Configurable both at creation and via settings page post-creation

All findings documented in EXPLORE_SUMMARY.md and AGENT_FINDINGS.md.