-- ============================================================================
// Project Workspace — Projects table
// ============================================================================
// Every project has its own independent AI environment and persistent context.
// This table is module-agnostic (used by Absorb, Brainstorm, and Forge).
// ============================================================================

-- Idempotent: create only if not exists
CREATE TABLE IF NOT EXISTS projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  goal text NOT NULL DEFAULT '',
  mode text NOT NULL DEFAULT 'builder',  -- absorb|brainstorm|forge mode for this project
  status text NOT NULL DEFAULT 'active',  -- active|archived|deleted
  personality_name text NOT NULL DEFAULT 'default',
  personality_role text NOT NULL DEFAULT 'assistant',
  personality_traits text NOT NULL DEFAULT 'analytical',
  personality_instructions text NOT NULL DEFAULT '',
  personality_style text NOT NULL DEFAULT 'clear',
  personality_goals text NOT NULL DEFAULT '',
  personality_restrictions text NOT NULL DEFAULT '',
  -- Project context & resources
  files jsonb NOT NULL DEFAULT '[]'::jsonb,     -- [FileNode] — source files uploaded
  skills jsonb NOT NULL DEFAULT '[]'::jsonb,    -- [skill name] — attached skills
  agents jsonb NOT NULL DEFAULT '[]'::jsonb,    -- [agent id] — permitted agents
  tools jsonb NOT NULL DEFAULT '[]'::jsonb,     -- [tool name] — enabled connectors
  model_preferences jsonb NOT NULL DEFAULT '{}'::jsonb,  -- per-purpose model overrides
  -- Metadata
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  -- Version tracking for config changes
  config_version integer NOT NULL DEFAULT 1
);

-- Index for user project lookup
CREATE INDEX IF NOT EXISTS idx_projects_user_id ON projects(user_id);
-- Index for mode filtering
CREATE INDEX IF NOT EXISTS idx_projects_mode ON projects(mode);
-- Index for status filtering
CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status);

-- Comment: project configuration is user-scoped and persists across sessions.
-- Each project owns its AI personality, goals, files, skills, agents, tools,
-- and model preferences. Context is auto-injected whenever a task starts inside
-- the project. Projects are isolated — another user's project returns 404.