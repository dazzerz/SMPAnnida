import QRCode from 'qrcode';
import * as XLSX from 'xlsx';
import supabaseClient from '../core/supabase.js';
import { escapeHTML, escapeAttr } from '../core/utils.js';
import {
  decodeLjkQr,
  detectFiducialMarkers,
  warpPerspective,
  evaluateOmrGrid,
  getOmrBubbleCoords,
} from './omr-engine.js';

const db = supabaseClient;
const LOCAL_QUIZZES_KEY = 'smpannida_bank_soal_packages_v1';
const LOCAL_SCANS_KEY = 'smpannida_bank_soal_scans_v1';
const AI_SETTINGS_KEY = 'smpannida_bank_soal_ai_cfg_v1';

const DEFAULT_MAPEL = [
  'Pendidikan Agama Islam & Budi Pekerti',
  'Pendidikan Pancasila',
  'Bahasa Indonesia',
  'Matematika',
  'Ilmu Pengetahuan Alam (IPA)',
  'Ilmu Pengetahuan Sosial (IPS)',
  'Bahasa Inggris',
  'PJOK',
  'Informatika',
  "Tahfidz Al-Qur'an",
  'Bahasa Arab',
];

let isBankSoalInitialized = false;

// =========================================================================
// PURE HELPERS (EXPORTED FOR UNIT TESTS)
// =========================================================================
export function buildAIPrompt({ mapel, kelas, topic, pgCount, essayCount, optCount, level, lang }) {
  const letters = optCount === 5 ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D'];
  const sampleOpts = letters.map((k, idx) => `{"key":"${k}","text":"Pilihan ${idx + 1}"}`).join(',');
  return [
    `Buatkan paket soal ulangan SMP dengan spesifikasi berikut:`,
    `- Mata Pelajaran: ${mapel || 'Umum'}`,
    `- Kelas: ${kelas || 'SMP'}`,
    `- Topik / Materi: ${topic || 'Materi Semester 1'}`,
    `- Tingkat Kesulitan: ${level || 'Sedang'}`,
    `- Bahasa: ${lang || 'Bahasa Indonesia'}`,
    `- Jumlah Pilihan Ganda (PG): ${pgCount} soal (masing-masing ${optCount} opsi: ${letters.join(', ')})`,
    `- Jumlah Essay: ${essayCount} soal`,
    ``,
    `PENTING: Jawab HANYA dalam format JSON array valid tanpa teks tambahan di luar JSON, dengan struktur persis seperti ini:`,
    `[`,
    `  {"type":"multiple_choice","question_text":"Teks soal PG...","options":[${sampleOpts}],"correct_key":"A","points":2,"rtl":${lang === 'Bahasa Arab (RTL)' ? 'true' : 'false'}},`,
    `  {"type":"essay","question_text":"Teks soal essay...","correct_key":"Rubrik/kunci singkat essay...","points":10,"rtl":${lang === 'Bahasa Arab (RTL)' ? 'true' : 'false'}}`,
    `]`,
  ].join('\n');
}

export function parseAIQuestionsOutput(rawText, optCount = 4) {
  const text = String(rawText || '').trim();
  if (!text) return [];
  const letters = optCount === 5 ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D'];

  // 1. Try JSON extraction (supports fenced ```json ... ``` or raw array)
  const jsonCandidate = (() => {
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) return fenced[1].trim();
    const arrStart = text.indexOf('[');
    const arrEnd = text.lastIndexOf(']');
    if (arrStart !== -1 && arrEnd > arrStart) return text.slice(arrStart, arrEnd + 1);
    return null;
  })();

  if (jsonCandidate) {
    try {
      const parsed = JSON.parse(jsonCandidate);
      const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.questions) ? parsed.questions : []);
      if (list.length > 0) {
        return list.map((item) => {
          const isEssay = item.type === 'essay' || (!Array.isArray(item.options) && !item.A && !item.a);
          if (isEssay) {
            return {
              type: 'essay',
              question_text: String(item.question_text || item.question || item.soal || '').trim(),
              options: [],
              correct_key: String(item.correct_key || item.answer || item.kunci || '').trim(),
              points: Number(item.points) || 10,
              rtl: Boolean(item.rtl),
              image_data: item.image_data || '',
            };
          }
          let opts = [];
          if (Array.isArray(item.options)) {
            opts = letters.map((k, idx) => {
              const found = item.options.find(o => String(o?.key || '').toUpperCase() === k) || item.options[idx];
              const txt = typeof found === 'string' ? found : (found?.text || found?.value || '');
              return { key: k, text: String(txt).trim() };
            });
          } else {
            opts = letters.map((k) => ({
              key: k,
              text: String(item[k] || item[k.toLowerCase()] || '').trim(),
            }));
          }
          const rawKey = String(item.correct_key || item.answer || item.kunci || 'A').trim().toUpperCase().slice(0, 1);
          return {
            type: 'multiple_choice',
            question_text: String(item.question_text || item.question || item.soal || '').trim(),
            options: opts,
            correct_key: letters.includes(rawKey) ? rawKey : 'A',
            points: Number(item.points) || 2,
            rtl: Boolean(item.rtl),
            image_data: item.image_data || '',
          };
        }).filter(q => q.question_text.length > 0);
      }
    } catch (_) {
      // Fallback to plain-text numbered parser below
    }
  }

  // 2. Fallback: Plain-text numbered question parser ("1. Soal...\nA. ...\nB. ...\nKunci: B")
  const blocks = text.split(/\n(?=\s*\d+[\.\)]\s+)/).map(b => b.trim()).filter(Boolean);
  const out = [];
  for (const block of blocks) {
    const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    const qLine = lines[0].replace(/^\d+[\.\)]\s*/, '').trim();
    if (!qLine) continue;

    const optsMap = {};
    let key = '';
    const extraQ = [];
    for (let i = 1; i < lines.length; i++) {
      const ln = lines[i];
      const optM = ln.match(/^([A-Ea-e])[\.\)]\s+(.+)$/);
      const keyM = ln.match(/^(?:kunci|jawaban|answer)\s*[:\-]\s*([A-Ea-e])/i);
      if (keyM) {
        key = keyM[1].toUpperCase();
      } else if (optM) {
        optsMap[optM[1].toUpperCase()] = optM[2].trim();
      } else {
        extraQ.push(ln);
      }
    }
    const fullQ = [qLine, ...extraQ].join('\n');
    const hasOpts = Object.keys(optsMap).length >= 2;
    if (hasOpts) {
      out.push({
        type: 'multiple_choice',
        question_text: fullQ,
        options: letters.map(k => ({ key: k, text: optsMap[k] || '' })),
        correct_key: letters.includes(key) ? key : 'A',
        points: 2,
        rtl: /[\u0600-\u06FF]/.test(fullQ),
        image_data: '',
      });
    } else {
      out.push({
        type: 'essay',
        question_text: fullQ,
        options: [],
        correct_key: '',
        points: 10,
        rtl: /[\u0600-\u06FF]/.test(fullQ),
        image_data: '',
      });
    }
  }
  return out;
}

export function buildLjkQrPayload({ quizId, studentId, pgCount, optCount }) {
  return JSON.stringify({
    v: 1,
    q: String(quizId || 'local'),
    s: String(studentId || ''),
    n: Number(pgCount) || 20,
    o: Number(optCount) || 4,
  });
}

export function computeExamAnalytics(scans = [], kkm = 75) {
  const list = Array.isArray(scans) ? scans : [];
  if (list.length === 0) {
    return {
      count: 0,
      avg: 0,
      max: 0,
      min: 0,
      passedCount: 0,
      passRate: 0,
      kkm,
      ranked: [],
      items: [],
    };
  }

  const ranked = [...list].sort((a, b) => Number(b.finalScore || 0) - Number(a.finalScore || 0));
  const scores = ranked.map(s => Number(s.finalScore || 0));
  const sum = scores.reduce((a, b) => a + b, 0);
  const avg = Math.round((sum / scores.length) * 10) / 10;
  const max = Math.max(...scores);
  const min = Math.min(...scores);
  const passedCount = scores.filter(v => v >= kkm).length;
  const passRate = Math.round((passedCount / scores.length) * 1000) / 10;

  // Item analysis per question number
  const byNum = new Map();
  for (const scan of list) {
    const ansList = Array.isArray(scan.answers) ? scan.answers : [];
    for (const a of ansList) {
      const n = Number(a.n);
      if (!Number.isFinite(n)) continue;
      if (!byNum.has(n)) {
        byNum.set(n, {
          number: n,
          expected: a.e || '-',
          total: 0,
          correct: 0,
          dist: { A: 0, B: 0, C: 0, D: 0, E: 0, blank: 0 },
        });
      }
      const entry = byNum.get(n);
      entry.total++;
      if (a.st === 'correct') entry.correct++;
      if (a.s && Object.prototype.hasOwnProperty.call(entry.dist, a.s)) {
        entry.dist[a.s]++;
      } else {
        entry.dist.blank++;
      }
    }
  }

  const items = Array.from(byNum.values())
    .sort((a, b) => a.number - b.number)
    .map((entry) => {
      const pctCorrect = entry.total > 0 ? Math.round((entry.correct / entry.total) * 1000) / 10 : 0;
      const difficulty = pctCorrect >= 75 ? 'Mudah' : pctCorrect >= 35 ? 'Sedang' : 'Sulit';
      return { ...entry, pctCorrect, difficulty };
    });

  return {
    count: list.length,
    avg,
    max,
    min,
    passedCount,
    passRate,
    kkm,
    ranked,
    items,
  };
}

// =========================================================================
// MAIN SECTION CONTROLLER
// =========================================================================
export function initBankSoalSection() {
  const sec = document.getElementById('bank-soal');
  if (!sec || isBankSoalInitialized) return;
  isBankSoalInitialized = true;

  let currentQuizId = 'pkg-' + Date.now();
  let questions = [];

  const elTitle = document.getElementById('bs-title');
  const elJenis = document.getElementById('bs-jenis');
  const elKelas = document.getElementById('bs-kelas');
  const elMapel = document.getElementById('bs-mapel');
  const elOptCount = document.getElementById('bs-opt-count');
  const elPaperSize = document.getElementById('bs-paper-size');
  const elSavedSelect = document.getElementById('bs-saved-quizzes');
  const elQList = document.getElementById('bs-questions-list');
  const elPageStyle = document.getElementById('bs-dynamic-page-style');

  const notify = (msg, type = 'info') => {
    if (typeof window.showToast === 'function') window.showToast(msg, type);
  };

  const getOptLetters = () => (Number(elOptCount?.value) === 5 ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D']);

  const applyPaperSize = (size) => {
    const p = size === 'F4' ? 'F4' : 'A4';
    if (elPageStyle) {
      elPageStyle.textContent = p === 'F4'
        ? '@page { size: 215mm 330mm; margin: 10mm; }'
        : '@page { size: A4 portrait; margin: 10mm; }';
    }
    document.querySelectorAll('.bs-print-sheet, .ljk-page').forEach(el => el.setAttribute('data-paper', p));
  };

  elPaperSize?.addEventListener('change', (e) => applyPaperSize(e.target.value));
  applyPaperSize(elPaperSize?.value || 'A4');

  // Populate Kelas & Mapel from Supabase (with safe fallback)
  async function loadDropdowns() {
    let kelasList = [];
    try {
      const { data } = await db.from('classes').select('nama_kelas').order('nama_kelas');
      kelasList = (data || []).map(c => c.nama_kelas).filter(Boolean);
    } catch (_) {}
    if (kelasList.length === 0) {
      try {
        const { data } = await db.from('students').select('kelas');
        kelasList = Array.from(new Set((data || []).map(s => s.kelas).filter(Boolean))).sort();
      } catch (_) {}
    }
    if (kelasList.length === 0) kelasList = ['7A', '7B', '8A', '8B', '9A', '9B'];
    if (elKelas && elKelas.options.length <= 1) {
      kelasList.forEach(k => elKelas.insertAdjacentHTML('beforeend', `<option value="${escapeAttr(k)}">${escapeHTML(k)}</option>`));
      if (kelasList[0]) elKelas.value = kelasList[0];
    }

    let mapelList = [];
    try {
      const { data } = await db.from('subjects').select('nama_mapel, aktif').order('urutan', { ascending: true }).order('nama_mapel');
      mapelList = (data || [])
        .filter(m => m.aktif !== false && !/ekstra[kr]ulikuler/i.test(m.nama_mapel || ''))
        .map(m => m.nama_mapel)
        .filter(Boolean);
    } catch (_) {}
    if (mapelList.length === 0) {
      try {
        const { data: schedData } = await db.from('class_schedules').select('subjects(nama_mapel)');
        mapelList = Array.from(new Set(
          (schedData || [])
            .map(s => s.subjects?.nama_mapel)
            .filter(n => n && !/ekstra[kr]ulikuler/i.test(n))
        )).sort();
      } catch (_) {}
    }
    if (mapelList.length === 0) mapelList = DEFAULT_MAPEL;
    if (elMapel && elMapel.options.length <= 1) {
      mapelList.forEach(m => elMapel.insertAdjacentHTML('beforeend', `<option value="${escapeAttr(m)}">${escapeHTML(m)}</option>`));
      if (mapelList[0]) elMapel.value = mapelList[0];
    }
  }

  // Local + Cloud package persistence
  function getLocalPackages() {
    try {
      const raw = localStorage.getItem(LOCAL_QUIZZES_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (_) {
      return [];
    }
  }

  function refreshSavedSelect() {
    if (!elSavedSelect) return;
    const pkgs = getLocalPackages();
    elSavedSelect.innerHTML = '<option value="">-- Buka Paket Tersimpan --</option>' +
      pkgs.map(p => `<option value="${escapeAttr(p.id)}">${escapeHTML(p.title)} (${escapeHTML(p.kelas || '-')} - ${p.questions?.length || 0} soal)</option>`).join('');
  }

  async function syncCloudPackagesToLocal() {
    try {
      const { data: quizRows, error } = await db
        .from('quizzes')
        .select('id, title, class_name, subject, description, updated_at, quiz_questions(question_order, type, question_text, options, correct_key, points)')
        .order('updated_at', { ascending: false })
        .limit(25);
      if (error || !Array.isArray(quizRows) || quizRows.length === 0) return;

      const local = getLocalPackages();
      const byId = new Map(local.map(p => [p.id, p]));
      for (const q of quizRows) {
        if (byId.has(q.id)) continue;
        const qs = (q.quiz_questions || [])
          .sort((a, b) => (a.question_order || 0) - (b.question_order || 0))
          .map(item => ({
            type: item.type || 'multiple_choice',
            question_text: item.question_text || '',
            options: Array.isArray(item.options) ? item.options : [],
            correct_key: item.correct_key || 'A',
            points: Number(item.points) || (item.type === 'essay' ? 10 : 2),
            rtl: /[\u0600-\u06FF]/.test(item.question_text || ''),
            image_data: '',
          }));
        byId.set(q.id, {
          id: q.id,
          title: q.title || 'Paket Ujian',
          jenis: (q.description || '').split('|')[0]?.trim() || 'Ulangan Harian',
          kelas: q.class_name || '',
          mapel: q.subject || '',
          optCount: (q.description || '').includes('5 opsi') ? 5 : 4,
          paperSize: (q.description || '').includes('F4') ? 'F4' : 'A4',
          updatedAt: q.updated_at || new Date().toISOString(),
          questions: qs,
        });
      }
      localStorage.setItem(LOCAL_QUIZZES_KEY, JSON.stringify(Array.from(byId.values()).slice(0, 30)));
      refreshSavedSelect();
    } catch (_) {}
  }

  async function saveCurrentPackage() {
    const pkg = {
      id: currentQuizId,
      title: (elTitle?.value || 'Paket Ujian').trim(),
      jenis: elJenis?.value || 'Ulangan Harian',
      kelas: elKelas?.value || 'Semua Kelas',
      mapel: elMapel?.value || 'Umum',
      optCount: Number(elOptCount?.value) || 4,
      paperSize: elPaperSize?.value || 'A4',
      updatedAt: new Date().toISOString(),
      questions,
    };

    // 1. Always save local first (instant & offline-safe)
    const pkgs = getLocalPackages().filter(p => p.id !== pkg.id);
    pkgs.unshift(pkg);
    try { localStorage.setItem(LOCAL_QUIZZES_KEY, JSON.stringify(pkgs.slice(0, 30))); } catch (_) {}
    refreshSavedSelect();

    // 2. Sync to Supabase quizzes + quiz_questions
    try {
      const { data: userRes } = await db.auth.getUser();
      const user = userRes?.user;
      if (user) {
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(currentQuizId);
        const totalScore = questions.reduce((sum, q) => sum + (Number(q.points) || (q.type === 'essay' ? 10 : 2)), 0);
        const quizPayload = {
          teacher_id: user.id,
          teacher_name: user.user_metadata?.full_name || user.email || 'Guru',
          class_name: pkg.kelas || 'Semua Kelas',
          subject: pkg.mapel || 'Umum',
          title: pkg.title || 'Paket Ujian',
          description: `${pkg.jenis} | ${pkg.optCount} opsi | ${pkg.paperSize}`,
          duration_minutes: 60,
          total_score: totalScore,
          status: 'published',
        };
        let cloudId = currentQuizId;
        if (isUuid) {
          const { error: upErr } = await db.from('quizzes').update(quizPayload).eq('id', currentQuizId);
          if (upErr) throw upErr;
        } else {
          const { data: ins, error: insErr } = await db.from('quizzes').insert([quizPayload]).select('id').single();
          if (insErr) throw insErr;
          if (ins?.id) {
            cloudId = ins.id;
            currentQuizId = cloudId;
            pkg.id = cloudId;
            const updatedPkgs = getLocalPackages().map(p => (p.id === pkgs[0].id ? pkg : p));
            try { localStorage.setItem(LOCAL_QUIZZES_KEY, JSON.stringify(updatedPkgs)); } catch (_) {}
            refreshSavedSelect();
          }
        }
        if (/^[0-9a-f]{8}-/i.test(cloudId) && questions.length > 0) {
          await db.from('quiz_questions').delete().eq('quiz_id', cloudId);
          const qRows = questions.map((q, idx) => ({
            quiz_id: cloudId,
            question_order: idx + 1,
            type: q.type,
            question_text: q.question_text,
            options: q.type === 'multiple_choice' ? q.options : null,
            correct_key: q.correct_key || null,
            points: Number(q.points) || (q.type === 'essay' ? 10 : 2),
          }));
          const { error: qErr } = await db.from('quiz_questions').insert(qRows);
          if (qErr) throw qErr;
        }
      }
      notify('Paket soal tersimpan (Lokal + Cloud)!', 'success');
    } catch (_) {
      notify('Paket soal tersimpan di browser lokal.', 'success');
    }
  }

  // Render Question Editor List
  function createEmptyQuestion(type = 'multiple_choice') {
    const letters = getOptLetters();
    return {
      type,
      question_text: '',
      options: type === 'multiple_choice' ? letters.map(k => ({ key: k, text: '' })) : [],
      correct_key: type === 'multiple_choice' ? 'A' : '',
      points: type === 'essay' ? 10 : 2,
      rtl: false,
      image_data: '',
    };
  }

  function updateCounters() {
    const pgCnt = questions.filter(q => q.type === 'multiple_choice').length;
    const esCnt = questions.filter(q => q.type === 'essay').length;
    const totPts = questions.reduce((s, q) => s + (Number(q.points) || 0), 0);
    const elPg = document.getElementById('bs-count-pg');
    const elEs = document.getElementById('bs-count-essay');
    const elPt = document.getElementById('bs-total-points');
    const elLjkPg = document.getElementById('bs-ljk-pg-override');
    if (elPg) elPg.textContent = String(pgCnt);
    if (elEs) elEs.textContent = String(esCnt);
    if (elPt) elPt.textContent = String(totPts);
    if (elLjkPg && pgCnt > 0) elLjkPg.value = String(pgCnt);
  }

  function renderQuestionsList() {
    if (!elQList) return;
    updateCounters();
    if (questions.length === 0) {
      elQList.innerHTML = '<div style="text-align:center; padding:26px; color:#64748b; border:1px dashed #cbd5e1; border-radius:10px;">Belum ada soal. Klik <strong>+ Tambah PG</strong>, <strong>+ Tambah Essay</strong>, atau gunakan <strong>Asisten AI</strong> di atas.</div>';
      return;
    }
    const letters = getOptLetters();
    elQList.innerHTML = questions.map((q, idx) => {
      const isPg = q.type === 'multiple_choice';
      const rtlCls = q.rtl ? 'bs-rtl' : '';
      const optsHtml = isPg ? letters.map((k, oi) => {
        const optVal = (q.options?.[oi]?.text) || '';
        return `
          <div class="bs-opt-row">
            <strong style="text-align:center;">${k}.</strong>
            <input type="text" class="input-control ${rtlCls}" data-q-opt="${idx}:${oi}" value="${escapeAttr(optVal)}" placeholder="Pilihan ${k}..." />
            <label class="bs-key-radio">
              <input type="radio" name="bs-key-${idx}" data-q-key="${idx}" value="${k}" ${q.correct_key === k ? 'checked' : ''} />
              <span>Kunci</span>
            </label>
          </div>
        `;
      }).join('') : `
        <div class="form-group" style="margin:6px 0 0;">
          <label style="font-size:11.5px;">Kunci / Rubrik Penilaian Singkat (Untuk Guru)</label>
          <input type="text" class="input-control ${rtlCls}" data-q-essay-key="${idx}" value="${escapeAttr(q.correct_key || '')}" placeholder="Kata kunci jawaban essay..." />
        </div>
      `;

      const imgPreview = q.image_data
        ? `<div style="margin:8px 0; display:flex; align-items:center; gap:10px;"><img src="${escapeAttr(q.image_data)}" alt="Gambar soal" style="max-height:90px; border:1px solid #cbd5e1; border-radius:6px;" /><button type="button" class="bs-btn-sm bs-btn-danger" data-q-rm-img="${idx}">Hapus Gambar</button></div>`
        : '';

      return `
        <div class="bs-q-card" data-q-idx="${idx}">
          <div class="bs-q-head">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <span style="background:${isPg ? '#dcfce7' : '#fef3c7'}; color:${isPg ? '#166534' : '#92400e'}; padding:3px 9px; border-radius:999px; font-size:11px; font-weight:800;">
                No. ${idx + 1} &bull; ${isPg ? 'Pilihan Ganda' : 'Essay'}
              </span>
              <label style="font-size:11.5px; display:inline-flex; align-items:center; gap:4px; cursor:pointer;">
                <input type="checkbox" data-q-rtl="${idx}" ${q.rtl ? 'checked' : ''} />
                <span>Arab (RTL)</span>
              </label>
              <label style="font-size:11.5px; display:inline-flex; align-items:center; gap:4px;">
                <span>Poin:</span>
                <input type="number" min="1" max="100" data-q-pts="${idx}" value="${escapeAttr(String(q.points || (isPg ? 2 : 10)))}" style="width:54px; padding:2px 5px; border:1px solid #cbd5e1; border-radius:5px; text-align:center;" />
              </label>
            </div>
            <div style="display:flex; gap:5px; flex-wrap:wrap;">
              <label class="bs-btn-sm" style="cursor:pointer;">
                <span>+ Gambar</span>
                <input type="file" accept="image/*" data-q-img="${idx}" hidden />
              </label>
              <button type="button" class="bs-btn-sm bs-btn-danger" data-q-del="${idx}">Hapus</button>
            </div>
          </div>
          <div class="form-group" style="margin-bottom:8px;">
            <textarea class="input-control ${rtlCls}" rows="2" data-q-text="${idx}" placeholder="Ketik teks soal nomor ${idx + 1}...">${escapeHTML(q.question_text)}</textarea>
          </div>
          ${imgPreview}
          ${optsHtml}
        </div>
      `;
    }).join('');
  }

  // Delegated listeners for Question Editor
  elQList?.addEventListener('input', (e) => {
    const t = e.target;
    if (t.hasAttribute('data-q-text')) {
      const i = Number(t.getAttribute('data-q-text'));
      if (questions[i]) questions[i].question_text = t.value;
    } else if (t.hasAttribute('data-q-opt')) {
      const [qi, oi] = t.getAttribute('data-q-opt').split(':').map(Number);
      if (questions[qi]?.options?.[oi]) questions[qi].options[oi].text = t.value;
    } else if (t.hasAttribute('data-q-essay-key')) {
      const i = Number(t.getAttribute('data-q-essay-key'));
      if (questions[i]) questions[i].correct_key = t.value;
    } else if (t.hasAttribute('data-q-pts')) {
      const i = Number(t.getAttribute('data-q-pts'));
      if (questions[i]) { questions[i].points = Number(t.value) || 0; updateCounters(); }
    }
  });

  elQList?.addEventListener('change', (e) => {
    const t = e.target;
    if (t.hasAttribute('data-q-key')) {
      const i = Number(t.getAttribute('data-q-key'));
      if (questions[i]) questions[i].correct_key = t.value;
    } else if (t.hasAttribute('data-q-rtl')) {
      const i = Number(t.getAttribute('data-q-rtl'));
      if (questions[i]) { questions[i].rtl = t.checked; renderQuestionsList(); }
    } else if (t.hasAttribute('data-q-img')) {
      const i = Number(t.getAttribute('data-q-img'));
      const file = t.files?.[0];
      if (!file || !questions[i]) return;
      const reader = new FileReader();
      reader.onload = () => {
        questions[i].image_data = String(reader.result || '');
        renderQuestionsList();
      };
      reader.readAsDataURL(file);
    }
  });

  elQList?.addEventListener('click', (e) => {
    const delBtn = e.target.closest('[data-q-del]');
    const rmImgBtn = e.target.closest('[data-q-rm-img]');
    if (delBtn) {
      questions.splice(Number(delBtn.getAttribute('data-q-del')), 1);
      renderQuestionsList();
    } else if (rmImgBtn) {
      const i = Number(rmImgBtn.getAttribute('data-q-rm-img'));
      if (questions[i]) { questions[i].image_data = ''; renderQuestionsList(); }
    }
  });

  // Editor buttons
  document.getElementById('bs-add-pg')?.addEventListener('click', () => {
    questions.push(createEmptyQuestion('multiple_choice'));
    renderQuestionsList();
  });
  document.getElementById('bs-add-pg5')?.addEventListener('click', () => {
    for (let i = 0; i < 5; i++) questions.push(createEmptyQuestion('multiple_choice'));
    renderQuestionsList();
  });
  document.getElementById('bs-add-essay')?.addEventListener('click', () => {
    questions.push(createEmptyQuestion('essay'));
    renderQuestionsList();
  });
  document.getElementById('bs-clear-all')?.addEventListener('click', () => {
    if (questions.length && !confirm('Kosongkan semua soal di paket ini?')) return;
    questions = [];
    renderQuestionsList();
  });

  elOptCount?.addEventListener('change', () => {
    const letters = getOptLetters();
    questions.forEach((q) => {
      if (q.type !== 'multiple_choice') return;
      q.options = letters.map((k, idx) => ({ key: k, text: q.options?.[idx]?.text || '' }));
      if (!letters.includes(q.correct_key)) q.correct_key = 'A';
    });
    renderQuestionsList();
  });

  // Save & Load packages
  document.getElementById('bs-btn-save-quiz')?.addEventListener('click', saveCurrentPackage);
  document.getElementById('bs-btn-new-quiz')?.addEventListener('click', () => {
    currentQuizId = 'pkg-' + Date.now();
    questions = [];
    if (elTitle) elTitle.value = 'Ulangan Harian Baru';
    if (elSavedSelect) elSavedSelect.value = '';
    renderQuestionsList();
    notify('Paket baru siap dibuat.', 'info');
  });
  elSavedSelect?.addEventListener('change', (e) => {
    const id = e.target.value;
    if (!id) return;
    const found = getLocalPackages().find(p => p.id === id);
    if (!found) return;
    currentQuizId = found.id;
    if (elTitle) elTitle.value = found.title || '';
    if (elJenis) elJenis.value = found.jenis || 'Ulangan Harian';
    if (elKelas && found.kelas) elKelas.value = found.kelas;
    if (elMapel && found.mapel) elMapel.value = found.mapel;
    if (elOptCount) elOptCount.value = String(found.optCount || 4);
    if (elPaperSize) { elPaperSize.value = found.paperSize || 'A4'; applyPaperSize(elPaperSize.value); }
    questions = Array.isArray(found.questions) ? found.questions : [];
    renderQuestionsList();
    notify(`Paket "${found.title}" dimuat.`, 'success');
  });

  // =========================================================================
  // DUAL-MODE AI (COPY PROMPT FOR MUSE.AI + OPTIONAL FREE API KEY)
  // =========================================================================
  const loadAiCfg = () => {
    try { return JSON.parse(localStorage.getItem(AI_SETTINGS_KEY) || '{}'); } catch (_) { return {}; }
  };
  const aiCfg = loadAiCfg();
  const elAiProvider = document.getElementById('bs-ai-provider');
  const elAiKey = document.getElementById('bs-ai-key');
  if (elAiProvider && aiCfg.provider) elAiProvider.value = aiCfg.provider;
  if (elAiKey && aiCfg.apiKey) elAiKey.value = aiCfg.apiKey;

  document.getElementById('bs-toggle-apikey')?.addEventListener('click', () => {
    const d = document.getElementById('bs-apikey-drawer');
    if (d) d.style.display = d.style.display === 'none' ? 'block' : 'none';
  });
  document.getElementById('bs-save-apikey')?.addEventListener('click', () => {
    const cfg = { provider: elAiProvider?.value || 'gemini', apiKey: (elAiKey?.value || '').trim() };
    try { localStorage.setItem(AI_SETTINGS_KEY, JSON.stringify(cfg)); } catch (_) {}
    notify('Pengaturan API Key disimpan lokal di browser ini.', 'success');
  });

  const getAiParams = () => ({
    mapel: elMapel?.value || 'Umum',
    kelas: elKelas?.value || 'SMP',
    topic: document.getElementById('bs-ai-topic')?.value.trim() || elTitle?.value.trim() || 'Materi Semester 1',
    pgCount: Math.max(0, Number(document.getElementById('bs-ai-pg-count')?.value) || 0),
    essayCount: Math.max(0, Number(document.getElementById('bs-ai-essay-count')?.value) || 0),
    optCount: Number(elOptCount?.value) || 4,
    level: document.getElementById('bs-ai-level')?.value || 'Sedang',
    lang: document.getElementById('bs-ai-lang')?.value || 'Bahasa Indonesia',
  });

  document.getElementById('bs-btn-copy-prompt')?.addEventListener('click', async () => {
    const prompt = buildAIPrompt(getAiParams());
    try {
      await navigator.clipboard.writeText(prompt);
      notify('Prompt disalin! Tempel di Muse.ai / ChatGPT / Gemini, lalu tempel hasilnya di kotak bawah.', 'success');
    } catch (_) {
      const ta = document.getElementById('bs-ai-paste');
      if (ta) { ta.value = prompt; ta.select(); }
      notify('Prompt ditampilkan di kotak bawah (salin manual dengan Ctrl+C).', 'info');
    }
  });

  document.getElementById('bs-btn-parse-ai')?.addEventListener('click', () => {
    const raw = document.getElementById('bs-ai-paste')?.value || '';
    const parsed = parseAIQuestionsOutput(raw, Number(elOptCount?.value) || 4);
    const statusEl = document.getElementById('bs-ai-status');
    if (parsed.length === 0) {
      if (statusEl) statusEl.textContent = 'Format belum terbaca. Pastikan menempel JSON atau daftar soal bernomor.';
      notify('Gagal membaca soal dari teks tempelan.', 'warning');
      return;
    }
    questions = questions.concat(parsed);
    renderQuestionsList();
    if (statusEl) statusEl.textContent = `Berhasil menambahkan ${parsed.length} soal!`;
    notify(`${parsed.length} soal berhasil diimport!`, 'success');
  });

  document.getElementById('bs-btn-ai-direct')?.addEventListener('click', async () => {
    const cfg = loadAiCfg();
    const apiKey = (elAiKey?.value || cfg.apiKey || '').trim();
    const provider = elAiProvider?.value || cfg.provider || 'gemini';
    if (!apiKey) {
      const d = document.getElementById('bs-apikey-drawer');
      if (d) d.style.display = 'block';
      notify('Isi API Key gratis (Gemini/Groq) dulu, atau gunakan tombol "1. Salin Prompt" untuk Muse.ai.', 'warning');
      return;
    }
    const btn = document.getElementById('bs-btn-ai-direct');
    const prompt = buildAIPrompt(getAiParams());
    if (btn) { btn.disabled = true; btn.textContent = 'Sedang membuat soal...'; }
    try {
      let textOut = '';
      if (provider === 'groq') {
        const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
          body: JSON.stringify({ model: 'llama-3.3-70b-versatile', messages: [{ role: 'user', content: prompt }], temperature: 0.4 }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error?.message || `HTTP ${res.status}`);
        textOut = data?.choices?.[0]?.message?.content || '';
      } else {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.4 } }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error?.message || `HTTP ${res.status}`);
        textOut = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      }
      const parsed = parseAIQuestionsOutput(textOut, Number(elOptCount?.value) || 4);
      if (parsed.length === 0) throw new Error('AI tidak mengembalikan daftar soal valid.');
      questions = questions.concat(parsed);
      renderQuestionsList();
      notify(`${parsed.length} soal berhasil dibuat otomatis!`, 'success');
    } catch (err) {
      notify('Generate AI gagal: ' + err.message, 'error');
    } finally {
      if (btn) { btn.disabled = false; btn.innerHTML = '<span class="material-symbols-outlined text-sm">auto_awesome</span><span>Generate 1-Klik (Pakai API Key)</span>'; }
    }
  });

  // =========================================================================
  // PANEL 2: CETAK NASKAH SOAL
  // =========================================================================
  function renderNaskahPreview() {
    const area = document.getElementById('bs-naskah-print-area');
    if (!area) return;
    const showKey = Boolean(document.getElementById('bs-naskah-show-key')?.checked);
    const teacherName = document.getElementById('bs-naskah-teacher')?.value.trim() || '-';
    const paper = elPaperSize?.value || 'A4';
    const pgList = questions.filter(q => q.type === 'multiple_choice');
    const esList = questions.filter(q => q.type === 'essay');

    const pgHtml = pgList.length === 0 ? '<p style="color:#64748b; font-size:12px;">Belum ada soal Pilihan Ganda.</p>' : pgList.map((q, idx) => `
      <div style="margin-bottom:12px; break-inside:avoid;" class="${q.rtl ? 'bs-rtl' : ''}">
        <div style="font-size:13px; margin-bottom:4px;"><strong>${idx + 1}.</strong> ${escapeHTML(q.question_text).replace(/\n/g, '<br>')}</div>
        ${q.image_data ? `<img src="${escapeAttr(q.image_data)}" alt="Gambar" style="max-height:140px; margin:4px 0 6px; border-radius:4px;" />` : ''}
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:3px 16px; padding-left:18px; font-size:12.5px;">
          ${(q.options || []).map(o => `<div><strong>${escapeHTML(o.key)}.</strong> ${escapeHTML(o.text)} ${showKey && q.correct_key === o.key ? '<span style="color:#15803d;font-weight:800;">[KUNCI]</span>' : ''}</div>`).join('')}
        </div>
      </div>
    `).join('');

    const esHtml = esList.length === 0 ? '' : `
      <h4 style="font-size:13px; font-weight:800; margin:16px 0 8px; border-bottom:1px solid #334155; padding-bottom:4px;">B. SOAL URAIAN / ESSAY</h4>
      ${esList.map((q, idx) => `
        <div style="margin-bottom:10px; break-inside:avoid;" class="${q.rtl ? 'bs-rtl' : ''}">
          <div style="font-size:13px;"><strong>${idx + 1}.</strong> ${escapeHTML(q.question_text).replace(/\n/g, '<br>')}</div>
          ${q.image_data ? `<img src="${escapeAttr(q.image_data)}" alt="Gambar" style="max-height:140px; margin:4px 0 6px; border-radius:4px;" />` : ''}
          ${showKey && q.correct_key ? `<div style="font-size:11.5px; color:#15803d; margin-top:3px;"><em>Rubrik/Kunci: ${escapeHTML(q.correct_key)}</em></div>` : ''}
        </div>
      `).join('')}
    `;

    area.innerHTML = `
      <div class="bs-print-sheet" data-paper="${escapeAttr(paper)}">
        <div class="bs-kop">
          <img src="../../assets/logo/1.webp" alt="Logo SMP Annida" />
          <div class="bs-kop-center">
            <p style="font-weight:700; text-transform:uppercase; letter-spacing:0.06em;">Yayasan Annida Al Islamy Setu</p>
            <h2>${escapeHTML((elTitle?.value || 'NASKAH SOAL ULANGAN').toUpperCase())}</h2>
            <h3>SMP ANNIDA AL-ISLAMY SETU BEKASI</h3>
            <p>Gg. Al-Ikhlas No.47, Kp. Rawa Atug, Desa Cibening, Kec. Setu, Kab. Bekasi 17320</p>
          </div>
          <div style="width:58px;"></div>
        </div>
        <table style="width:100%; font-size:12px; margin-bottom:14px; border-collapse:collapse;">
          <tr>
            <td style="width:50%; padding:2px 0;">Mata Pelajaran : <strong>${escapeHTML(elMapel?.value || '-')}</strong></td>
            <td style="width:50%; padding:2px 0;">Jenis Penilaian : <strong>${escapeHTML(elJenis?.value || '-')}</strong></td>
          </tr>
          <tr>
            <td style="padding:2px 0;">Kelas : <strong>${escapeHTML(elKelas?.value || '-')}</strong></td>
            <td style="padding:2px 0;">Guru Mapel : <strong>${escapeHTML(teacherName)}</strong></td>
          </tr>
        </table>
        <h4 style="font-size:13px; font-weight:800; margin:10px 0 8px; border-bottom:1px solid #334155; padding-bottom:4px;">A. SOAL PILIHAN GANDA</h4>
        ${pgHtml}
        ${esHtml}
      </div>
    `;
  }

  document.getElementById('bs-naskah-show-key')?.addEventListener('change', renderNaskahPreview);
  document.getElementById('bs-naskah-teacher')?.addEventListener('input', renderNaskahPreview);
  document.getElementById('bs-btn-print-naskah')?.addEventListener('click', () => {
    renderNaskahPreview();
    document.body.setAttribute('data-bs-print', 'naskah');
    window.print();
    setTimeout(() => document.body.removeAttribute('data-bs-print'), 500);
  });

  // =========================================================================
  // PANEL 3: CETAK LJK CERDAS (4 FIDUCIAL MARKERS + QR + OMR BUBBLES)
  // =========================================================================
  const elLjkMode = document.getElementById('bs-ljk-mode');
  const elBlankWrap = document.getElementById('bs-ljk-blank-wrap');
  elLjkMode?.addEventListener('change', () => {
    if (elBlankWrap) elBlankWrap.hidden = elLjkMode.value !== 'blank';
  });

  function buildOmrBlocksHtml(pgCount, letters) {
    const cols = Math.ceil(pgCount / 10);
    const blocks = [];
    for (let start = 1; start <= pgCount; start += 10) {
      const end = Math.min(pgCount, start + 9);
      let rows = '';
      for (let num = start; num <= end; num++) {
        rows += `
          <div class="ljk-row" data-omr-q="${num}">
            <span class="ljk-num">${num}.</span>
            <div class="ljk-bubbles" style="grid-template-columns:repeat(${letters.length}, 1fr);">
              ${letters.map(k => `<span class="ljk-bubble" data-omr-opt="${k}">${k}</span>`).join('')}
            </div>
          </div>
        `;
      }
      blocks.push(`<div class="ljk-col-block">${rows}</div>`);
    }
    return `
      <div class="ljk-omr-zone" data-omr-pg="${pgCount}" data-omr-opts="${letters.length}">
        <div class="ljk-marker ljk-m-tl"></div>
        <div class="ljk-marker ljk-m-tr"></div>
        <div class="ljk-marker ljk-m-bl"></div>
        <div class="ljk-marker ljk-m-br"></div>
        <div class="ljk-omr-grid" style="grid-template-columns:repeat(${cols}, 1fr);">${blocks.join('')}</div>
      </div>
    `;
  }

  async function renderLjkPreview() {
    const area = document.getElementById('bs-ljk-print-area');
    const statusEl = document.getElementById('bs-ljk-status');
    const printBtn = document.getElementById('bs-btn-print-ljk');
    if (!area) return;

    const mode = elLjkMode?.value || 'class';
    const kelas = elKelas?.value || '';
    const mapel = elMapel?.value || '-';
    const title = elTitle?.value || 'ULANGAN';
    const paper = elPaperSize?.value || 'A4';
    const letters = getOptLetters();
    const pgCount = Math.max(5, Math.min(50, Number(document.getElementById('bs-ljk-pg-override')?.value) || 20));
    const includeEssay = Boolean(document.getElementById('bs-ljk-include-essay')?.checked);

    if (statusEl) statusEl.textContent = 'Membuat QR Code & lembar LJK siap scan...';
    let targets = [];
    if (mode === 'class' && kelas) {
      try {
        const { data } = await db.from('students').select('id, nama_lengkap, nisn').eq('kelas', kelas).order('nama_lengkap');
        targets = (data || []).map(s => ({ id: s.id, nama: s.nama_lengkap, nisn: s.nisn || '-' }));
      } catch (_) {}
    }
    if (targets.length === 0) {
      const blankCount = mode === 'blank' ? Math.max(1, Math.min(40, Number(document.getElementById('bs-ljk-blank-count')?.value) || 5)) : 1;
      for (let i = 0; i < blankCount; i++) {
        targets.push({ id: '', nama: '...............................................', nisn: '........................' });
      }
    }

    const omrHtml = buildOmrBlocksHtml(pgCount, letters);
    const essayHtml = includeEssay ? `
      <div class="ljk-essay-box">
        <div style="font-size:11px; font-weight:800; margin-bottom:4px;">B. JAWABAN URAIAN / ESSAY (Tulis rapi di dalam kotak)</div>
        ${Array.from({ length: 8 }, () => '<div class="ljk-essay-line"></div>').join('')}
      </div>
    ` : '';

    const pagesHtml = [];
    for (const st of targets) {
      const payload = buildLjkQrPayload({ quizId: currentQuizId, studentId: st.id, pgCount, optCount: letters.length });
      const qrDataUrl = await QRCode.toDataURL(payload, { width: 120, margin: 1, errorCorrectionLevel: 'M' });
      pagesHtml.push(`
        <div class="ljk-page" data-paper="${escapeAttr(paper)}">
          <div class="ljk-frame">
            <div class="ljk-header">
              <img src="../../assets/logo/1.webp" alt="Logo" style="width:50px; height:50px; object-fit:contain;" />
              <div style="text-align:center;">
                <div style="font-size:10.5px; font-weight:700; letter-spacing:0.06em;">SMP ANNIDA AL-ISLAMY SETU</div>
                <div style="font-size:15px; font-weight:900; margin:1px 0;">LEMBAR JAWABAN KOMPUTER (LJK)</div>
                <div style="font-size:11px; font-weight:700;">${escapeHTML(title)} &bull; ${escapeHTML(mapel)}</div>
              </div>
              <div class="ljk-qr-box">
                <img src="${qrDataUrl}" alt="QR Identitas LJK" />
                <div class="ljk-qr-caption">SCAN ID</div>
              </div>
            </div>

            <div class="ljk-identity">
              <div>Nama Siswa : <strong>${escapeHTML(st.nama)}</strong></div>
              <div>Kelas : <strong>${escapeHTML(kelas || '..........')}</strong></div>
              <div>NISN : <strong>${escapeHTML(st.nisn)}</strong></div>
              <div>Tanggal : <strong>____ / ____ / 202__</strong></div>
            </div>

            <div class="ljk-guide">
              <span><strong>PETUNJUK:</strong> Hitamkan penuh bulatan jawaban menggunakan pensil 2B atau pulpen hitam. Jangan mencoret 4 kotak hitam di sudut area jawaban.</span>
              <span style="white-space:nowrap;">Benar: <strong>&#9679;</strong> &nbsp; Salah: &#9711;</span>
            </div>

            <div style="font-size:11px; font-weight:800; margin-bottom:6px;">A. JAWABAN PILIHAN GANDA (${pgCount} SOAL)</div>
            ${omrHtml}
            ${essayHtml}
          </div>
        </div>
      `);
    }

    area.innerHTML = pagesHtml.join('');
    if (statusEl) {
      statusEl.textContent = mode === 'class' && targets[0]?.id
        ? `${targets.length} lembar LJK pre-filled (${kelas}) siap cetak (${paper}).`
        : `${targets.length} lembar LJK cadangan kosong siap cetak (${paper}).`;
    }
    if (printBtn) printBtn.disabled = false;
  }

  document.getElementById('bs-btn-render-ljk')?.addEventListener('click', renderLjkPreview);
  document.getElementById('bs-btn-print-ljk')?.addEventListener('click', () => {
    document.body.setAttribute('data-bs-print', 'ljk');
    window.print();
    setTimeout(() => document.body.removeAttribute('data-bs-print'), 500);
  });

  // =========================================================================
  // PANEL 4: SCANNER LJK CERDAS (TAHAP 2 - OMR + QR + OVERLAY + OVERRIDE)
  // =========================================================================
  const elScanVideo = document.getElementById('bs-scan-video');
  const elScanSrcCanvas = document.getElementById('bs-scan-source-canvas');
  const elScanWarpCanvas = document.getElementById('bs-scan-warped-canvas');
  const elScanQrBadge = document.getElementById('bs-scan-qr-badge');
  const elScanStudent = document.getElementById('bs-scan-student');
  const elScanThresh = document.getElementById('bs-scan-thresh');
  const elScanThreshVal = document.getElementById('bs-scan-thresh-val');
  const elScanDx = document.getElementById('bs-scan-dx');
  const elScanDy = document.getElementById('bs-scan-dy');
  const elScanPgSummary = document.getElementById('bs-scan-pg-summary');
  const elScanPgScore = document.getElementById('bs-scan-pg-score');
  const elScanEssayScore = document.getElementById('bs-scan-essay-score');
  const elScanOverrideGrid = document.getElementById('bs-scan-override-grid');
  const elScanHistoryTbody = document.getElementById('bs-scan-history-tbody');
  const elScanHistoryCount = document.getElementById('bs-scan-history-count');

  let scanCameraStream = null;
  let scanSourceImageData = null; // Full captured ImageData
  let scanCorners = null;         // { tl, tr, br, bl } in source canvas pixel coords
  let scanDraggingCorner = null;
  let scanLastEvaluation = null;  // { results, summary }
  let scanMeta = { pgCount: 20, optCount: 4, qrDetected: false };
  let scanClassStudents = [];

  function readSavedScans() {
    try {
      return JSON.parse(localStorage.getItem(LOCAL_SCANS_KEY) || '[]');
    } catch (_) {
      return [];
    }
  }
  function writeSavedScans(list) {
    localStorage.setItem(LOCAL_SCANS_KEY, JSON.stringify(list));
  }

  async function loadScanStudentsDropdown() {
    if (!elScanStudent) return;
    const kelas = elKelas?.value || '';
    const prev = elScanStudent.value;
    scanClassStudents = [];
    try {
      const q = db.from('students').select('id, nama_lengkap, nisn, kelas').order('nama_lengkap');
      const { data } = kelas ? await q.eq('kelas', kelas) : await q.limit(120);
      scanClassStudents = data || [];
    } catch (_) {}

    elScanStudent.innerHTML = '<option value="">-- Pilih Siswa --</option>' +
      scanClassStudents.map(s =>
        `<option value="${escapeAttr(s.id)}">${escapeHTML(s.nama_lengkap)} (${escapeHTML(s.kelas || '-')})</option>`
      ).join('');
    if (prev) elScanStudent.value = prev;
  }

  function getActiveAnswerKeys(pgCount) {
    const pgQuestions = questions.filter(q => q.type !== 'essay');
    const keys = [];
    for (let i = 0; i < pgCount; i++) {
      keys.push(pgQuestions[i]?.correct_key || '');
    }
    return keys;
  }

  function drawSourceCanvasWithCorners() {
    if (!elScanSrcCanvas || !scanSourceImageData) return;
    const ctx = elScanSrcCanvas.getContext('2d');
    elScanSrcCanvas.width = scanSourceImageData.width;
    elScanSrcCanvas.height = scanSourceImageData.height;
    ctx.putImageData(scanSourceImageData, 0, 0);

    if (!scanCorners) return;
    const pts = [
      { key: 'tl', label: 'TL', pt: scanCorners.tl },
      { key: 'tr', label: 'TR', pt: scanCorners.tr },
      { key: 'br', label: 'BR', pt: scanCorners.br },
      { key: 'bl', label: 'BL', pt: scanCorners.bl },
    ];

    ctx.save();
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = Math.max(2, Math.round(elScanSrcCanvas.width / 260));
    ctx.beginPath();
    ctx.moveTo(scanCorners.tl.x, scanCorners.tl.y);
    ctx.lineTo(scanCorners.tr.x, scanCorners.tr.y);
    ctx.lineTo(scanCorners.br.x, scanCorners.br.y);
    ctx.lineTo(scanCorners.bl.x, scanCorners.bl.y);
    ctx.closePath();
    ctx.stroke();

    const r = Math.max(8, Math.round(elScanSrcCanvas.width / 65));
    for (const item of pts) {
      ctx.fillStyle = '#16a34a';
      ctx.beginPath();
      ctx.arc(item.pt.x, item.pt.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${Math.max(10, Math.round(r * 0.9))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(item.label, item.pt.x, item.pt.y);
    }
    ctx.restore();
  }

  function renderScanOverrideGrid() {
    if (!elScanOverrideGrid || !scanLastEvaluation) return;
    const letters = scanMeta.optCount === 5 ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D'];
    elScanOverrideGrid.innerHTML = scanLastEvaluation.results.map((r, idx) => {
      const cls = `st-${r.status}`;
      const badge = r.expected ? `Kunci:${r.expected}` : 'No Key';
      const opts = ['<option value="">-</option>', ...letters.map(k => `<option value="${k}" ${r.selected === k ? 'selected' : ''}>${k}</option>`)].join('');
      return `
        <div class="bs-ov-chip ${cls}">
          <span><strong>#${r.number}</strong> <small style="color:#475569;">${escapeHTML(badge)}</small></span>
          <select class="bs-ov-select" data-ov-idx="${idx}">${opts}</select>
        </div>
      `;
    }).join('');

    elScanOverrideGrid.querySelectorAll('.bs-ov-select').forEach((sel) => {
      sel.addEventListener('change', () => {
        const idx = Number(sel.dataset.ovIdx);
        const r = scanLastEvaluation.results[idx];
        if (!r) return;
        const val = sel.value || null;
        r.selected = val;
        if (!val) r.status = 'blank';
        else if (!r.expected) r.status = 'detected';
        else r.status = val === r.expected ? 'correct' : 'wrong';

        recomputeSummaryFromResults();
        drawWarpedOverlayOnly();
        renderScanOverrideGrid();
      });
    });
  }

  function recomputeSummaryFromResults() {
    if (!scanLastEvaluation) return;
    let correct = 0;
    let wrong = 0;
    let uncertain = 0;
    for (const r of scanLastEvaluation.results) {
      if (r.status === 'correct') correct++;
      else if (r.status === 'wrong') wrong++;
      else if (r.status === 'blank' || r.status === 'double') uncertain++;
    }
    const total = scanLastEvaluation.results.length;
    const pct = total > 0 ? Math.round((correct / total) * 1000) / 10 : 0;
    scanLastEvaluation.summary = {
      ...scanLastEvaluation.summary,
      totalPg: total,
      correctCount: correct,
      wrongCount: wrong,
      uncertainCount: uncertain,
      pgPercent: pct,
    };
    if (elScanPgSummary) {
      elScanPgSummary.textContent = `${correct} Benar / ${wrong} Salah / ${uncertain} Kosong-Ganda (dari ${total})`;
    }
    if (elScanPgScore) {
      elScanPgScore.textContent = `${pct}`;
    }
  }

  let cachedWarpedImageData = null;

  function drawWarpedOverlayOnly() {
    if (!elScanWarpCanvas || !cachedWarpedImageData || !scanLastEvaluation) return;
    const ctx = elScanWarpCanvas.getContext('2d');
    elScanWarpCanvas.width = cachedWarpedImageData.width;
    elScanWarpCanvas.height = cachedWarpedImageData.height;
    ctx.putImageData(cachedWarpedImageData, 0, 0);

    ctx.save();
    for (const r of scanLastEvaluation.results) {
      const color = r.status === 'correct'
        ? '#16a34a'
        : r.status === 'wrong'
          ? '#dc2626'
          : '#d97706';

      for (const o of r.options) {
        const isPicked = r.selected === o.key;
        const isExpected = r.expected === o.key;
        if (isPicked) {
          ctx.strokeStyle = color;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(o.cx, o.cy, r.radius + 3, 0, Math.PI * 2);
          ctx.stroke();
        } else if (isExpected && r.status !== 'correct') {
          // Highlight expected answer in dashed green ring
          ctx.strokeStyle = '#16a34a';
          ctx.lineWidth = 2;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.arc(o.cx, o.cy, r.radius + 3, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    }
    ctx.restore();
  }

  function runOmrEvaluationFromCorners() {
    if (!scanSourceImageData || !scanCorners) return;
    const warped = warpPerspective(scanSourceImageData, scanCorners, 900, 420);
    cachedWarpedImageData = new ImageData(warped.data, warped.width, warped.height);

    const pgCount = scanMeta.pgCount || Math.max(5, questions.filter(q => q.type !== 'essay').length || 20);
    const optCount = scanMeta.optCount || Number(elOptCount?.value) || 4;
    const answerKeys = getActiveAnswerKeys(pgCount);
    const threshold = Number(elScanThresh?.value) || 0.28;
    const dx = Number(elScanDx?.value) || 0;
    const dy = Number(elScanDy?.value) || 0;

    scanLastEvaluation = evaluateOmrGrid(cachedWarpedImageData, pgCount, optCount, answerKeys, {
      threshold,
      offset: { dx, dy },
    });

    recomputeSummaryFromResults();
    drawWarpedOverlayOnly();
    renderScanOverrideGrid();
  }

  function processCapturedImage(sourceCanvasOrImage) {
    if (!elScanSrcCanvas) return;
    const maxW = 1000;
    const srcW = sourceCanvasOrImage.videoWidth || sourceCanvasOrImage.naturalWidth || sourceCanvasOrImage.width;
    const srcH = sourceCanvasOrImage.videoHeight || sourceCanvasOrImage.naturalHeight || sourceCanvasOrImage.height;
    if (!srcW || !srcH) return;

    const scale = Math.min(1, maxW / srcW);
    const w = Math.round(srcW * scale);
    const h = Math.round(srcH * scale);

    elScanSrcCanvas.width = w;
    elScanSrcCanvas.height = h;
    const ctx = elScanSrcCanvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(sourceCanvasOrImage, 0, 0, w, h);
    scanSourceImageData = ctx.getImageData(0, 0, w, h);

    // 1. Decode QR Code offline
    const qr = decodeLjkQr(scanSourceImageData);
    const pgFallback = Math.max(5, questions.filter(q => q.type !== 'essay').length || Number(document.getElementById('bs-ljk-pg-override')?.value) || 20);
    const optFallback = Number(elOptCount?.value) || 4;

    if (qr && qr.pgCount > 0) {
      scanMeta = { pgCount: qr.pgCount, optCount: qr.optCount, qrDetected: true };
      if (elScanQrBadge) {
        elScanQrBadge.textContent = `QR Terbaca (${qr.pgCount} PG, ${qr.optCount} Opsi)`;
        elScanQrBadge.style.color = '#166534';
        elScanQrBadge.style.borderColor = '#86efac';
      }
      if (qr.studentId && elScanStudent) {
        elScanStudent.value = qr.studentId;
      }
    } else {
      scanMeta = { pgCount: pgFallback, optCount: optFallback, qrDetected: false };
      if (elScanQrBadge) {
        elScanQrBadge.textContent = 'QR tidak terbaca (pakai setelan paket aktif)';
        elScanQrBadge.style.color = '#b45309';
        elScanQrBadge.style.borderColor = '#fcd34d';
      }
    }

    // 2. Detect 4 corner fiducial markers
    const detected = detectFiducialMarkers(scanSourceImageData);
    if (detected) {
      scanCorners = { tl: detected.tl, tr: detected.tr, br: detected.br, bl: detected.bl };
    } else {
      // Fallback default inset box for manual adjustment
      scanCorners = {
        tl: { x: Math.round(w * 0.08), y: Math.round(h * 0.32) },
        tr: { x: Math.round(w * 0.92), y: Math.round(h * 0.32) },
        br: { x: Math.round(w * 0.92), y: Math.round(h * 0.90) },
        bl: { x: Math.round(w * 0.08), y: Math.round(h * 0.90) },
      };
      window.showToast?.('4 sudut hitam belum terdeteksi otomatis, silakan seret titik sudut hijau secara manual.', 'info');
    }

    drawSourceCanvasWithCorners();
    runOmrEvaluationFromCorners();
  }

  // Draggable corner handles on source canvas (mouse & touch)
  function getCanvasCoordsFromEvent(e) {
    const rect = elScanSrcCanvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * elScanSrcCanvas.width,
      y: ((clientY - rect.top) / rect.height) * elScanSrcCanvas.height,
    };
  }

  function handleCornerDown(e) {
    if (!scanCorners) return;
    const p = getCanvasCoordsFromEvent(e);
    const hitR = Math.max(22, elScanSrcCanvas.width / 22);
    for (const k of ['tl', 'tr', 'br', 'bl']) {
      const dist = Math.hypot(p.x - scanCorners[k].x, p.y - scanCorners[k].y);
      if (dist <= hitR) {
        scanDraggingCorner = k;
        e.preventDefault();
        break;
      }
    }
  }
  function handleCornerMove(e) {
    if (!scanDraggingCorner || !scanCorners) return;
    e.preventDefault();
    const p = getCanvasCoordsFromEvent(e);
    scanCorners[scanDraggingCorner] = {
      x: Math.max(0, Math.min(elScanSrcCanvas.width, p.x)),
      y: Math.max(0, Math.min(elScanSrcCanvas.height, p.y)),
    };
    drawSourceCanvasWithCorners();
  }
  function handleCornerUp() {
    if (!scanDraggingCorner) return;
    scanDraggingCorner = null;
    runOmrEvaluationFromCorners();
  }

  elScanSrcCanvas?.addEventListener('mousedown', handleCornerDown);
  window.addEventListener('mousemove', handleCornerMove);
  window.addEventListener('mouseup', handleCornerUp);
  elScanSrcCanvas?.addEventListener('touchstart', handleCornerDown, { passive: false });
  elScanSrcCanvas?.addEventListener('touchmove', handleCornerMove, { passive: false });
  elScanSrcCanvas?.addEventListener('touchend', handleCornerUp);

  // Camera controls
  const btnStartCam = document.getElementById('bs-scan-start-cam');
  const btnCapture = document.getElementById('bs-scan-capture');
  const btnStopCam = document.getElementById('bs-scan-stop-cam');

  function stopScanCamera() {
    if (scanCameraStream) {
      scanCameraStream.getTracks().forEach(t => t.stop());
      scanCameraStream = null;
    }
    if (elScanVideo) {
      elScanVideo.srcObject = null;
      elScanVideo.hidden = true;
    }
    if (elScanSrcCanvas) elScanSrcCanvas.hidden = false;
    if (btnCapture) btnCapture.hidden = true;
    if (btnStopCam) btnStopCam.hidden = true;
  }

  btnStartCam?.addEventListener('click', async () => {
    try {
      scanCameraStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      });
      if (elScanVideo) {
        elScanVideo.srcObject = scanCameraStream;
        elScanVideo.hidden = false;
      }
      if (elScanSrcCanvas) elScanSrcCanvas.hidden = true;
      if (btnCapture) btnCapture.hidden = false;
      if (btnStopCam) btnStopCam.hidden = false;
    } catch (err) {
      window.showToast?.(`Kamera tidak tersedia: ${err.message}`, 'error');
    }
  });

  btnCapture?.addEventListener('click', () => {
    if (!elScanVideo || elScanVideo.readyState < 2) return;
    const snap = document.createElement('canvas');
    snap.width = elScanVideo.videoWidth;
    snap.height = elScanVideo.videoHeight;
    snap.getContext('2d').drawImage(elScanVideo, 0, 0);
    stopScanCamera();
    processCapturedImage(snap);
  });

  btnStopCam?.addEventListener('click', stopScanCamera);

  // File upload handler
  document.getElementById('bs-scan-file')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopScanCamera();
    const img = new Image();
    img.onload = () => {
      processCapturedImage(img);
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(file);
    e.target.value = '';
  });

  // Synthetic Demo LJK generator (so teachers can test OMR + QR immediately without printing)
  document.getElementById('bs-scan-demo')?.addEventListener('click', async () => {
    stopScanCamera();
    const pgCount = Math.max(5, Math.min(40, questions.filter(q => q.type !== 'essay').length || 20));
    const optCount = Number(elOptCount?.value) || 4;
    const answerKeys = getActiveAnswerKeys(pgCount);
    const letters = optCount === 5 ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D'];
    const sampleStudentId = scanClassStudents[0]?.id || 'demo-student';

    const c = document.createElement('canvas');
    c.width = 960;
    c.height = 620;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(0, 0, c.width, c.height);

    // Paper background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(40, 24, 880, 572);

    // Header text + real QR Code
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('SIMULASI LJK CERDAS - SMP ANNIDA AL-ISLAMY SETU', 70, 68);
    ctx.font = '13px sans-serif';
    ctx.fillText(`Paket: ${elTitle?.value || 'Ulangan'} | ${pgCount} Soal PG (${optCount} Opsi)`, 70, 92);

    const qrPayload = buildLjkQrPayload({ quizId: currentQuizId, studentId: sampleStudentId, pgCount, optCount });
    const qrCanvas = document.createElement('canvas');
    await QRCode.toCanvas(qrCanvas, qrPayload, { width: 112, margin: 1, errorCorrectionLevel: 'M' });
    ctx.drawImage(qrCanvas, 780, 34);

    // Draw OMR zone with 4 solid black corner markers
    const zx = 70;
    const zy = 165;
    const zw = 820;
    const zh = 400;
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 2;
    ctx.strokeRect(zx, zy, zw, zh);

    const mSize = 20;
    ctx.fillStyle = '#000000';
    ctx.fillRect(zx + 6, zy + 6, mSize, mSize);
    ctx.fillRect(zx + zw - 6 - mSize, zy + 6, mSize, mSize);
    ctx.fillRect(zx + 6, zy + zh - 6 - mSize, mSize, mSize);
    ctx.fillRect(zx + zw - 6 - mSize, zy + zh - 6 - mSize, mSize, mSize);

    // Marker-center bounding box
    const bx = zx + 6 + mSize / 2;
    const by = zy + 6 + mSize / 2;
    const bw = zw - 12 - mSize;
    const bh = zh - 12 - mSize;

    const coords = getOmrBubbleCoords(pgCount, optCount);
    for (let i = 0; i < coords.length; i++) {
      const q = coords[i];
      const expected = answerKeys[i] || letters[i % letters.length];
      // Simulate ~80% correct, ~15% wrong, ~5% blank
      const picked = i % 11 === 10 ? null : (i % 5 === 4 ? letters[(letters.indexOf(expected) + 1) % letters.length] : expected);

      for (const o of q.options) {
        const px = bx + o.u * bw;
        const py = by + o.v * bh;
        ctx.beginPath();
        ctx.arc(px, py, 9, 0, Math.PI * 2);
        if (picked === o.key) {
          ctx.fillStyle = '#111827';
          ctx.fill();
        } else {
          ctx.strokeStyle = '#334155';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }
    }

    processCapturedImage(c);
    window.showToast?.('Simulasi LJK + QR berhasil dipindai!', 'success');
  });

  // Live calibration controls
  elScanThresh?.addEventListener('input', () => {
    if (elScanThreshVal) elScanThreshVal.textContent = elScanThresh.value;
    runOmrEvaluationFromCorners();
  });
  elScanDx?.addEventListener('input', runOmrEvaluationFromCorners);
  elScanDy?.addEventListener('input', runOmrEvaluationFromCorners);
  document.getElementById('bs-scan-reset-corners')?.addEventListener('click', () => {
    if (!scanSourceImageData) return;
    const det = detectFiducialMarkers(scanSourceImageData);
    if (det) {
      scanCorners = { tl: det.tl, tr: det.tr, br: det.br, bl: det.bl };
      drawSourceCanvasWithCorners();
      runOmrEvaluationFromCorners();
      window.showToast?.('4 sudut marker berhasil dideteksi ulang.', 'success');
    } else {
      window.showToast?.('Marker tidak terdeteksi otomatis. Silakan geser manual.', 'info');
    }
  });

  // Save scan result & render history table
  function renderScanHistoryTable() {
    if (!elScanHistoryTbody) return;
    const all = readSavedScans();
    const filtered = all.filter(item => item.quizId === currentQuizId);
    if (elScanHistoryCount) elScanHistoryCount.textContent = String(filtered.length);

    if (filtered.length === 0) {
      elScanHistoryTbody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:var(--text-muted); padding:14px;">Belum ada lembar LJK tersimpan untuk paket ini.</td></tr>';
      return;
    }

    elScanHistoryTbody.innerHTML = filtered.map((item) => `
      <tr>
        <td><strong>${escapeHTML(item.studentName)}</strong></td>
        <td>${item.correctCount} / ${item.totalPg}</td>
        <td><strong>${item.pgScore}</strong></td>
        <td>${item.essayScore}</td>
        <td><strong style="color:#14532d;">${item.finalScore}</strong></td>
        <td>${escapeHTML(new Date(item.scannedAt).toLocaleString('id-ID'))}</td>
        <td><button type="button" class="bs-btn-sm bs-btn-danger bs-del-scan" data-scan-id="${escapeAttr(item.id)}">Hapus</button></td>
      </tr>
    `).join('');

    elScanHistoryTbody.querySelectorAll('.bs-del-scan').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.scanId;
        writeSavedScans(readSavedScans().filter(s => s.id !== id));
        renderScanHistoryTable();
      });
    });
  }

  document.getElementById('bs-scan-save-result')?.addEventListener('click', () => {
    if (!scanLastEvaluation) {
      window.showToast?.('Belum ada hasil scan LJK untuk disimpan.', 'error');
      return;
    }
    const studentId = elScanStudent?.value || '';
    const studentName = elScanStudent?.selectedOptions?.[0]?.textContent || 'Siswa Tanpa Identitas';
    const hasEssay = questions.some(q => q.type === 'essay');
    const essayScore = Math.max(0, Math.min(100, Number(elScanEssayScore?.value) || 0));
    const pgScore = scanLastEvaluation.summary.pgPercent;
    const finalScore = hasEssay && essayScore > 0
      ? Math.round((pgScore * 0.7 + essayScore * 0.3) * 10) / 10
      : pgScore;

    const record = {
      id: `scan_${Date.now()}`,
      quizId: currentQuizId,
      quizTitle: elTitle?.value || 'Ulangan',
      mapel: elMapel?.value || '',
      kelas: elKelas?.value || '',
      studentId,
      studentName,
      correctCount: scanLastEvaluation.summary.correctCount,
      totalPg: scanLastEvaluation.summary.totalPg,
      pgScore,
      essayScore,
      finalScore,
      answers: scanLastEvaluation.results.map(r => ({ n: r.number, s: r.selected, e: r.expected, st: r.status })),
      scannedAt: new Date().toISOString(),
    };

    const all = readSavedScans();
    // Replace previous scan for same quiz + student if studentId is selected
    const next = studentId
      ? all.filter(item => !(item.quizId === currentQuizId && item.studentId === studentId))
      : all;
    next.unshift(record);
    writeSavedScans(next);
    renderScanHistoryTable();
    window.showToast?.(`Hasil scan ${studentName} (Nilai: ${finalScore}) tersimpan!`, 'success');
  });

  document.getElementById('bs-scan-clear-history')?.addEventListener('click', () => {
    if (!confirm('Hapus semua riwayat scan untuk paket ujian ini?')) return;
    writeSavedScans(readSavedScans().filter(item => item.quizId !== currentQuizId));
    renderScanHistoryTable();
  });

  // =========================================================================
  // PANEL 5: REKAP KELAS, ANALISIS BUTIR, EXPORT EXCEL & KIRIM KE LEGER/RAPOR
  // =========================================================================
  const elRekapCount = document.getElementById('bs-rekap-count');
  const elRekapAvg = document.getElementById('bs-rekap-avg');
  const elRekapMinMax = document.getElementById('bs-rekap-minmax');
  const elRekapPassRate = document.getElementById('bs-rekap-passrate');
  const elRekapKkm = document.getElementById('bs-rekap-kkm');
  const elRekapKkmLabel = document.getElementById('bs-rekap-kkm-label');
  const elRekapSemester = document.getElementById('bs-rekap-semester');
  const elRekapTahun = document.getElementById('bs-rekap-tahun');
  const elRekapJenis = document.getElementById('bs-rekap-jenis');
  const elRekapSyncStatus = document.getElementById('bs-rekap-sync-status');
  const elRekapStudentTbody = document.getElementById('bs-rekap-student-tbody');
  const elRekapItemTbody = document.getElementById('bs-rekap-item-tbody');

  function getActiveQuizScans() {
    return readSavedScans().filter(item => item.quizId === currentQuizId);
  }

  function renderRekapPanel() {
    const kkm = Math.max(0, Math.min(100, Number(elRekapKkm?.value) || 75));
    if (elRekapKkmLabel) elRekapKkmLabel.textContent = String(kkm);
    if (elRekapJenis && elJenis?.value) elRekapJenis.value = elJenis.value;

    const scans = getActiveQuizScans();
    const stats = computeExamAnalytics(scans, kkm);

    if (elRekapCount) elRekapCount.textContent = String(stats.count);
    if (elRekapAvg) elRekapAvg.textContent = String(stats.avg);
    if (elRekapMinMax) elRekapMinMax.textContent = stats.count ? `${stats.max} / ${stats.min}` : '- / -';
    if (elRekapPassRate) elRekapPassRate.textContent = `${stats.passRate}% (${stats.passedCount}/${stats.count})`;

    if (elRekapStudentTbody) {
      if (stats.ranked.length === 0) {
        elRekapStudentTbody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:var(--text-muted); padding:14px;">Belum ada data scan untuk direkap. Pindai LJK di Tab 4 terlebih dahulu.</td></tr>';
      } else {
        elRekapStudentTbody.innerHTML = stats.ranked.map((s, idx) => {
          const passed = Number(s.finalScore || 0) >= kkm;
          const badge = passed
            ? '<span style="background:#dcfce7; color:#166534; padding:2px 8px; border-radius:99px; font-size:11px; font-weight:700;">Tuntas</span>'
            : '<span style="background:#fee2e2; color:#991b1b; padding:2px 8px; border-radius:99px; font-size:11px; font-weight:700;">Remedial</span>';
          return `
            <tr>
              <td style="text-align:center; font-weight:800;">#${idx + 1}</td>
              <td><strong>${escapeHTML(s.studentName)}</strong></td>
              <td>${s.correctCount} / ${s.totalPg}</td>
              <td>${s.pgScore}</td>
              <td>${s.essayScore}</td>
              <td><strong style="color:#14532d; font-size:13.5px;">${s.finalScore}</strong></td>
              <td>${badge}</td>
            </tr>
          `;
        }).join('');
      }
    }

    if (elRekapItemTbody) {
      if (stats.items.length === 0) {
        elRekapItemTbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:var(--text-muted); padding:14px;">Belum ada data scan untuk analisis butir soal.</td></tr>';
      } else {
        elRekapItemTbody.innerHTML = stats.items.map((it) => {
          const barColor = it.pctCorrect >= 75 ? '#16a34a' : it.pctCorrect >= 35 ? '#d97706' : '#dc2626';
          const catBg = it.pctCorrect >= 75 ? '#dcfce7; color:#166534' : it.pctCorrect >= 35 ? '#fef3c7; color:#92400e' : '#fee2e2; color:#991b1b';
          const distStr = ['A', 'B', 'C', 'D', 'E']
            .filter(k => it.dist[k] > 0 || k !== 'E')
            .map(k => `${k}:${it.dist[k]}`)
            .join(' &nbsp; ') + (it.dist.blank > 0 ? ` &nbsp; Kosong:${it.dist.blank}` : '');
          return `
            <tr>
              <td style="text-align:center; font-weight:800;">${it.number}</td>
              <td style="text-align:center; font-weight:700; color:#14532d;">${escapeHTML(it.expected)}</td>
              <td>${it.correct} / ${it.total}</td>
              <td>
                <div style="display:flex; align-items:center; gap:8px;">
                  <div style="flex:1; height:8px; background:#e2e8f0; border-radius:99px; overflow:hidden;">
                    <div style="width:${it.pctCorrect}%; height:100%; background:${barColor};"></div>
                  </div>
                  <strong style="font-size:11.5px; min-width:40px; text-align:right;">${it.pctCorrect}%</strong>
                </div>
              </td>
              <td><span style="background:${catBg}; padding:2px 8px; border-radius:99px; font-size:11px; font-weight:700;">${escapeHTML(it.difficulty)}</span></td>
              <td style="font-size:11.5px; color:#475569;">${distStr}</td>
            </tr>
          `;
        }).join('');
      }
    }
  }

  elRekapKkm?.addEventListener('input', renderRekapPanel);

  // Export 2-sheet Excel workbook (.xlsx)
  document.getElementById('bs-btn-export-xlsx')?.addEventListener('click', () => {
    const scans = getActiveQuizScans();
    if (scans.length === 0) {
      window.showToast?.('Belum ada data scan untuk diexport.', 'error');
      return;
    }
    const kkm = Math.max(0, Math.min(100, Number(elRekapKkm?.value) || 75));
    const stats = computeExamAnalytics(scans, kkm);

    const sheetStudents = [
      ['Peringkat', 'Nama Siswa', 'Kelas', 'Benar PG', 'Total PG', 'Nilai PG', 'Skor Essay', 'Nilai Akhir', `Status (KKM ${kkm})`],
      ...stats.ranked.map((s, idx) => [
        idx + 1,
        s.studentName,
        s.kelas || elKelas?.value || '-',
        s.correctCount,
        s.totalPg,
        s.pgScore,
        s.essayScore,
        s.finalScore,
        Number(s.finalScore || 0) >= kkm ? 'Tuntas' : 'Remedial',
      ]),
    ];

    const sheetItems = [
      ['No Soal', 'Kunci', 'Benar', 'Total Siswa', '% Benar', 'Kategori', 'Pilih A', 'Pilih B', 'Pilih C', 'Pilih D', 'Pilih E', 'Kosong/Ganda'],
      ...stats.items.map(it => [
        it.number,
        it.expected,
        it.correct,
        it.total,
        it.pctCorrect,
        it.difficulty,
        it.dist.A,
        it.dist.B,
        it.dist.C,
        it.dist.D,
        it.dist.E,
        it.dist.blank,
      ]),
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sheetStudents), 'Rekap Nilai Siswa');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sheetItems), 'Analisis Butir Soal');
    const safeName = `${(elTitle?.value || 'Rekap_Ujian').replace(/[^a-zA-Z0-9_-]/g, '_')}.xlsx`;
    XLSX.writeFile(wb, safeName);
    window.showToast?.(`File Excel ${safeName} berhasil diunduh!`, 'success');
  });

  // 1-Click Push to Supabase `grades` table (connected directly to Leger Nilai & Rapor)
  document.getElementById('bs-btn-push-grades')?.addEventListener('click', async () => {
    const btn = document.getElementById('bs-btn-push-grades');
    const scans = getActiveQuizScans();
    const mapel = elMapel?.value || '';
    const semester = elRekapSemester?.value || 'Ganjil';
    const tahunAjaran = (elRekapTahun?.value || '2026/2027').trim().replace(/\s*-\s*/g, '/');
    const jenisPenilaian = elRekapJenis?.value || elJenis?.value || 'Ulangan Harian';

    if (!mapel) {
      window.showToast?.('Pilih Mata Pelajaran di konfigurasi paket terlebih dahulu.', 'error');
      return;
    }
    const validScans = scans.filter(s => s.studentId && s.studentId !== 'demo-student');
    if (validScans.length === 0) {
      window.showToast?.('Tidak ada hasil scan dengan identitas siswa database yang valid.', 'error');
      return;
    }

    if (btn) btn.disabled = true;
    if (elRekapSyncStatus) elRekapSyncStatus.textContent = `Mengirim ${validScans.length} nilai ${jenisPenilaian} (${mapel}) ke database...`;

    try {
      const studentIds = validScans.map(s => s.studentId);
      const records = validScans.map(s => ({
        student_id: s.studentId,
        mata_pelajaran: mapel,
        jenis_penilaian: jenisPenilaian,
        nilai: Math.max(0, Math.min(100, Math.round(Number(s.finalScore || 0)))),
        semester,
        tahun_ajaran: tahunAjaran,
      }));

      // Only replace matching jenis_penilaian so other grade components (Tugas/UTS/UAS) remain intact
      const { error: delErr } = await db
        .from('grades')
        .delete()
        .in('student_id', studentIds)
        .eq('mata_pelajaran', mapel)
        .eq('jenis_penilaian', jenisPenilaian)
        .eq('semester', semester)
        .eq('tahun_ajaran', tahunAjaran);
      if (delErr) throw delErr;

      const { error: insErr } = await db.from('grades').insert(records);
      if (insErr) throw insErr;

      if (elRekapSyncStatus) {
        elRekapSyncStatus.textContent = `Berhasil mengirim ${records.length} nilai ${jenisPenilaian} (${mapel}) ke Leger Nilai & Rapor!`;
        elRekapSyncStatus.style.color = '#166534';
      }
      window.showToast?.(`${records.length} nilai berhasil masuk ke Leger Nilai & Rapor!`, 'success');
    } catch (err) {
      if (elRekapSyncStatus) {
        elRekapSyncStatus.textContent = `Gagal mengirim nilai: ${err.message}`;
        elRekapSyncStatus.style.color = '#b91c1c';
      }
      window.showToast?.(`Gagal kirim nilai: ${err.message}`, 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  // =========================================================================
  // 24/7 VM BRIDGE CLIENT (ANTIGRAVITY CLI) & FLOATING ASISTEN AI CHAT
  // =========================================================================
  const VM_BRIDGE_URL_KEY = 'smpannida_vm_bridge_url_v1';
  const elVmPill = document.getElementById('bs-vm-status-pill');
  const elVmStatusText = document.getElementById('bs-vm-status-text');
  const elChatFab = document.getElementById('bs-chat-fab');
  const elChatDrawer = document.getElementById('bs-chat-drawer');
  const elChatClose = document.getElementById('bs-chat-close');
  const elChatToggleCfg = document.getElementById('bs-chat-toggle-cfg');
  const elChatVmCfg = document.getElementById('bs-chat-vm-cfg');
  const elVmUrlInput = document.getElementById('bs-vm-url-input');
  const elVmSaveTest = document.getElementById('bs-vm-save-test');
  const elVmTestMsg = document.getElementById('bs-vm-test-msg');
  const elChatMessages = document.getElementById('bs-chat-messages');
  const elChatForm = document.getElementById('bs-chat-form');
  const elChatInput = document.getElementById('bs-chat-input');
  const elChatSend = document.getElementById('bs-chat-send');
  const elChatVmLabel = document.getElementById('bs-chat-vm-label');

  function getVmBridgeUrl() {
    const saved = (localStorage.getItem(VM_BRIDGE_URL_KEY) || '').trim();
    const envUrl = (import.meta.env?.VITE_VM_BRIDGE_URL || '').trim();
    return (saved || envUrl).replace(/\/+$/, '');
  }

  async function getSupabaseAuthHeaders() {
    const headers = { 'Content-Type': 'application/json' };
    try {
      const { data } = await db.auth.getSession();
      const token = data?.session?.access_token;
      if (token) headers.Authorization = `Bearer ${token}`;
    } catch (_) {}
    return headers;
  }

  async function checkVmBridgeHealth(silent = true) {
    const url = getVmBridgeUrl();
    if (elVmUrlInput && !elVmUrlInput.value && url) elVmUrlInput.value = url;
    if (!url) {
      elVmPill?.classList.add('online');
      if (elVmStatusText) elVmStatusText.textContent = 'Asisten AI: Siap (Antrean Supabase)';
      if (elChatVmLabel) elChatVmLabel.textContent = 'Jalur Antrean Supabase (Tanpa Tunnel)';
      return true;
    }
    try {
      const res = await fetch(`${url}/health`, { method: 'GET' });
      const data = await res.json();
      if (res.ok && data?.ok) {
        elVmPill?.classList.add('online');
        if (elVmStatusText) elVmStatusText.textContent = `Asisten AI VM: Aktif (${data.cli || 'CLI'})`;
        if (elChatVmLabel) elChatVmLabel.textContent = `Terhubung ke VM 24/7 (${data.cli || 'CLI'})`;
        if (!silent && elVmTestMsg) {
          elVmTestMsg.textContent = 'Tersambung! Siap dipakai.';
          elVmTestMsg.style.color = '#166534';
        }
        return true;
      }
      throw new Error('Respon /health tidak valid');
    } catch (err) {
      elVmPill?.classList.remove('online');
      if (elVmStatusText) elVmStatusText.textContent = 'Asisten AI VM: Offline / Cek URL';
      if (elChatVmLabel) elChatVmLabel.textContent = 'VM sedang offline';
      if (!silent && elVmTestMsg) {
        elVmTestMsg.textContent = `Gagal terhubung: ${err.message}`;
        elVmTestMsg.style.color = '#b91c1c';
      }
      return false;
    }
  }

  async function callSupabaseAiQueue(endpoint, promptText) {
    const { data: userRes } = await db.auth.getUser();
    const user = userRes?.user;
    if (!user) {
      throw new Error('Silakan login sebagai guru terlebih dahulu.');
    }

    const { data: job, error: insErr } = await db
      .from('ai_jobs')
      .insert([{ user_id: user.id, endpoint, prompt: promptText, status: 'pending' }])
      .select('id')
      .single();
    if (insErr) throw new Error(`Gagal kirim ke antrean AI: ${insErr.message}`);

    const startedAt = Date.now();
    const timeoutMs = 150000;
    while (Date.now() - startedAt < timeoutMs) {
      await new Promise((r) => setTimeout(r, 1200));
      const { data: row, error: selErr } = await db
        .from('ai_jobs')
        .select('status, reply, error_message')
        .eq('id', job.id)
        .single();
      if (selErr) throw new Error(`Gagal cek status AI: ${selErr.message}`);
      if (row.status === 'done') return String(row.reply || '');
      if (row.status === 'error') throw new Error(row.error_message || 'Worker AI mengalami error.');
    }
    throw new Error('Worker AI belum merespon dalam 2,5 menit. Coba kirim ulang atau cek status Simular box.');
  }

  async function callVmBridge(endpoint, promptText) {
    const url = getVmBridgeUrl();
    if (!url) {
      return callSupabaseAiQueue(endpoint, promptText);
    }
    const headers = await getSupabaseAuthHeaders();
    const res = await fetch(`${url}${endpoint}`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ prompt: promptText }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new Error(data.error || `VM Bridge error HTTP ${res.status}`);
    }
    return String(data.reply || '');
  }

  function appendChatBubble(role, text, parsedQuestions = []) {
    if (!elChatMessages) return;
    const bubble = document.createElement('div');
    bubble.className = `bs-msg ${role}`;
    bubble.textContent = text;

    if (role === 'ai' && parsedQuestions.length > 0) {
      const actionWrap = document.createElement('div');
      actionWrap.style.marginTop = '8px';
      const importBtn = document.createElement('button');
      importBtn.type = 'button';
      importBtn.className = 'bs-btn-sm bs-btn-primary';
      importBtn.style.fontSize = '11.5px';
      importBtn.textContent = `Masukkan ${parsedQuestions.length} Soal ke Daftar Soal`;
      importBtn.addEventListener('click', () => {
        questions = questions.concat(parsedQuestions);
        renderQuestionsList();
        switchWizardStep('editor');
        window.showToast?.(`${parsedQuestions.length} soal dari Asisten AI masuk ke Daftar Soal!`, 'success');
      });
      actionWrap.appendChild(importBtn);
      bubble.appendChild(actionWrap);
    }

    elChatMessages.appendChild(bubble);
    elChatMessages.scrollTop = elChatMessages.scrollHeight;
  }

  function openChatDrawer(openCfg = false) {
    elChatDrawer?.classList.add('open');
    if (openCfg) elChatVmCfg?.classList.add('open');
    elChatInput?.focus();
  }

  elChatFab?.addEventListener('click', () => elChatDrawer?.classList.toggle('open'));
  elChatClose?.addEventListener('click', () => elChatDrawer?.classList.remove('open'));
  elChatToggleCfg?.addEventListener('click', () => elChatVmCfg?.classList.toggle('open'));
  elVmPill?.addEventListener('click', () => openChatDrawer(true));
  document.getElementById('bs-open-chat-inline')?.addEventListener('click', () => openChatDrawer(false));

  elVmSaveTest?.addEventListener('click', async () => {
    const raw = (elVmUrlInput?.value || '').trim().replace(/\/+$/, '');
    if (!raw) {
      localStorage.removeItem(VM_BRIDGE_URL_KEY);
      await checkVmBridgeHealth(false);
      return;
    }
    if (!/^https?:\/\//i.test(raw)) {
      if (elVmTestMsg) {
        elVmTestMsg.textContent = 'URL harus diawali https://';
        elVmTestMsg.style.color = '#b91c1c';
      }
      return;
    }
    localStorage.setItem(VM_BRIDGE_URL_KEY, raw);
    if (elVmTestMsg) {
      elVmTestMsg.textContent = 'Mengecek koneksi VM...';
      elVmTestMsg.style.color = '#475569';
    }
    const ok = await checkVmBridgeHealth(false);
    if (ok) window.showToast?.('VM Bridge 24/7 berhasil tersambung!', 'success');
  });

  elChatForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = (elChatInput?.value || '').trim();
    if (!msg) return;
    appendChatBubble('user', msg);
    if (elChatInput) elChatInput.value = '';
    if (elChatSend) elChatSend.disabled = true;

    const typing = document.createElement('div');
    typing.className = 'bs-msg ai';
    typing.textContent = 'Asisten AI di VM sedang mengetik...';
    elChatMessages?.appendChild(typing);
    if (elChatMessages) elChatMessages.scrollTop = elChatMessages.scrollHeight;

    try {
      const reply = await callVmBridge('/api/chat', msg);
      typing.remove();
      const detectedQs = parseAIQuestionsOutput(reply, Number(elOptCount?.value) || 4);
      appendChatBubble('ai', reply, detectedQs);
    } catch (err) {
      typing.remove();
      appendChatBubble('ai', `Maaf, belum bisa terhubung ke VM: ${err.message}`);
    } finally {
      if (elChatSend) elChatSend.disabled = false;
    }
  });

  // Big green 1-Click "Buatkan Soal Otomatis dengan AI" button (Step 1 -> VM Bridge or Supabase Queue)
  document.getElementById('bs-btn-vm-generate')?.addEventListener('click', async () => {
    const btn = document.getElementById('bs-btn-vm-generate');
    const statusEl = document.getElementById('bs-ai-status');

    const prompt = buildAIPrompt({
      mapel: elMapel?.value || 'Umum',
      kelas: elKelas?.value || 'SMP',
      topic: document.getElementById('bs-ai-topic')?.value || elTitle?.value || 'Materi Semester 1',
      pgCount: Number(document.getElementById('bs-ai-pg-count')?.value) || 10,
      essayCount: Number(document.getElementById('bs-ai-essay-count')?.value) || 5,
      optCount: Number(elOptCount?.value) || 4,
      level: document.getElementById('bs-ai-level')?.value || 'Sedang',
      lang: document.getElementById('bs-ai-lang')?.value || 'Bahasa Indonesia',
    });

    if (btn) btn.disabled = true;
    if (statusEl) statusEl.textContent = 'Meminta VM membuatkan soal otomatis...';

    try {
      const reply = await callVmBridge('/api/generate-soal', prompt);
      const parsed = parseAIQuestionsOutput(reply, Number(elOptCount?.value) || 4);
      if (parsed.length === 0) {
        throw new Error('VM membalas tapi format soal tidak terbaca. Coba buka Chat AI untuk melihat balasannya.');
      }
      questions = questions.concat(parsed);
      renderQuestionsList();
      if (statusEl) statusEl.textContent = `Berhasil! ${parsed.length} soal ditambahkan otomatis.`;
      window.showToast?.(`${parsed.length} soal berhasil dibuatkan oleh AI VM!`, 'success');
    } catch (err) {
      if (statusEl) statusEl.textContent = `Gagal: ${err.message}`;
      window.showToast?.(`Gagal generate via VM: ${err.message}`, 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  // =========================================================================
  // 3-STEP WIZARD & SUB-VIEW SWITCHERS
  // =========================================================================
  function switchCetakView(view) {
    sec.querySelectorAll('[data-cetak-view]').forEach(b => b.classList.toggle('active', b.dataset.cetakView === view));
    document.getElementById('bs-cetak-view-naskah')?.classList.toggle('active', view === 'naskah');
    document.getElementById('bs-cetak-view-ljk')?.classList.toggle('active', view === 'ljk');
    if (view === 'naskah') renderNaskahPreview();
  }

  function switchNilaiView(view) {
    sec.querySelectorAll('[data-nilai-view]').forEach(b => b.classList.toggle('active', b.dataset.nilaiView === view));
    document.getElementById('bs-nilai-view-scan')?.classList.toggle('active', view === 'scan');
    document.getElementById('bs-nilai-view-rekap')?.classList.toggle('active', view === 'rekap');
    if (view !== 'scan') stopScanCamera();
    if (view === 'scan') {
      loadScanStudentsDropdown();
      renderScanHistoryTable();
    }
    if (view === 'rekap') renderRekapPanel();
  }

  function switchWizardStep(target) {
    sec.querySelectorAll('.bs-step-card').forEach(b => b.classList.toggle('active', b.getAttribute('data-bs-tab') === target));
    sec.querySelectorAll('.bs-panel').forEach(p => p.classList.toggle('active', p.id === `bs-panel-${target}`));
    if (target !== 'nilai') stopScanCamera();
    if (target === 'cetak') renderNaskahPreview();
    if (target === 'nilai') {
      loadScanStudentsDropdown();
      renderScanHistoryTable();
      renderRekapPanel();
    }
  }

  sec.querySelectorAll('.bs-step-card').forEach((btn) => {
    btn.addEventListener('click', () => switchWizardStep(btn.getAttribute('data-bs-tab')));
  });
  sec.querySelectorAll('.bs-go-step').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchWizardStep(btn.getAttribute('data-go-tab'));
      sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });
  sec.querySelectorAll('[data-cetak-view]').forEach((btn) => {
    btn.addEventListener('click', () => switchCetakView(btn.dataset.cetakView));
  });
  sec.querySelectorAll('[data-nilai-view]').forEach((btn) => {
    btn.addEventListener('click', () => switchNilaiView(btn.dataset.nilaiView));
  });
  document.getElementById('bs-show-preview-naskah')?.addEventListener('click', () => switchCetakView('naskah'));
  document.getElementById('bs-btn-render-ljk')?.addEventListener('click', () => switchCetakView('ljk'));

  sec.querySelectorAll('[data-chat-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = btn.getAttribute('data-chat-preset');
      const mapel = elMapel?.value || 'Umum';
      const kelas = elKelas?.value || 'SMP';
      const topic = document.getElementById('bs-ai-topic')?.value || 'Materi Semester 1';
      let msg = '';
      if (preset === 'pg10') msg = `Buatkan 10 soal pilihan ganda (A-D) mapel ${mapel} kelas ${kelas} tentang ${topic} lengkap dengan kunci jawaban dalam format JSON array soal.`;
      else if (preset === 'hots5') msg = `Buatkan 5 soal HOTS pilihan ganda (A-D) mapel ${mapel} kelas ${kelas} tentang ${topic} lengkap dengan kunci jawaban dalam format JSON array soal.`;
      else if (preset === 'essay3') msg = `Buatkan 3 soal essay/uraian mapel ${mapel} kelas ${kelas} tentang ${topic} lengkap dengan rubrik jawaban singkat dalam format JSON array soal.`;
      if (elChatInput && msg) {
        elChatInput.value = msg;
        elChatInput.focus();
      }
    });
  });

  loadDropdowns();
  refreshSavedSelect();
  syncCloudPackagesToLocal();
  renderQuestionsList();
  checkVmBridgeHealth(true);
}

document.addEventListener('DOMContentLoaded', initBankSoalSection);
window.addEventListener('sectionLoaded', (e) => {
  if (e.detail && e.detail.id === 'bank-soal') {
    isBankSoalInitialized = false;
    initBankSoalSection();
  }
});
if (document.getElementById('bank-soal')) {
  initBankSoalSection();
}

window.loadBankSoal = initBankSoalSection;
