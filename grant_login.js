const { Pool } = require('pg');
const pool = new Pool({ connectionString: 'postgresql://postgres:postgres@127.0.0.1:5432/template1' });

pool.connect((err, client, release) => {
  if (err) { console.error('connect err:', err); process.exit(1); }
  console.log('connected');
  
  client.query('ALTER ROLE admin WITH LOGIN', (err, res) => {
    if (err) { console.error('alter role err:', err); }
    else { console.log('role altered:', res); }
    
    release();
    pool.end();
  });
});