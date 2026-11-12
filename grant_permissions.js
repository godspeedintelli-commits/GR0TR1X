const { Pool } = require('pg');
const pool = new Pool({ connectionString: 'postgresql://postgres:postgres@127.0.0.1:5432/gr0tr1x' });

pool.connect((err, client, release) => {
  if (err) { console.error('connect err:', err); process.exit(1); }
  console.log('connected');
  
  client.query('GRANT ALL PRIVILEGES ON TABLE users TO admin', (err, res) => {
    if (err) { console.error('grant1 err:', err); }
    else { console.log('grant1:', res); }
    
    client.query('GRANT SELECT, INSERT, UPDATE ON TABLE users TO admin', (err, res) => {
      if (err) { console.error('grant2 err:', err); }
      else { console.log('grant2:', res); }
      
      release();
      pool.end();
    });
  });
});