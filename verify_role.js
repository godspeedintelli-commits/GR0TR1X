const { Pool } = require('pg');
const pool = new Pool({ connectionString: 'postgresql://postgres:postgres@127.0.0.1:5432/template1' });

pool.on('connect', (client) => {
  client.query('SELECT rolname, rolcanlogin FROM pg_roles WHERE rolname=$1', ['admin'], (err, res) => {
    if (err) { console.error('query err:', err); }
    else { console.log('admin role:', res.rows); }
    client.release();
    pool.end();
  });
});