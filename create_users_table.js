const { Pool } = require('pg');
const pool = new Pool({ connectionString: 'postgresql://postgres:postgres@127.0.0.1:5432/gr0tr1x' });

pool.query(
  'CREATE TABLE users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL UNIQUE, password_hash text NOT NULL, display_name text NOT NULL, lens text DEFAULT \'general\' NOT NULL, plan text DEFAULT \'free\' NOT NULL, created_at timestamp with time zone DEFAULT now() NOT NULL)',
  (err, res) => {
    if (err) { console.error('create table err:', err); process.exit(1); }
    else { console.log('table created:', res); }
    pool.end();
  }
);