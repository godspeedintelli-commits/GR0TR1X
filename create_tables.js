const { Pool } = require('pg');
const p = new Pool({ connectionString: 'postgresql://postgres:postgres@127.0.0.1:5432/gr0tr1x' });

// Create agent_runs table
const agentRunsSql = `CREATE TABLE IF NOT EXISTS agent_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  agent text NOT NULL,
  task text NOT NULL,
  status text NOT NULL DEFAULT 'completed',
  detail text NOT NULL DEFAULT '',
  duration_ms integer NOT NULL DEFAULT 0,
  created_at timestamp with time zone DEFAULT now() NOT NULL
)`;

p.connect().then(c => {
  c.query(agentRunsSql).then(() => {
    console.log("Created agent_runs table");
    p.end();
    process.exit(0);
  }).catch(e => {
    console.error("Error creating table:", e.message);
    p.end();
    process.exit(1);
  });
}).catch(e => {
  console.error("Connect error:", e);
  process.exit(1);
});