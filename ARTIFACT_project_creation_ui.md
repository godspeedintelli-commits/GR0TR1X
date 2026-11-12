# Project Creation UI Components

## Overview
The project creation UI is located exclusively in `src/app/forge/page.tsx` and its associated API handler.

## UI Components

### 1. `src/app/forge/page.tsx` - Forge Project Creation Page

**Form Fields:**
- **Project name** (`<input>`): Max 120 characters, placeholder "Habit tracker"
- **What should it do?** (`<textarea>`): Max 2000 characters, placeholder "A small app that tracks daily habits and shows a weekly streak."
- **Stack** (`<select>`): Options: TypeScript, JavaScript, Python, Go, Rust
- **Mode toggle**: Displayed note indicating "Builder mode proposes reviewable changes and records every version so you can restore it" vs "Learning mode explains and hints — you write the code, and assistance fades as you improve."
- **ImportPicker**: For importing context from lessons, sessions, simulations, or other projects

**Create Button:**
```tsx
<Button variant="primary" onClick={() => void create()} disabled={busy} className="gx-btn-block">
  {busy ? <LoaderCircle size={15} className="gx-spin" /> : <Plus size={15} />} Create project
</Button>
```

**Error Display:**
```tsx
{error && <div className="gx-error">{error}</div>}
```

## API Handler

### `src/lib/api/handlers.ts:924-980` - `forgeCreate` function

**Validation (Zod schema):**
- `name`: string, min 2, max 120 chars
- `goal`: string, min 3, max 2000 chars
- `mode`: enum ["learning" | "builder"], defaults to "builder"
- `stack`: string, max 80 chars, defaults to "TypeScript"
- `importRefs`: optional

**Process:**
1. Parse and validate input body
2. Resolve imported context via `resolveImports`
3. Generate snapshot of user's learning state
4. Call `generateJson` with code-generation prompt
5. Extract files from generated response
6. Insert project into `forgeProjects` DB table
7. Return created project

**System Prompt for Code Generation:**
```
Reply ONLY with JSON: {"reply": string, "question": string, "plan": string[], "files": [{"path": string, "language": string, "content": string}], "verification": string}.
Never claim code was executed or tested.
In builder mode propose the smallest complete first version; in learning mode do NOT write the solution — ask the learner to write it.
```

**Database:** Inserts into `forgeProjects` table with fields: userId, name, goal, mode, stack, files, history, imports, messages

## Mode System

- **ModuleId**: "absorb" | "brainstorm" | "forge"
- **ModeKind**: "guided" | "discovery" | "collab" | "critical" | "planning" | "research" | "builder" | "tutor"
- **Default mode for forge**: "builder"

## No Other Project Creation UIs
The codebase contains only one project creation interface - the forge page. Other "create" actions exist for:
- assessments, missions, goals, brainstorm sessions, vault items, transfers, providers
- But these create different entity types, not projects