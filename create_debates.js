const { Pool } = require('pg');
const p = new Pool({ connectionString: 'postgresql://admin:admin@localhost:5432/gr0tr1x' });
const debatesSql = `CREATE TABLE IF NOT EXISTS debates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  module text NOT NULL,
  topic text NOT NULL,
  context text DEFAULT '',
  participants jsonb DEFAULT NULL,
  judge jsonb DEFAULT NULL,
  imports jsonb DEFAULT NULL,
  execution text DEFAULT 'live',
  status text DEFAULT 'ready',
  current_round integer DEFAULT 0,
  rounds jsonb DEFAULT NULL,
  archive jsonb DEFAULT NULL,
  error text,
  lease_token uuid,
  lease_until timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
)`;
p.connect().then(c => {
  c.query(debatesSql).then(() => {
    console.log("Created debates table");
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