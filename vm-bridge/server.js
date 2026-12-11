import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Minimal .env loader (zero external dependencies)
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
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}
loadEnvFile();

const PORT = Number(process.env.PORT || 3001);
const ALLOWED_ORIGINS = String(process.env.ALLOWED_ORIGINS || 'http://localhost:5173')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const SUPABASE_URL = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_ANON_KEY = String(process.env.SUPABASE_ANON_KEY || '').trim();
const BRIDGE_SHARED_SECRET = String(process.env.BRIDGE_SHARED_SECRET || '').trim();

const AI_CLI_BIN = String(process.env.AI_CLI_BIN || 'antigravity').trim();
const AI_CLI_ARGS = String(process.env.AI_CLI_ARGS || '-p {{PROMPT}}').trim();
const AI_CLI_STDIN = String(process.env.AI_CLI_STDIN || 'false').toLowerCase() === 'true';
const AI_TIMEOUT_MS = Math.max(10000, Number(process.env.AI_TIMEOUT_MS || 90000));
const MAX_CONCURRENT = Math.max(1, Number(process.env.MAX_CONCURRENT || 2));

// Simple in-memory JWT verification cache (5 minutes)
const authCache = new Map();
const AUTH_CACHE_TTL_MS = 5 * 60 * 1000;

async function verifyTeacherAuth(req) {
  const authHeader = String(req.headers.authorization || '');
  const sharedHeader = String(req.headers['x-bridge-secret'] || '');

  // Optional shared secret for local/operator testing
  if (BRIDGE_SHARED_SECRET && sharedHeader === BRIDGE_SHARED_SECRET) {
    return { ok: true, user: { email: 'operator@local' } };
  }

  // If Supabase URL is configured, require valid Supabase teacher JWT
  if (SUPABASE_URL && SUPABASE_ANON_KEY) {
    if (!authHeader.startsWith('Bearer ')) {
      return { ok: false, status: 401, error: 'Token login guru tidak ditemukan.' };
    }
    const token = authHeader.slice(7).trim();
    if (!token) return { ok: false, status: 401, error: 'Token login kosong.' };

    const cached = authCache.get(token);
    if (cached && cached.exp > Date.now()) {
      return { ok: true, user: cached.user };
    }

    try {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
        headers: {
          Authorization: `Bearer ${token}`,
          apikey: SUPABASE_ANON_KEY,
        },
      });
      if (!res.ok) {
        return { ok: false, status: 401, error: 'Sesi login guru tidak valid atau kedaluwarsa.' };
      }
      const user = await res.json();
      authCache.set(token, { user, exp: Date.now() + AUTH_CACHE_TTL_MS });
      return { ok: true, user };
    } catch (err) {
      return { ok: false, status: 502, error: `Gagal verifikasi Supabase Auth: ${err.message}` };
    }
  }

  // Local dev fallback if neither Supabase nor secret is set
  return { ok: true, user: { email: 'dev@local' } };
}

// FIFO concurrency queue so VM RAM stays healthy 24/7
let activeWorkers = 0;
const jobQueue = [];

function enqueueCliPrompt(promptText) {
  return new Promise((resolve, reject) => {
    jobQueue.push({ promptText, resolve, reject });
    pumpQueue();
  });
}

function pumpQueue() {
  if (activeWorkers >= MAX_CONCURRENT || jobQueue.length === 0) return;
  const job = jobQueue.shift();
  activeWorkers++;
  runCliProcess(job.promptText)
    .then(job.resolve)
    .catch(job.reject)
    .finally(() => {
      activeWorkers--;
      pumpQueue();
    });
}

function parseArgsTemplate(templateStr, promptText) {
  if (!templateStr) return [];
  // Split by whitespace while keeping quoted segments intact, without invoking a shell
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
      shell: false, // Prevents command injection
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

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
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

    if (AI_CLI_STDIN) {
      child.stdin.write(promptText);
    }
    child.stdin.end();
  });
}

function applyCors(req, res) {
  const origin = String(req.headers.origin || '');
  if (ALLOWED_ORIGINS.includes('*') || ALLOWED_ORIGINS.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin || '*');
  }
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Bridge-Secret');
}

function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req, maxBytes = 200_000) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Payload terlalu besar.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        resolve(raw ? JSON.parse(raw) : {});
      } catch (_) {
        reject(new Error('Format JSON tidak valid.'));
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  applyCors(req, res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const urlPath = (req.url || '/').split('?')[0];

  if (req.method === 'GET' && urlPath === '/health') {
    sendJson(res, 200, {
      ok: true,
      service: 'smpannida-vm-bridge',
      cli: AI_CLI_BIN,
      activeWorkers,
      queueLength: jobQueue.length,
      uptimeSec: Math.round(process.uptime()),
    });
    return;
  }

  if (req.method === 'POST' && (urlPath === '/api/chat' || urlPath === '/api/generate-soal')) {
    const auth = await verifyTeacherAuth(req);
    if (!auth.ok) {
      sendJson(res, auth.status || 401, { ok: false, error: auth.error });
      return;
    }

    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message });
      return;
    }

    const prompt = String(body.prompt || body.message || '').trim();
    if (!prompt) {
      sendJson(res, 400, { ok: false, error: 'Prompt/pesan tidak boleh kosong.' });
      return;
    }

    const systemPrefix = urlPath === '/api/chat'
      ? 'Kamu adalah Asisten Guru SMP Annida Al-Islamy Setu yang ramah, ringkas, dan berbahasa Indonesia sederhana. Jika guru meminta dibuatkan soal ujian, berikan dalam format JSON array soal yang rapi.\n\nPermintaan guru:\n'
      : '';

    try {
      const reply = await enqueueCliPrompt(`${systemPrefix}${prompt}`);
      sendJson(res, 200, { ok: true, reply, user: auth.user?.email || 'guru' });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err.message });
    }
    return;
  }

  sendJson(res, 404, { ok: false, error: 'Endpoint tidak ditemukan.' });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[SMPAnnida VM Bridge] Berjalan di http://127.0.0.1:${PORT} (CLI: ${AI_CLI_BIN})`);
});
