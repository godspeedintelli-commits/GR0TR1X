# Project Creation UI - Final Summary

## Primary Location
- **`src/app/forge/page.tsx`** - The only project creation user interface

## UI Form Fields
1. **Project name** - Input field, max 120 chars, placeholder "Habit tracker"
2. **Project goal/description** - Textarea, max 2000 chars, placeholder describes purpose
3. **Stack/technology** - Dropdown: TypeScript, JavaScript, Python, Go, Rust
4. **Mode** - Toggle between "learning" and "builder" (displayed as informational note)
5. **Import context** - ImportPicker for lessons, sessions, simulations, or other projects

## Create Button
- Primary variant button labeled "Create project"
- Shows loading spinner when busy
- Disabled during busy state

## API Backend
- **`src/lib/api/handlers.ts:924`** - `forgeCreate` function
- Validates with Zod schema (name min 2, goal min 3, etc.)
- Calls `generateJson` with code-generation system prompt
- Inserts project record into `forgeProjects` database table
- Returns created project data

## Key Points
- This is the **sole** project creation UI in the codebase
- No other pages/components create "projects"
- The create workflow: UI form → Zod validation → AI code generation → DB insert → navigation to new project
- Mode system defaults to "builder" for new projects