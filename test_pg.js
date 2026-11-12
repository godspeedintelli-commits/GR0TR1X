const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
pool.connect((err, client, release) => {
  if (err) { console.error('connect err:', err); process.exit(1); }
  console.log('connected');
  client.query('SELECT 1 as test', (err, res) => {
    if (err) { console.error('query err:', err); }
    else { console.log('query result:', res.rows); }
    client.release();
    pool.end();
  });
});