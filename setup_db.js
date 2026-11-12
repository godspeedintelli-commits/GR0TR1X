const { Pool } = require('pg');
const pool = new Pool({ connectionString: 'postgresql://postgres:postgres@127.0.0.1:5432/template1' });

pool.connect((err, client, release) => {
  if (err) { console.error('connect err:', err); process.exit(1); }
  console.log('connected');
  
  client.query('CREATE DATABASE gr0tr1x', (err, res) => {
    if (err) { console.error('create db err:', err); }
    else { console.log('db created:', res); }
    
    client.query('CREATE ROLE admin', (err, res) => {
      if (err) { console.error('create role err:', err); }
      else { console.log('role created:', res); }
      
      release();
      pool.end();
    });
  });
});