const { Pool } = require('pg');
const pool = new Pool({ connectionString: 'postgresql://postgres:postgres@127.0.0.1:5432/gr0tr1x' });

pool.on('connect', (client) => {
  client.query('SELECT column_name, data_type FROM information_schema.columns WHERE table_name=$1 ORDER BY ordinal_position', ['preferences'], (err, res) => {
    if (err) { console.error('query err:', err); }
    else { console.log('columns:', res.rows.map(r => r.column_name + ' (' + r.data_type + ')')); }
    client.release();
    pool.end();
  });
});