const { Pool } = require('pg');
const pool = new Pool({ connectionString: 'postgresql://postgres:postgres@127.0.0.1:5432/gr0tr1x' });

const tables = [
  `CREATE TABLE IF NOT EXISTS auth_sessions (
    token text PRIMARY KEY NOT NULL,
    user_id uuid NOT NULL,
    expires_at timestamp with time zone NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS preferences (
    user_id uuid PRIMARY KEY NOT NULL,
    difficutly integer DEFAULT 3 NOT NULL,
    depth integer DEFAULT 3 NOT NULL,
    length integer DEFAULT 3 NOT NULL,
    examples integer DEFAULT 2 NOT NULL,
    visuals boolean DEFAULT true NOT NULL,
    socratic boolean DEFAULT true NOT NULL,
    practice integer DEFAULT 3 NOT NULL,
    style text DEFAULT 'clear' NOT NULL,
    theme text DEFAULT 'light' NOT NULL,
    reduced_motion boolean DEFAULT false NOT NULL,
    modes jsonb DEFAULT '{}'::jsonb NOT NULL,
    default_provider_id text DEFAULT '' NOT NULL,
    provider_fallbacks jsonb DEFAULT '[]'::jsonb NOT NULL,
    model_routes jsonb DEFAULT '{}'::jsonb NOT NULL,
    custom_lenses jsonb DEFAULT '[]'::jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ai_providers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL,
    name text NOT NULL,
    preset text DEFAULT 'custom' NOT NULL,
    base_url text NOT NULL,
    key_cipher text DEFAULT '' NOT NULL,
    status text DEFAULT 'untested' NOT NULL,
    last_test_at timestamp with time zone,
    latency_ms integer DEFAULT 0 NOT NULL,
    model_count integer DEFAULT 0 NOT NULL,
    models jsonb DEFAULT '[]'::jsonb NOT NULL,
    models_source text DEFAULT 'none' NOT NULL,
    default_model text DEFAULT '' NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL,
    type text NOT NULL,
    ref_id text DEFAULT '' NOT NULL,
    label text DEFAULT '' NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS evidence (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL,
    source text NOT NULL,
    concept text NOT NULL,
    domain text DEFAULT 'general' NOT NULL,
    kind text NOT NULL,
    correct boolean NOT NULL,
    verified boolean DEFAULT true NOT NULL,
    score real,
    note text DEFAULT '' NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
  )`
];

let completed = 0;

tables.forEach((tableSql, index) => {
  pool.query(tableSql, (err, res) => {
    if (err) { console.error(`create table ${index} err:`, err); }
    else { console.log(`table ${index + 1} created`); }
    completed++;
    if (completed === tables.length) {
      pool.end();
      console.log('All tables created');
    }
  });
});