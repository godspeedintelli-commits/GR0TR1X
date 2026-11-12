# gr0tr1x Codebase Exploration Summary

## Project Overview
Explored the gr0tr1x codebase focusing on project structure, modes, agents, routing, and personality configuration.

## 1. Project Database Schema (`src/db/schema.ts:361-383`)
- **projects** table with mode (default "builder"), 7 personality fields, jsonb metadata
- Personality stored as: name, role, traits, instructions, style, goals, restrictions
- Mode maps to ModuleId: "absorb" | "brainstorm" | "forge"

## 2. Mode Registry (`src/lib/modes.ts:26-124`)
- **absorb**: guided, intuitive (Learn Intuitively)
- **brainstorm**: normal, scratch, sparring, strategy, research  
- **forge**: builder, learning
- Exports: ModuleId, ModeKind, ModeDefinition, MODES record, MODULE_LABEL
- Utility functions: modesFor(), getMode(), isValidMode()

## 3. Agent Definitions (`src/lib/agents.ts:4-182`)
- AGENTS array with id/name/purpose/capabilities
- AGENT_TASK maps agents to TaskKind (orchestrator→think, tutor→teach, etc.)
- ENVIRONMENT_AGENT maps environments to agents
- SIM_AGENT_IDS for simulated agents

## 4. Routing Logic (`src/lib/routing.ts:1-247`)
- 6 techniques in evaluation order: explicit-override, environment-affinity, intent-scoring, capability-match, availability-filter, tier-selection
- routeRequest() scores agents and returns RoutingDecision (agent, task, tier, technique, confidence)

## 5. Project Creation UI (`src/app/new-project/page.tsx`)
- 5-step wizard: Name → Instructions → Resources → Workspace → Confirm
- Workspace radio: absorb/brainstorm/forge (maps to project mode)
- "Choose the initial mode for this project. You can change it later."

## 6. Global Settings (`src/app/settings/page.tsx`)
- "Project Personality & Instructions" section
- Configurable: name, role, traits, instructions, style, goals, restrictions
- Update/reset via API calls

## 7. Instructions/Personality Storage
- 7 dedicated DB fields for personality configuration
- personality_instructions: primary content injected into model prompts
- Settings page allows post-creation modification
- Mode determines which persona/tutor type applies