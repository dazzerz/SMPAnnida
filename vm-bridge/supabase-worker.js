import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadEnvFile() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    const val = line.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
    if (key && !(key in process.env)) process.env[key] = val;
  }
}
loadEnvFile();

const SUPABASE_URL = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_ANON_KEY = String(process.env.SUPABASE_ANON_KEY || '').trim();
const WORKER_SECRET = String(process.env.WORKER_SECRET || '').trim();
const AI_CLI_BIN = String(process.env.AI_CLI_BIN || 'agy').trim();
const AI_CLI_ARGS = String(process.env.AI_CLI_ARGS || '-p {{PROMPT}}').trim();
const AI_CLI_STDIN = String(process.env.AI_CLI_STDIN || 'false').toLowerCase() === 'true';
const AI_TIMEOUT_MS = Math.max(10000, Number(process.env.AI_TIMEOUT_MS || 90000));
const POLL_INTERVAL_MS = Math.max(500, Number(process.env.POLL_INTERVAL_MS || 1200));

if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !WORKER_SECRET) {
  console.error('[Worker] SUPABASE_URL, SUPABASE_ANON_KEY, dan WORKER_SECRET wajib diisi di .env');
  process.exit(1);
}

const hasProxy = Boolean(process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy);

// Uses curl when HTTP(S)_PROXY is active (proven working in sandboxed VMs), else native fetch
function postSupabaseRpc(fnName, bodyObj) {
  const url = `${SUPABASE_URL}/rest/v1/rpc/${fnName}`;
  const jsonBody = JSON.stringify(bodyObj);

  if (!hasProxy) {
    return fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      },
      body: jsonBody,
    }).then(async (res) => {
      const text = await res.text();
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${text}`);
      return text ? JSON.parse(text) : null;
    });
  }

  return new Promise((resolve, reject) => {
    execFile(
      'curl',
      [
        '-sS',
        '--fail-with-body',
        '-X', 'POST',
        url,
        '-H', 'Content-Type: application/json',
        '-H', `apikey: ${SUPABASE_ANON_KEY}`,
        '-H', `Authorization: Bearer ${SUPABASE_ANON_KEY}`,
        '-d', jsonBody,
      ],
      { maxBuffer: 5 * 1024 * 1024, env: process.env },
      (err, stdout, stderr) => {
        if (err) {
          reject(new Error(stderr?.trim() || stdout?.trim() || err.message));
          return;
        }
        try {
          resolve(stdout.trim() ? JSON.parse(stdout) : null);
        } catch (parseErr) {
          reject(new Error(`Invalid JSON from Supabase RPC ${fnName}: ${parseErr.message}`));
        }
      }
    );
  });
}

function parseArgsTemplate(templateStr, promptText) {
  if (!templateStr) return [];
  const tokens = templateStr.match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g) || [];
  return tokens.map((tok) => {
    const clean = tok.replace(/^["']|["']$/g, '');
    return clean.includes('{{PROMPT}}') ? clean.replace('{{PROMPT}}', promptText) : clean;
  });
}

function runCliProcess(promptText) {
  return new Promise((resolve, reject) => {
    const args = parseArgsTemplate(AI_CLI_ARGS, promptText);
    const child = spawn(AI_CLI_BIN, args, {
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: process.env,
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGTERM');
      reject(new Error(`CLI timeout setelah ${Math.round(AI_TIMEOUT_MS / 1000)} detik.`));
    }, AI_TIMEOUT_MS);

    child.stdout.on('data', (chunk) => { stdout += chunk.toString('utf8'); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8'); });
    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(`Gagal menjalankan '${AI_CLI_BIN}': ${err.message}`));
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code !== 0 && !stdout.trim()) {
        reject(new Error(stderr.trim() || `CLI keluar dengan kode ${code}`));
        return;
      }
      resolve(stdout.trim());
    });

    if (AI_CLI_STDIN) child.stdin.write(promptText);
    child.stdin.end();
  });
}

async function pollOnce() {
  const claimed = await postSupabaseRpc('claim_next_ai_job', { p_secret: WORKER_SECRET });
  const job = Array.isArray(claimed) ? claimed[0] : claimed;
  if (!job || !job.id) return false;

  console.log(`[Worker] Memproses job ${job.id} (${job.endpoint})...`);
  const systemPrefix = job.endpoint === '/api/chat'
    ? 'Kamu adalah Asisten Guru SMP Annida Al-Islamy Setu yang ramah, ringkas, dan berbahasa Indonesia sederhana. Jika guru meminta dibuatkan soal ujian, berikan dalam format JSON array soal yang rapi.\n\nPermintaan guru:\n'
    : '';

  try {
    const reply = await runCliProcess(`${systemPrefix}${job.prompt}`);
    await postSupabaseRpc('finish_ai_job', {
      p_secret: WORKER_SECRET,
      p_id: job.id,
      p_status: 'done',
      p_reply: reply,
      p_error: null,
    });
    console.log(`[Worker] Job ${job.id} selesai.`);
  } catch (err) {
    console.error(`[Worker] Job ${job.id} gagal:`, err.message);
    await postSupabaseRpc('finish_ai_job', {
      p_secret: WORKER_SECRET,
      p_id: job.id,
      p_status: 'error',
      p_reply: null,
      p_error: err.message,
    }).catch(() => {});
  }
  return true;
}

console.log(`[SMPAnnida Supabase AI Worker] Aktif polling ${SUPABASE_URL} (CLI: ${AI_CLI_BIN}, proxy: ${hasProxy ? 'ON' : 'OFF'})`);

async function loop() {
  while (true) {
    try {
      const worked = await pollOnce();
      if (!worked) {
        await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
      }
    } catch (err) {
      console.error('[Worker] Poll error:', err.message);
      await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS * 2));
    }
  }
}

loop();
