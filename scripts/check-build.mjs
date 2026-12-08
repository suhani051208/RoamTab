import { readFileSync, accessSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

for (const path of ['app.mjs','storage.mjs','money.mjs','api/index.mjs','public/app.js']) {
  execFileSync(process.execPath,['--check',path],{stdio:'inherit'});
}
for (const path of ['public/index.html','public/style.css','public/guide.html','schema.sql','.env.example']) accessSync(path);
JSON.parse(readFileSync('vercel.json','utf8'));
// Importing the function must not start a server, connect to a database,
// create directories, or require secrets at build time.
const { default: api } = await import('../api/index.mjs');
if (typeof api !== 'function') throw Error('Missing Vercel request handler.');
console.log('Build checks passed. Static files: public/. Function: api/index.mjs.');
