const { Pool } = require('pg');
const pool = new Pool({ connectionString: 'postgresql://postgres:postgres@127.0.0.1:5432/gr0tr1x' });

pool.on('connect', (client) => {
  client.query('SELECT table_name FROM information_schema.tables WHERE table_schema=$1', ['public'], (err, res) => {
    if (err) { console.error('query err:', err); }
    else { console.log('tables:', res.rows.map(r => r.table_name)); }
    client.release();
    pool.end();
  });
});