const { Pool } = require('pg');
const pool = new Pool({ connectionString: 'postgresql://postgres:postgres@127.0.0.1:5432/gr0tr1x' });

pool.query('ALTER TABLE preferences ADD COLUMN agent_config jsonb DEFAULT \'{}'::jsonb NOT NULL', (err, res) => {
  if (err) { console.error('alter table err:', err); process.exit(1); }
  else { console.log('table altered:', res); }
  pool.end();
});