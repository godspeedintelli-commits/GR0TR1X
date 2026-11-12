const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
pool.query('CREATE ROLE admin;', (err, res) => {
  if (err) { console.error('query err:', err); process.exit(1); }
  console.log('role created:', res);
  pool.end();
});