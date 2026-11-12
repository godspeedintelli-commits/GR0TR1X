# Project Creation UI/Components Analysis

## 1. Project Database Schema (src/db/schema.ts:361-383)

The `projects` table stores complete project metadata:

| Field | Type | Description |
|-------|------|-------------|
| `id` | uuid | Primary key, default random |
| `userId` | uuid | References users, cascade delete |
| `name` | text | Not null |
| `goal` | text | Not null, default "" |
| `mode` | text | Not null, default "builder" |
| `status` | text | Not null, default "active" |
| `personality_name` | text | Not null, default "default" |
| `personality_role` | text | Not null, default "assistant" |
| `personality_traits` | text | Not null, default "analytical" |
| `personality_instructions` | text | Not null, default "" |
| `personality_style` | text | Not null, default "clear" |
| `personality_goals` | text | Not null, default "" |
| `personality_restrictions` | text | Not null, default "" |
| `files` | jsonb | Not null, default [] |
| `skills` | jsonb | Not null, default [] |
| `agents` | jsonb | Not null, default [] |
| `tools` | jsonb | Not null, default [] |
| `model_preferences` | jsonb | Not null, default {} |
| `created_at` | timestamp | Not null, defaultNow() |
| `updated_at` | timestamp | Not null, defaultNow() |
| `config_version` | integer | Not null, default 1 |

## 2. Mode Registry (src/lib/modes.ts)

Three modules with their modes:

**absorb module:**
- `guided` - Guided Learning (book icon, #2f7d8c)
- `intuitive` - Learn Intuitively (compass icon, #b06a3f, badge: discovery)

**brainstorm module:**
- `normal` / `Collaborate` - Open collaboration (sparkles icon, #74589f)
- `scratch` - From Scratch (compass icon, #c2697f)
- `sparring` - Socratic Sparring (swords icon, #b3603f)
- `strategy` - Strategic Planning (map icon, #5f9c7d)
- `research` - Research & Exploration (telescope icon, #3f8f9c)

**forge module:**
- `builder` - Builder Mode (hammer icon, #3c6a8e)
- `learning` - Learning Mode (graduation icon, #5f7d9c)

`DEFAULT_MODE: { absorb: "guided", brainstorm: "normal", forge: "builder" }`

## 3. Agent Definitions (src/lib/agents.ts)

- `AGENTS` array contains agent definitions with id, name, description, kind
- `getAgent(id)` finds by id or returns AGENTS[0]
- `SIM_AGENT_IDS` for simulation use
- `AGENT_TASK` maps agents to task kinds
- `DEFAULT_AGENT_INSTRUCTION` fallback text

## 4. Routing Logic (src/lib/routing.ts)

- `ROUTING_TECHNIQUES` array defines evaluation-order techniques
- `buildAgentPrompt(agentId, instruction)` builds model prompts
- `routeRequest(input)` returns `RoutingDecision` with agent, score, reasons, enabled
- `STRONG_TASKS` = ["think", "mentor", "challenge", "code", "assess", "plan", "research"]
- Keyword mapping for agent routing

## 5. Project Creation UI (src/app/forge/page.tsx:213-252)

**New project panel** with these fields:

```
├── Project name:         <input> (maxLength=120, placeholder: "Habit tracker")
├── What should it do?    <textarea> (maxLength=2000, rows=3, 
    placeholder: "A small app that tracks daily habits and shows a weekly streak.")
├── Stack:                <select>
    ├── TypeScript
    ├── JavaScript
    ├── Python
    ├── Go
    └── Rust
```

**Create project button**: `<Button variant="primary">Create project</Button>` (disabled when busy)

**On submit**: Calls `api("forge", { method: "POST", action: "create", body: { name, goal, mode, stack, importRefs } })`

**Personality handling**: Separate from creation - managed in Settings page

## 6. Global Settings - Project Personality (src/app/settings/page.tsx:280-354)

**Personality & Instructions section** with these fields:

```
├── Name:                 <select> (options: default, cto, senior-dev, research, mentor, creative, direct)
├── Role:                 <select> (options: assistant, cto, developer, mentor, reviewer)
├── Traits:               <select> (options: analytical, creative, critical, friendly, formal)
├── Style:                <select> (options: clear, socratic, analogy, rigorous, practical)
├── Goals:                <select> (options: quality, speed, learning, security)
├── Restrictions:         <select> (options: none, no-tests, no-eval)
└── Instructions:         <textarea> (maxLength=5000, rows=6,
    placeholder: "Enter custom instructions for the AI in this project...")
```

**Updates**: Calls `api("forgePersonality", { action: "update", body })` on each change

**Reset**: `resetProjPersonality()` calls `api("forgePersonality", { action: "reset" })`

## 7. Projects API (src/lib/api/handlers.ts:1979-2029)

**projectsCreate** validates and inserts:

```typescript
z.object({
  name: z.string().min(2).max(200),
  goal: z.string().max(500).optional(),
  mode: z.enum(["absorb", "brainstorm", "forge"]).default("builder"),
  status: z.enum(["active", "archived", "deleted"]).default("active"),
  personality_name: z.string().max(50).default("default"),
  personality_role: z.string().max(50).default("assistant"),
  personality_traits: z.string().max(50).default("analytical"),
  personality_instructions: z.string().max(2000).optional(),
  personality_style: z.enum(["clear", "concise", "detailed"]).default("clear"),
  personality_goals: z.string().max(500).optional(),
  personality_restrictions: z.string().max(2000).optional(),
  files: z.array(...).default([]),
  skills: z.array(...).default([]),
  agents: z.array(...).default([]),
  tools: z.array(...).default([]),
  model_preferences: z.record(z.string()).default({}),
})
```

**DB insert** sets: `config_version: 1`, `userId: ctx.user.id`, all personality fields from body

## 8. Data Flow Summary

1. **User fills New project form** → fills name, goal, stack
2. **User clicks Create** → `api("forge", POST, { action: "create", body })` 
3. **API handler** validates with Zod, inserts into `projects` table
4. **Personality** is separately configured in Settings → `api("forgePersonality", update/reset)`
5. **Project personality fields** stored in: `personality_name`, `personality_role`, `personality_traits`, `personality_instructions`, `personality_style`, `personality_goals`, `personality_restrictions`