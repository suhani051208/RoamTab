import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';

// Local server only: Neon writes private credentials to .env.local.
// Existing shell/hosting variables take precedence; .env is a fallback.
for (const name of ['.env.local', '.env']) {
  try { loadEnvFile(fileURLToPath(new URL(name, import.meta.url))); }
  catch (error) { if (error.code !== 'ENOENT') throw Error('Unable to load the local environment file. Check its format and permissions.'); }
}
