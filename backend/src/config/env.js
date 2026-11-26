const fs = require('node:fs');
const path = require('node:path');

/**
 * Zero-dependency .env loader for Mucardi Backend.
 * @param {boolean} forceReload - If true, re-reads backend/.env and updates process.env keys
 */
function loadEnv(forceReload = false) {
  const envPath = path.join(__dirname, '../../.env');
  if (!fs.existsSync(envPath)) return;

  try {
    const raw = fs.readFileSync(envPath, 'utf8');
    const lines = raw.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (key && (forceReload || process.env[key] === undefined || process.env[key] === '')) {
        process.env[key] = val;
      }
    }
  } catch (err) {
    console.warn('[Mucardi Env] Không thể đọc tệp .env:', err.message);
  }
}

loadEnv(false);

module.exports = { loadEnv };
