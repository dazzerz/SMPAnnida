import supabaseClient from '../core/supabase.js';
import { showToast, escapeHTML, escapeAttr } from '../core/utils.js';
import { requireAuth, handleLogout } from '../core/auth.js';

const db = supabaseClient;
const MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
const LOCAL_PREFIX = 'smpannida_syahriah_sheet_';
const GAS_URL_KEY = 'smpannida_syahriah_gas_url';
const DEFAULT_GAS_DRIVE_URL = 'https://script.google.com/macros/s/AKfycbxwWvlQqLp1AaOQ1UzqNuJ1uAOsZaEo9PiqmDSDGl_7Lu6ZDcU2UDbvrFboO5OtydA/exec';

function getGasDriveUrl() {
  return (localStorage.getItem(GAS_URL_KEY) || DEFAULT_GAS_DRIVE_URL).trim();
}

// Preset 11 guru sesuai daftar resmi sekolah (JP mulai 0 untuk bulan baru)
function createDefaultTeachers() {
  return [
    {
      id: 't1',
      name: 'Ulwiyah.S.SI',
      rows: [
        { label: 'Masuk Kelas', rate: 25000, qty: 0, unit: 'JP' },
        { label: 'Transport', rate: 7000, qty: 0, unit: 'hari' },
        { label: 'Insentif Pagi', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Insentif Tadarrus/Iqro', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Upacara / muhadoroh', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Piket Guru yang tidak hadir', rate: 25000, qty: 0, unit: 'JP', isPiket: true },
        { label: 'Ngajar pondok', rate: 20000, qty: 0, unit: 'JP' },
      ],
    },
    {
      id: 't2',
      name: 'ABDUL HAKIM',
      rows: [
        { label: 'Masuk Kelas', rate: 25000, qty: 0, unit: 'JP' },
        { label: 'Transport', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Insentif Pagi', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Insentif Tadarrus / Iqro', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Upacara / muhadoroh', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Piket Guru yang tidak hadir', rate: 18000, qty: 0, unit: 'JP', isPiket: true },
        { label: 'Ngajar pondok', rate: 20000, qty: 0, unit: 'JP' },
      ],
    },
    {
      id: 't3',
      name: 'Muhammad Azdy Sobri.S.Pd',
      rows: [
        { label: 'Masuk Kelas', rate: 25000, qty: 0, unit: 'JP' },
        { label: 'Transport', rate: 50000, qty: 0, unit: 'hari' },
        { label: 'Insentif Pagi', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Insentif Tadarrus / Iqro', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Upacara / muhadoroh', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Piket Guru yang tidak hadir', rate: 25000, qty: 0, unit: 'JP', isPiket: true },
        { label: 'Ngajar pondok', rate: 20000, qty: 0, unit: 'JP' },
      ],
    },
    {
      id: 't4',
      name: 'Hanif Hamady.M.Pd',
      rows: [
        { label: 'Masuk Kelas', rate: 25000, qty: 0, unit: 'JP' },
        { label: 'Transport', rate: 50000, qty: 0, unit: 'hari' },
        { label: 'Insentif Pagi', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Insentif Tadarrus / Iqro', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Upacara / muhadoroh', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Piket Guru yang tidak hadir', rate: 25000, qty: 0, unit: 'JP', isPiket: true },
        { label: 'Ngajar pondok', rate: 20000, qty: 0, unit: 'JP' },
      ],
    },
    {
      id: 't5',
      name: 'Watroh Mursyidi.M.Pd',
      rows: [
        { label: 'Masuk Kelas', rate: 25000, qty: 0, unit: 'JP' },
        { label: 'Transport', rate: 50000, qty: 0, unit: 'hari' },
        { label: 'Insentif Pagi', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Insentif Tadarrus / Iqro', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Upacara / muhadoroh', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Piket Guru yang tidak hadir', rate: 25000, qty: 0, unit: 'JP', isPiket: true },
        { label: 'Ngajar pondok', rate: 20000, qty: 0, unit: 'JP' },
      ],
    },
    {
      id: 't6',
      name: 'Faznah Mursyidi.M.Pd',
      rows: [
        { label: 'Masuk Kelas', rate: 25000, qty: 0, unit: 'JP' },
        { label: 'Transport', rate: 50000, qty: 0, unit: 'hari' },
        { label: 'Insentif Pagi', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Insentif Tadarrus / Iqro', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Insentif Upacara', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Piket Guru yang tidak hadir', rate: 25000, qty: 0, unit: 'JP', isPiket: true },
        { label: 'Ngajar pondok', rate: 20000, qty: 0, unit: 'JP' },
      ],
    },
    {
      id: 't7',
      name: 'Awfa Dikhrish.S.Si',
      rows: [
        { label: 'Masuk Kelas', rate: 25000, qty: 0, unit: 'JP' },
        { label: 'Transport', rate: 50000, qty: 0, unit: 'hari' },
        { label: 'Insentif Pagi', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Insentif Tadarrus / Iqro', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Upacara / muhadoroh', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Piket Guru yang tidak hadir', rate: 25000, qty: 0, unit: 'JP', isPiket: true },
        { label: 'Ngajar pondok', rate: 20000, qty: 0, unit: 'JP' },
      ],
    },
    {
      id: 't8',
      name: 'Halum Albizanti.SH',
      rows: [
        { label: 'Masuk Kelas', rate: 25000, qty: 0, unit: 'JP' },
        { label: 'Transport', rate: 50000, qty: 0, unit: 'hari' },
        { label: 'Insentif Pagi', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Insentif Tadarrus / iqro', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Upacara / muhadoroh', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Piket Guru yang tidak hadir', rate: 25000, qty: 0, unit: 'JP', isPiket: true },
        { label: 'Ngajar pondok', rate: 20000, qty: 0, unit: 'JP' },
      ],
    },
    {
      id: 't9',
      name: 'Daffa Al-akhdan.S.Mat',
      rows: [
        { label: 'Masuk Kelas', rate: 25000, qty: 0, unit: 'JP' },
        { label: 'Transport', rate: 50000, qty: 0, unit: 'hari' },
        { label: 'Insentif Pagi', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Insentif Tadarrus / iqro', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Upacara / muhadoroh', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Piket Guru yang tidak hadir', rate: 25000, qty: 0, unit: 'JP', isPiket: true },
        { label: 'Ngajar pondok', rate: 50000, qty: 0, unit: 'JP' },
      ],
    },
    {
      id: 't10',
      name: 'Muhammad Alwan.S.Pd.I',
      rows: [
        { label: 'Masuk Kelas', rate: 25000, qty: 0, unit: 'JP' },
        { label: 'Transport', rate: 3000, qty: 0, unit: 'hari' },
        { label: 'Insentif Pagi', rate: 2500, qty: 0, unit: 'hari' },
        { label: 'Insentif Tadarrus / Iqro', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Upacara / muhadoroh', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Piket Guru yang tidak hadir', rate: 25000, qty: 0, unit: 'JP', isPiket: true },
        { label: 'Ngajar Pondok', rate: 20000, qty: 0, unit: 'JP' },
        { label: 'Tunjangan Kepsek', rate: 150000, qty: 1, unit: 'bln' },
      ],
    },
    {
      id: 't11',
      name: 'Niswatun Zuhdiah.S.Pd.I',
      rows: [
        { label: 'Masuk Kelas', rate: 25000, qty: 0, unit: 'JP' },
        { label: 'Transport', rate: 3000, qty: 0, unit: 'hari' },
        { label: 'Insentif Pagi', rate: 2500, qty: 0, unit: 'hari' },
        { label: 'Insentif Tadarrus / iqro', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Upacara / muhadoroh', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Piket Guru yang tidak hadir', rate: 25000, qty: 0, unit: 'JP', isPiket: true },
        { label: 'Ngajar pondok', rate: 20000, qty: 0, unit: 'JP' },
        { label: 'Tunjangan Wali Kelas', rate: 50000, qty: 1, unit: 'bln' },
      ],
    },
  ];
}

function formatRp(num) {
  return 'Rp ' + Math.round(Number(num) || 0).toLocaleString('id-ID');
}

function terbilang(n) {
  n = Math.floor(Math.abs(Number(n) || 0));
  if (n === 0) return 'Nol';
  const satuan = ['', 'Satu', 'Dua', 'Tiga', 'Empat', 'Lima', 'Enam', 'Tujuh', 'Delapan', 'Sembilan', 'Sepuluh', 'Sebelas'];
  const rec = (x) => {
    if (x < 12) return satuan[x];
    if (x < 20) return rec(x - 10) + ' Belas';
    if (x < 100) return rec(Math.floor(x / 10)) + ' Puluh' + (x % 10 ? ' ' + rec(x % 10) : '');
    if (x < 200) return 'Seratus' + (x - 100 ? ' ' + rec(x - 100) : '');
    if (x < 1000) return rec(Math.floor(x / 100)) + ' Ratus' + (x % 100 ? ' ' + rec(x % 100) : '');
    if (x < 2000) return 'Seribu' + (x - 1000 ? ' ' + rec(x - 1000) : '');
    if (x < 1000000) return rec(Math.floor(x / 1000)) + ' Ribu' + (x % 1000 ? ' ' + rec(x % 1000) : '');
    if (x < 1000000000) return rec(Math.floor(x / 1000000)) + ' Juta' + (x % 1000000 ? ' ' + rec(x % 1000000) : '');
    return String(x);
  };
  return rec(n);
}

function calcTeacherTotal(t) {
  return (t.rows || []).reduce((sum, r) => sum + (Number(r.rate) || 0) * (Number(r.qty) || 0), 0);
}

function openModal(el) {
  if (!el) return;
  el.style.display = 'flex';
  el.classList.add('active');
}

function closeModal(el) {
  if (!el) return;
  el.classList.remove('active');
}

let initialized = false;
let currentUser = null;
let isAdmin = false;
let teachers = [];
let substituteLogs = [];
let activeSlipTeacherId = null;

export async function initSyahriah() {
  const user = await requireAuth();
  if (!user) return;
  currentUser = user;

  const { data: roleData } = await db.from('user_roles').select('role').eq('user_id', user.id).maybeSingle();
  isAdmin = Boolean(roleData && roleData.role === 'admin');

  const filterMonth = document.getElementById('syahriah-filter-month');
  const filterYear = document.getElementById('filter-year');
  const grid = document.getElementById('syahriah-grid');
  if (!filterMonth || !filterYear || !grid) return;

  if (!initialized) {
    const now = new Date();
    filterMonth.value = String(now.getMonth() + 1);
    filterYear.value = String(now.getFullYear());

    const logoutBtn = document.getElementById('logout-btn');
    if (logoutBtn) logoutBtn.addEventListener('click', handleLogout);

    bindControls();
    initialized = true;
  }

  // Hide write controls for non-admin
  const adminBtnIds = [
    'btn-syahriah-sub', 'btn-syahriah-add-teacher', 'btn-syahriah-save',
    'btn-syahriah-copy-prev', 'btn-syahriah-upload-all', 'btn-syahriah-drive-settings',
  ];
  adminBtnIds.forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.style.display = isAdmin ? '' : 'none';
  });

  await loadMonthData();
}

function getPeriod() {
  const month = parseInt(document.getElementById('syahriah-filter-month')?.value, 10) || (new Date().getMonth() + 1);
  const year = parseInt(document.getElementById('filter-year')?.value, 10) || new Date().getFullYear();
  return { month, year, monthName: MONTHS[month - 1] || String(month) };
}

function localKey(month, year) {
  return `${LOCAL_PREFIX}${year}_${String(month).padStart(2, '0')}`;
}

async function fetchSheet(month, year) {
  try {
    const { data, error } = await db
      .from('syahriah_sheets')
      .select('*')
      .eq('period_month', month)
      .eq('period_year', year)
      .maybeSingle();
    if (!error && data) {
      return {
        source: 'supabase',
        teachers: Array.isArray(data.teachers_json) ? data.teachers_json : [],
        substituteLogs: Array.isArray(data.substitute_logs_json) ? data.substitute_logs_json : [],
      };
    }
  } catch (err) {
    console.warn('[Syahriah] Supabase read fallback to local:', err);
  }

  try {
    const raw = localStorage.getItem(localKey(month, year));
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        source: 'local',
        teachers: Array.isArray(parsed.teachers) ? parsed.teachers : [],
        substituteLogs: Array.isArray(parsed.substituteLogs) ? parsed.substituteLogs : [],
      };
    }
  } catch {}
  return null;
}

async function loadMonthData() {
  const { month, year } = getPeriod();
  const grid = document.getElementById('syahriah-grid');
  if (grid) {
    grid.innerHTML = '<div class="empty-state" style="padding:2.5rem; grid-column:1 / -1; text-align:center;"><div class="empty-state-title">Memuat data syahriah...</div></div>';
  }

  const saved = await fetchSheet(month, year);
  if (saved && saved.teachers.length > 0) {
    teachers = saved.teachers;
    substituteLogs = saved.substituteLogs || [];
  } else {
    teachers = createDefaultTeachers();
    substituteLogs = [];
  }

  renderAll();
}

async function saveMonthData() {
  if (!isAdmin) {
    showToast('Hanya admin/bendahara yang dapat menyimpan data syahriah.', 'error');
    return;
  }
  const { month, year, monthName } = getPeriod();
  const grandTotal = teachers.reduce((sum, t) => sum + calcTeacherTotal(t), 0);

  // Always save local mirror immediately so data is never lost
  try {
    localStorage.setItem(localKey(month, year), JSON.stringify({ teachers, substituteLogs, total_amount: grandTotal }));
  } catch {}

  const btn = document.getElementById('btn-syahriah-save');
  if (btn) btn.disabled = true;

  try {
    const { error } = await db
      .from('syahriah_sheets')
      .upsert(
        {
          period_month: month,
          period_year: year,
          teachers_json: teachers,
          substitute_logs_json: substituteLogs,
          total_amount: grandTotal,
          updated_by: currentUser?.id || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'period_month,period_year' }
      );

    if (error) {
      console.warn('[Syahriah] Supabase upsert error:', error);
      showToast(`Tersimpan lokal (${monthName} ${year}). Jalankan SQL syahriah_sheets.sql di Supabase untuk sync cloud.`, 'warning');
    } else {
      showToast(`Data Syahriah ${monthName} ${year} berhasil disimpan ke Supabase.`, 'success');
    }
  } catch (err) {
    console.error('[Syahriah] Save error:', err);
    showToast(`Tersimpan lokal (${monthName} ${year}). Cek koneksi Supabase.`, 'warning');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function copyPreviousMonthRates() {
  const { month, year } = getPeriod();
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const prev = await fetchSheet(prevMonth, prevYear);
  if (!prev || !prev.teachers.length) {
    showToast(`Belum ada data tersimpan pada ${MONTHS[prevMonth - 1]} ${prevYear}.`, 'warning');
    return;
  }
  teachers = prev.teachers.map((t) => ({
    ...t,
    rows: (t.rows || []).map((r) => ({
      ...r,
      qty: r.unit === 'bln' ? (Number(r.qty) || 1) : 0,
    })),
  }));
  substituteLogs = [];
  renderAll();
  showToast(`Tarif & daftar guru disalin dari ${MONTHS[prevMonth - 1]} ${prevYear} (JP di-reset ke 0).`, 'success');
}

function updateSummary() {
  const { monthName, year } = getPeriod();
  const grandTotal = teachers.reduce((sum, t) => sum + calcTeacherTotal(t), 0);
  const piketJp = teachers.reduce((sum, t) => {
    const p = (t.rows || []).find((r) => r.isPiket || /piket/i.test(r.label));
    return sum + (p ? Number(p.qty) || 0 : 0);
  }, 0);

  const elTotal = document.getElementById('summary-total');
  const elGuru = document.getElementById('summary-guru');
  const elPiket = document.getElementById('summary-piket-jp');
  const elPeriod = document.getElementById('syahriah-period-label');
  const elGrand = document.getElementById('syahriah-grand-total');
  const elTerbilang = document.getElementById('syahriah-grand-terbilang');

  if (elTotal) elTotal.textContent = formatRp(grandTotal);
  if (elGuru) elGuru.textContent = `${teachers.length} Guru`;
  if (elPiket) elPiket.textContent = `${piketJp} JP`;
  if (elPeriod) elPeriod.textContent = `Periode ${monthName} ${year}`;
  if (elGrand) elGrand.textContent = formatRp(grandTotal);
  if (elTerbilang) elTerbilang.textContent = `${terbilang(grandTotal)} Rupiah`;
}

function renderSubLogs() {
  const list = document.getElementById('syahriah-sub-list');
  const count = document.getElementById('syahriah-sub-count');
  if (!list) return;
  if (count) count.textContent = `${substituteLogs.length} catatan`;

  if (!substituteLogs.length) {
    list.innerHTML = '<span style="font-size:0.76rem; color:#52665d;">Belum ada catatan guru pengganti bulan ini.</span>';
    return;
  }

  list.innerHTML = substituteLogs
    .map((log, i) => `
      <div class="syahriah-sub-chip">
        <span><strong>${escapeHTML(log.replacementName)}</strong> menggantikan ${escapeHTML(log.absentName)} (+${Number(log.jp) || 0} JP${log.note ? ' • ' + escapeHTML(log.note) : ''})</span>
        ${isAdmin ? `<button type="button" class="syahriah-sub-chip-del" data-del-log="${i}" title="Hapus & kurangi JP">✕</button>` : ''}
      </div>
    `)
    .join('');

  list.querySelectorAll('[data-del-log]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.dataset.delLog, 10);
      const log = substituteLogs[idx];
      if (!log) return;
      const repT = teachers.find((t) => t.id === log.replacementId);
      if (repT) {
        const piketRow = (repT.rows || []).find((r) => r.isPiket || /piket/i.test(r.label));
        if (piketRow) piketRow.qty = Math.max(0, (Number(piketRow.qty) || 0) - (Number(log.jp) || 0));
      }
      substituteLogs.splice(idx, 1);
      renderAll();
      showToast('Catatan pengganti dihapus dan JP piket disesuaikan.', 'info');
    });
  });
}

function renderCards() {
  const grid = document.getElementById('syahriah-grid');
  if (!grid) return;

  if (!teachers.length) {
    grid.innerHTML = '<div class="empty-state" style="padding:2.5rem; grid-column:1 / -1; text-align:center;"><div class="empty-state-title">Belum ada guru. Klik "+ Tambah Guru" untuk memulai.</div></div>';
    return;
  }

  grid.innerHTML = teachers
    .map((t, tIdx) => {
      const total = calcTeacherTotal(t);
      const rowsHtml = (t.rows || [])
        .map((r, rIdx) => {
          const sub = (Number(r.rate) || 0) * (Number(r.qty) || 0);
          const unit = r.unit || 'JP';
          return `
            <tr>
              <td style="text-align:center; color:#52665d; width:28px;">${rIdx + 1}</td>
              <td>
                <input type="text" class="syahriah-cell-input" data-tid="${escapeAttr(t.id)}" data-ridx="${rIdx}" data-field="label" value="${escapeAttr(r.label)}" ${isAdmin ? '' : 'readonly'} placeholder="Komponen...">
              </td>
              <td style="width:104px;">
                <input type="number" class="syahriah-cell-input syahriah-num" data-tid="${escapeAttr(t.id)}" data-ridx="${rIdx}" data-field="rate" value="${Number(r.rate) || 0}" min="0" step="500" ${isAdmin ? '' : 'readonly'}>
              </td>
              <td style="width:124px;">
                <div class="syahriah-qty-wrap">
                  <input type="number" class="syahriah-cell-input syahriah-num" data-tid="${escapeAttr(t.id)}" data-ridx="${rIdx}" data-field="qty" value="${Number(r.qty) || 0}" min="0" ${isAdmin ? '' : 'readonly'}>
                  <select class="syahriah-unit-select" data-tid="${escapeAttr(t.id)}" data-ridx="${rIdx}" data-field="unit" ${isAdmin ? '' : 'disabled'} aria-label="Satuan">
                    <option value="JP" ${unit === 'JP' ? 'selected' : ''}>JP</option>
                    <option value="hari" ${unit === 'hari' ? 'selected' : ''}>hari</option>
                    <option value="bln" ${unit === 'bln' ? 'selected' : ''}>bln</option>
                  </select>
                </div>
              </td>
              <td class="syahriah-num" style="width:104px; font-weight:700;" data-sub="${escapeAttr(t.id)}-${rIdx}">${formatRp(sub)}</td>
              <td style="width:24px; text-align:center;">
                ${isAdmin ? `<button type="button" class="syahriah-row-del" data-del-row="${escapeAttr(t.id)}:${rIdx}" title="Hapus baris">✕</button>` : ''}
              </td>
            </tr>
          `;
        })
        .join('');

      return `
        <div class="syahriah-teacher-card" data-card="${escapeAttr(t.id)}">
          <div class="syahriah-card-head">
            <div style="display:flex; align-items:center; gap:0.55rem; flex:1; min-width:0;">
              <div class="syahriah-card-num">${tIdx + 1}</div>
              <input type="text" class="syahriah-name-input" data-tname="${escapeAttr(t.id)}" value="${escapeAttr(t.name)}" ${isAdmin ? '' : 'readonly'} placeholder="Nama Guru...">
            </div>
            <div class="syahriah-card-total" data-ttotal="${escapeAttr(t.id)}">${formatRp(total)}</div>
          </div>
          <div class="syahriah-table-wrap">
            <table class="syahriah-sheet-table">
              <thead>
                <tr>
                  <th style="text-align:center;">No</th>
                  <th>Komponen</th>
                  <th style="text-align:right;">Nominal</th>
                  <th style="text-align:center;">JP / Hari</th>
                  <th style="text-align:right;">Total</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
          <div class="syahriah-card-foot">
            <div style="display:flex; gap:0.4rem;">
              ${isAdmin ? `<button type="button" class="btn btn-outline btn-sm" data-add-row="${escapeAttr(t.id)}">+ Baris</button>` : ''}
              ${isAdmin ? `<button type="button" class="btn btn-outline btn-sm" style="color:#b91c1c;" data-del-teacher="${escapeAttr(t.id)}">Hapus</button>` : ''}
            </div>
            <div style="display:flex; gap:0.4rem;">
              <button type="button" class="btn btn-primary btn-sm flex items-center gap-1" data-preview-slip="${escapeAttr(t.id)}">
                <span class="material-symbols-outlined text-sm">picture_as_pdf</span>
                <span>Slip PDF</span>
              </button>
              ${isAdmin ? `
                <button type="button" class="btn btn-outline btn-sm flex items-center gap-1" data-upload-one="${escapeAttr(t.id)}">
                  <span class="material-symbols-outlined text-sm">cloud_upload</span>
                  <span>Drive</span>
                </button>
              ` : ''}
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  // Bind live inline updates without losing input focus
  grid.querySelectorAll('.syahriah-cell-input, .syahriah-unit-select').forEach((el) => {
    const evt = el.tagName === 'SELECT' ? 'change' : 'input';
    el.addEventListener(evt, () => {
      const t = teachers.find((x) => x.id === el.dataset.tid);
      if (!t) return;
      const rIdx = parseInt(el.dataset.ridx, 10);
      const field = el.dataset.field;
      const r = t.rows[rIdx];
      if (!r) return;
      if (field === 'label' || field === 'unit') r[field] = el.value;
      else r[field] = Number(el.value) || 0;

      const subEl = grid.querySelector(`[data-sub="${CSS.escape(t.id)}-${rIdx}"]`);
      if (subEl) subEl.textContent = formatRp((Number(r.rate) || 0) * (Number(r.qty) || 0));
      const totEl = grid.querySelector(`[data-ttotal="${CSS.escape(t.id)}"]`);
      if (totEl) totEl.textContent = formatRp(calcTeacherTotal(t));
      updateSummary();
    });
  });

  grid.querySelectorAll('[data-tname]').forEach((inp) => {
    inp.addEventListener('input', () => {
      const t = teachers.find((x) => x.id === inp.dataset.tname);
      if (t) t.name = inp.value;
    });
  });

  grid.querySelectorAll('[data-add-row]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = teachers.find((x) => x.id === btn.dataset.addRow);
      if (!t) return;
      t.rows.push({ label: 'Tunjangan / Lainnya', rate: 0, qty: 1, unit: 'bln' });
      renderAll();
    });
  });

  grid.querySelectorAll('[data-del-row]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [tid, rIdxStr] = btn.dataset.delRow.split(':');
      const t = teachers.find((x) => x.id === tid);
      if (!t) return;
      t.rows.splice(parseInt(rIdxStr, 10), 1);
      renderAll();
    });
  });

  grid.querySelectorAll('[data-del-teacher]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = teachers.find((x) => x.id === btn.dataset.delTeacher);
      if (!t) return;
      if (!window.confirm(`Hapus kartu guru "${t.name}" dari bulan ini?`)) return;
      teachers = teachers.filter((x) => x.id !== btn.dataset.delTeacher);
      renderAll();
      showToast(`Guru "${t.name}" dihapus dari bulan ini.`, 'info');
    });
  });

  grid.querySelectorAll('[data-preview-slip]').forEach((btn) => {
    btn.addEventListener('click', () => openSlipModal(btn.dataset.previewSlip));
  });

  grid.querySelectorAll('[data-upload-one]').forEach((btn) => {
    btn.addEventListener('click', () => uploadTeacherSlipToDrive(btn.dataset.uploadOne, btn));
  });
}

function renderAll() {
  renderCards();
  renderSubLogs();
  updateSummary();
}

function openSlipModal(tid) {
  const idx = teachers.findIndex((t) => t.id === tid);
  if (idx === -1) return;
  const t = teachers[idx];
  activeSlipTeacherId = tid;

  const { month, year, monthName } = getPeriod();
  const total = calcTeacherTotal(t);
  const today = new Date();
  const dateStr = `${today.getDate()} ${MONTHS[today.getMonth()]} ${today.getFullYear()}`;
  const slipNo = `SYH/${year}/${String(month).padStart(2, '0')}/${String(idx + 1).padStart(2, '0')}`;

  const rowsHtml = (t.rows || [])
    .map((r, i) => {
      const sub = (Number(r.rate) || 0) * (Number(r.qty) || 0);
      return `
        <tr>
          <td style="text-align:center;">${i + 1}</td>
          <td>${escapeHTML(r.label)}</td>
          <td class="syahriah-num">${formatRp(r.rate)}</td>
          <td style="text-align:center;">${Number(r.qty) || 0} ${escapeHTML(r.unit || 'JP')}</td>
          <td class="syahriah-num" style="font-weight:600;">${formatRp(sub)}</td>
        </tr>
      `;
    })
    .join('');

  const printArea = document.getElementById('print-area');
  if (printArea) {
    printArea.innerHTML = `
      <div class="slip-kop">
        <div>
          <h3>SMP ANNIDA AL-ISLAMY SETU</h3>
          <p>Yayasan Annida Al-Islamy • Gg. Al-Ikhlas No.47, Cibening, Setu, Bekasi</p>
        </div>
        <div class="slip-doc-badge">SLIP SYAHRIAH GURU</div>
      </div>

      <div class="slip-meta-grid">
        <div><strong>Nama Guru:</strong> ${escapeHTML(t.name)}</div>
        <div><strong>Periode:</strong> ${escapeHTML(monthName)} ${year}</div>
        <div><strong>No. Slip:</strong> ${escapeHTML(slipNo)}</div>
        <div><strong>Tanggal Cetak:</strong> Bekasi, ${escapeHTML(dateStr)}</div>
      </div>

      <table class="slip-print-table">
        <thead>
          <tr>
            <th style="width:40px; text-align:center;">No</th>
            <th>Uraian Komponen</th>
            <th style="width:120px; text-align:right;">Nominal</th>
            <th style="width:90px; text-align:center;">JP / Hari</th>
            <th style="width:130px; text-align:right;">Total</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
        <tfoot>
          <tr>
            <td colspan="4" style="text-align:right;">TOTAL SYAHRIAH DITERIMA</td>
            <td class="syahriah-num">${formatRp(total)}</td>
          </tr>
        </tfoot>
      </table>

      <div class="slip-terbilang">
        <strong>Terbilang:</strong> ${escapeHTML(terbilang(total))} Rupiah
      </div>

      <div class="slip-ttd-title">Mengetahui &amp; Menyetujui,</div>
      <div class="slip-ttd-grid">
        <div>
          <div class="slip-ttd-role">Bendahara 1</div>
          <div class="slip-ttd-name">Watroh Mursyidi, M.Pd</div>
        </div>
        <div>
          <div class="slip-ttd-role">Bendahara 2</div>
          <div class="slip-ttd-name">Daffa Al-Akhdan, S.Mat</div>
        </div>
        <div>
          <div class="slip-ttd-role">Kepala Sekolah</div>
          <div class="slip-ttd-name">Muhammad Alwan, S.Pd.I</div>
        </div>
        <div>
          <div class="slip-ttd-role">Ketua Yayasan</div>
          <div class="slip-ttd-name">Muhammad Azdy Sobri, S.Pd</div>
        </div>
      </div>
    `;
  }

  const modal = document.getElementById('slip-modal');
  openModal(modal);
}

function renderSlipPageOnDoc(doc, t, idx, period, dateStr) {
  const { month, year, monthName } = period;
  const total = calcTeacherTotal(t);
  const slipNo = `SYH/${year}/${String(month).padStart(2, '0')}/${String(idx + 1).padStart(2, '0')}`;

  // Header bar Deep Pine
  doc.setFillColor(9, 32, 24);
  doc.rect(0, 0, 210, 32, 'F');
  doc.setDrawColor(212, 164, 89);
  doc.setLineWidth(0.8);
  doc.line(0, 32, 210, 32);

  doc.setTextColor(242, 201, 125);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('SMP ANNIDA AL-ISLAMY SETU', 16, 14);

  doc.setTextColor(214, 231, 222);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('Yayasan Annida Al-Islamy • Gg. Al-Ikhlas No.47, Cibening, Setu, Bekasi', 16, 21);

  doc.setFillColor(217, 93, 50);
  doc.roundedRect(146, 10, 48, 10, 2, 2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('SLIP SYAHRIAH GURU', 170, 16.5, { align: 'center' });

  // Metadata Box
  doc.setFillColor(248, 250, 249);
  doc.setDrawColor(220, 226, 222);
  doc.setLineWidth(0.3);
  doc.roundedRect(16, 40, 178, 22, 2, 2, 'FD');

  doc.setTextColor(15, 36, 28);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.text('Nama Guru:', 21, 48);
  doc.text('No. Slip:', 21, 56);
  doc.text('Periode:', 114, 48);
  doc.text('Tanggal Cetak:', 114, 56);

  doc.setFont('helvetica', 'normal');
  doc.text(String(t.name || '-'), 46, 48);
  doc.text(slipNo, 46, 56);
  doc.text(`${monthName} ${year}`, 144, 48);
  doc.text(`Bekasi, ${dateStr}`, 144, 56);

  // Table Header
  let y = 70;
  doc.setFillColor(9, 32, 24);
  doc.rect(16, y, 178, 9, 'F');
  doc.setTextColor(251, 245, 230);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('No', 21, y + 6, { align: 'center' });
  doc.text('Uraian Komponen', 30, y + 6);
  doc.text('Nominal', 124, y + 6, { align: 'right' });
  doc.text('JP / Hari', 148, y + 6, { align: 'center' });
  doc.text('Total', 190, y + 6, { align: 'right' });
  y += 9;

  // Table Rows (compact height when >10 rows so signatures stay on page)
  const tRows = t.rows || [];
  const rowH = tRows.length > 10 ? 7.2 : 8.5;
  const textOffsetY = rowH * 0.67;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(tRows.length > 10 ? 8.5 : 9);
  doc.setTextColor(17, 24, 39);
  tRows.forEach((r, i) => {
    const sub = (Number(r.rate) || 0) * (Number(r.qty) || 0);
    if (i % 2 === 1) {
      doc.setFillColor(250, 248, 242);
      doc.rect(16, y, 178, rowH, 'F');
    }
    doc.setDrawColor(215, 220, 218);
    doc.setLineWidth(0.2);
    doc.rect(16, y, 178, rowH, 'S');
    doc.text(String(i + 1), 21, y + textOffsetY, { align: 'center' });
    doc.text(String(r.label || '-').slice(0, 46), 30, y + textOffsetY);
    doc.text(formatRp(r.rate), 124, y + textOffsetY, { align: 'right' });
    doc.text(`${Number(r.qty) || 0} ${r.unit || 'JP'}`, 148, y + textOffsetY, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.text(formatRp(sub), 190, y + textOffsetY, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    y += rowH;
  });

  // Total Row
  doc.setFillColor(246, 242, 232);
  doc.setDrawColor(9, 32, 24);
  doc.setLineWidth(0.4);
  doc.rect(16, y, 178, 10, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(9, 32, 24);
  doc.text('TOTAL SYAHRIAH DITERIMA', 146, y + 6.8, { align: 'right' });
  doc.text(formatRp(total), 190, y + 6.8, { align: 'right' });
  y += 15;

  // Terbilang Box
  doc.setFillColor(252, 250, 244);
  doc.setDrawColor(212, 164, 89);
  doc.setLineWidth(0.6);
  doc.rect(16, y, 178, 10, 'FD');
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(9);
  doc.setTextColor(55, 65, 81);
  doc.text(`Terbilang: ${terbilang(total)} Rupiah`, 20, y + 6.5);
  y += 20;

  // 2x2 Signatures Block
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(55, 65, 81);
  doc.text('Mengetahui & Menyetujui,', 105, y, { align: 'center' });
  y += 9;

  const drawSign = (x, topY, role, name) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(75, 85, 99);
    doc.text(role, x, topY, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(9, 32, 24);
    doc.text(name, x, topY + 23, { align: 'center' });
    const w = doc.getTextWidth(name);
    doc.setDrawColor(9, 32, 24);
    doc.setLineWidth(0.3);
    doc.line(x - w / 2, topY + 24.2, x + w / 2, topY + 24.2);
  };

  drawSign(60, y, 'Bendahara 1', 'Watroh Mursyidi, M.Pd');
  drawSign(150, y, 'Bendahara 2', 'Daffa Al-Akhdan, S.Mat');
  y += 35;
  drawSign(60, y, 'Kepala Sekolah', 'Muhammad Alwan, S.Pd.I');
  drawSign(150, y, 'Ketua Yayasan', 'Muhammad Azdy Sobri, S.Pd');
}

async function buildSlipPdf(t, idx) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const period = getPeriod();
  const today = new Date();
  const dateStr = `${today.getDate()} ${MONTHS[today.getMonth()]} ${today.getFullYear()}`;
  renderSlipPageOnDoc(doc, t, idx, period, dateStr);

  const safeTeacher = String(t.name || 'Guru').replace(/[^a-zA-Z0-9._-]+/g, '_');
  const fileName = `Slip_Syahriah_${safeTeacher}_${period.monthName}_${period.year}.pdf`;
  return { doc, fileName };
}

export async function buildAllSlipsPdf(teacherList, period) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const today = new Date();
  const dateStr = `${today.getDate()} ${MONTHS[today.getMonth()]} ${today.getFullYear()}`;

  teacherList.forEach((t, idx) => {
    if (idx > 0) doc.addPage();
    renderSlipPageOnDoc(doc, t, idx, period, dateStr);
  });

  const fileName = `Slip_Syahriah_Semua_Guru_${period.monthName}_${period.year}.pdf`;
  return { doc, fileName };
}

async function downloadSlipPdf(tid) {
  const idx = teachers.findIndex((t) => t.id === tid);
  if (idx === -1) return;
  const { doc, fileName } = await buildSlipPdf(teachers[idx], idx);
  doc.save(fileName);
  showToast(`PDF berhasil diunduh: ${fileName}`, 'success');
}

async function downloadAllSlipsPdf() {
  if (!teachers.length) {
    showToast('Belum ada data guru untuk diexport ke PDF.', 'warning');
    return;
  }
  const btn = document.getElementById('btn-syahriah-export-all-pdf');
  if (btn) btn.disabled = true;
  try {
    const period = getPeriod();
    const { doc, fileName } = await buildAllSlipsPdf(teachers, period);
    doc.save(fileName);
    showToast(`Berhasil export ${teachers.length} slip gaji dalam 1 file PDF: ${fileName}`, 'success');
  } catch (err) {
    console.error('[Syahriah] Export All PDF error:', err);
    showToast(`Gagal export semua PDF: ${err.message}`, 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

// Standard Store-mode PKZIP builder (zero external dependencies; PDFs are already compressed)
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function buildZipBuffer(entries) {
  const encoder = new TextEncoder();
  const now = new Date();
  const dosTime = ((now.getHours() & 0x1f) << 11) | ((now.getMinutes() & 0x3f) << 5) | ((now.getSeconds() >> 1) & 0x1f);
  const dosDate = (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) | (((now.getMonth() + 1) & 0x0f) << 5) | (now.getDate() & 0x1f);

  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const dataBytes = entry.data instanceof Uint8Array ? entry.data : new Uint8Array(entry.data);
    const sum = crc32(dataBytes);
    const size = dataBytes.length;

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true);      // Store (no re-compression)
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, sum, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, sum, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);

    localParts.push(local, dataBytes);
    centralParts.push(central);
    offset += local.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const p of localParts) { out.set(p, pos); pos += p.length; }
  for (const p of centralParts) { out.set(p, pos); pos += p.length; }
  out.set(eocd, pos);
  return out;
}

export async function buildPerTeacherPdfZip(teacherList, period) {
  const { jsPDF } = await import('jspdf');
  const today = new Date();
  const dateStr = `${today.getDate()} ${MONTHS[today.getMonth()]} ${today.getFullYear()}`;
  const usedNames = new Map();
  const entries = [];

  teacherList.forEach((t, idx) => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    renderSlipPageOnDoc(doc, t, idx, period, dateStr);
    const safeTeacher = String(t.name || `Guru_${idx + 1}`).replace(/[^a-zA-Z0-9._-]+/g, '_');
    const base = `Slip_Syahriah_${safeTeacher}_${period.monthName}_${period.year}`;
    const dupCount = usedNames.get(base) || 0;
    usedNames.set(base, dupCount + 1);
    const pdfName = dupCount > 0 ? `${base}_${dupCount + 1}.pdf` : `${base}.pdf`;
    const pdfBytes = new Uint8Array(doc.output('arraybuffer'));
    entries.push({ name: pdfName, data: pdfBytes });
  });

  const zipBytes = buildZipBuffer(entries);
  const fileName = `Slip_Syahriah_Per_Guru_${period.monthName}_${period.year}.zip`;
  return { zipBytes, fileName, entryNames: entries.map((e) => e.name) };
}

async function downloadPerTeacherPdfZip() {
  if (!teachers.length) {
    showToast('Belum ada data guru untuk diexport ke PDF.', 'warning');
    return;
  }
  const btn = document.getElementById('btn-syahriah-export-split-pdf');
  if (btn) btn.disabled = true;
  try {
    const period = getPeriod();
    const { zipBytes, fileName, entryNames } = await buildPerTeacherPdfZip(teachers, period);
    const blob = new Blob([zipBytes], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`Berhasil export ${entryNames.length} file PDF terpisah (1 guru per PDF) dalam ${fileName}.`, 'success');
  } catch (err) {
    console.error('[Syahriah] Export Per-Teacher PDF ZIP error:', err);
    showToast(`Gagal export PDF per guru: ${err.message}`, 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function uploadTeacherSlipToDrive(tid, triggerBtn = null) {
  const gasUrl = getGasDriveUrl();
  if (!gasUrl) {
    showToast('Atur URL Google Apps Script Drive dulu sebelum upload.', 'warning');
    openDriveModal();
    return false;
  }

  const idx = teachers.findIndex((t) => t.id === tid);
  if (idx === -1) return false;
  const t = teachers[idx];

  if (triggerBtn) triggerBtn.disabled = true;
  try {
    const { doc, fileName } = await buildSlipPdf(t, idx);
    const dataUri = doc.output('datauristring');
    const pdfBase64 = dataUri.includes(',') ? dataUri.split(',')[1] : dataUri;

    const resp = await fetch(gasUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({
        teacherName: t.name,
        fileName,
        pdfBase64,
      }),
    });
    const res = await resp.json();
    if (res.status !== 'success') {
      throw new Error(res.message || 'Upload ke Google Drive gagal.');
    }
    showToast(`Uploaded ke Drive: Syahriah Guru / ${res.folderName || t.name} / ${fileName}`, 'success');
    return true;
  } catch (err) {
    console.error('[Syahriah] Drive upload error:', err);
    showToast(`Gagal upload ${t.name}: ${err.message}`, 'error');
    return false;
  } finally {
    if (triggerBtn) triggerBtn.disabled = false;
  }
}

async function uploadAllSlipsToDrive() {
  const gasUrl = getGasDriveUrl();
  if (!gasUrl) {
    showToast('Atur URL Google Apps Script Drive dulu sebelum upload massal.', 'warning');
    openDriveModal();
    return;
  }
  const btn = document.getElementById('btn-syahriah-upload-all');
  if (btn) btn.disabled = true;

  let okCount = 0;
  for (const t of teachers) {
    const ok = await uploadTeacherSlipToDrive(t.id);
    if (ok) okCount += 1;
  }
  if (btn) btn.disabled = false;
  showToast(`Selesai upload ${okCount}/${teachers.length} slip PDF ke folder Syahriah Guru di Google Drive.`, okCount === teachers.length ? 'success' : 'warning');
}

export function buildSyahriahExcelSheets(teacherList, subLogs, period) {
  const detailRows = [
    [`REKAP SYAHRIAH GURU SMP ANNIDA AL-ISLAMY — ${String(period.monthName || '').toUpperCase()} ${period.year}`],
    [],
  ];
  const summaryRows = [
    ['No', 'Nama Guru', 'Total Syahriah (Rp)'],
  ];
  let grandTotal = 0;

  teacherList.forEach((t, tIdx) => {
    const tot = calcTeacherTotal(t);
    grandTotal += tot;
    summaryRows.push([tIdx + 1, t.name, tot]);

    detailRows.push(['NO', `NAMA GURU : ${t.name}`, 'Nominal', 'JP / Hari', 'Total']);
    (t.rows || []).forEach((r, rIdx) => {
      detailRows.push([
        rIdx + 1,
        r.label,
        Number(r.rate) || 0,
        `${Number(r.qty) || 0} ${r.unit || 'JP'}`,
        (Number(r.rate) || 0) * (Number(r.qty) || 0),
      ]);
    });
    detailRows.push(['', 'JUMLAH', '', '', tot]);
    detailRows.push([]);
  });

  detailRows.push(['', 'TOTAL KESELURUHAN', '', '', grandTotal]);
  summaryRows.push(['', 'TOTAL KESELURUHAN', grandTotal]);

  const subRows = [['No', 'Guru Pengganti', 'Menggantikan', 'JP', 'Keterangan']];
  (subLogs || []).forEach((l, i) => {
    subRows.push([i + 1, l.replacementName, l.absentName, Number(l.jp) || 0, l.note || '']);
  });

  return { detailRows, summaryRows, subRows, grandTotal };
}

async function exportExcel() {
  if (!teachers.length) {
    showToast('Belum ada data syahriah untuk diexport ke Excel.', 'warning');
    return;
  }
  const btn = document.getElementById('btn-syahriah-export-excel');
  if (btn) btn.disabled = true;
  try {
    const xlsxMod = await import('xlsx');
    const XLSX = xlsxMod.utils ? xlsxMod : xlsxMod.default;
    const period = getPeriod();
    const { detailRows, summaryRows, subRows } = buildSyahriahExcelSheets(teachers, substituteLogs, period);

    const wb = XLSX.utils.book_new();

    const ws = XLSX.utils.aoa_to_sheet(detailRows);
    ws['!cols'] = [{ wch: 6 }, { wch: 36 }, { wch: 15 }, { wch: 14 }, { wch: 18 }];
    XLSX.utils.book_append_sheet(wb, ws, 'Rekap Syahriah');

    const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
    wsSummary['!cols'] = [{ wch: 6 }, { wch: 32 }, { wch: 20 }];
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan Guru');

    const wsSub = XLSX.utils.aoa_to_sheet(subRows);
    wsSub['!cols'] = [{ wch: 6 }, { wch: 26 }, { wch: 26 }, { wch: 8 }, { wch: 34 }];
    XLSX.utils.book_append_sheet(wb, wsSub, 'Riwayat Pengganti');

    const fileName = `Rekap_Syahriah_Guru_${period.monthName}_${period.year}.xlsx`;
    XLSX.writeFile(wb, fileName);
    showToast(`Rekap Excel ${period.monthName} ${period.year} berhasil diunduh.`, 'success');
  } catch (err) {
    console.error('[Syahriah] Export Excel error:', err);
    showToast(`Gagal export Excel: ${err.message}`, 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

function openDriveModal() {
  const modal = document.getElementById('syahriah-drive-modal');
  const inp = document.getElementById('syahriah-gas-url');
  if (inp) inp.value = getGasDriveUrl();
  openModal(modal);
}

function bindControls() {
  document.getElementById('btn-load-data')?.addEventListener('click', loadMonthData);
  document.getElementById('syahriah-filter-month')?.addEventListener('change', loadMonthData);
  document.getElementById('btn-syahriah-save')?.addEventListener('click', saveMonthData);
  document.getElementById('btn-syahriah-copy-prev')?.addEventListener('click', copyPreviousMonthRates);
  document.getElementById('btn-syahriah-upload-all')?.addEventListener('click', uploadAllSlipsToDrive);
  document.getElementById('btn-syahriah-export-all-pdf')?.addEventListener('click', downloadAllSlipsPdf);
  document.getElementById('btn-syahriah-export-split-pdf')?.addEventListener('click', downloadPerTeacherPdfZip);
  document.getElementById('btn-syahriah-export-excel')?.addEventListener('click', exportExcel);

  // Add Teacher
  document.getElementById('btn-syahriah-add-teacher')?.addEventListener('click', () => {
    teachers.push({
      id: `t_${Date.now()}`,
      name: 'Guru Tambahan Baru',
      rows: [
        { label: 'Masuk Kelas', rate: 25000, qty: 0, unit: 'JP' },
        { label: 'Transport', rate: 50000, qty: 0, unit: 'hari' },
        { label: 'Insentif Pagi', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Insentif Tadarrus / Iqro', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Upacara / muhadoroh', rate: 5000, qty: 0, unit: 'hari' },
        { label: 'Piket Guru yang tidak hadir', rate: 25000, qty: 0, unit: 'JP', isPiket: true },
        { label: 'Ngajar pondok', rate: 20000, qty: 0, unit: 'JP' },
      ],
    });
    renderAll();
    showToast('Kotak guru baru ditambahkan. Subfolder Drive baru dibuat otomatis saat upload.', 'success');
  });

  // Substitute Modal
  const subModal = document.getElementById('syahriah-sub-modal');
  const closeSub = () => closeModal(subModal);
  document.getElementById('btn-syahriah-sub')?.addEventListener('click', () => {
    const absSel = document.getElementById('sub-absent-select');
    const repSel = document.getElementById('sub-replacement-select');
    if (absSel && repSel) {
      const opts = teachers.map((t) => `<option value="${escapeAttr(t.id)}">${escapeHTML(t.name)}</option>`).join('');
      absSel.innerHTML = opts;
      repSel.innerHTML = opts;
      if (teachers.length > 1) repSel.selectedIndex = 1;
    }
    openModal(subModal);
  });
  document.getElementById('btn-close-sub-modal')?.addEventListener('click', closeSub);
  document.getElementById('btn-cancel-sub-modal')?.addEventListener('click', closeSub);
  document.getElementById('btn-save-sub-modal')?.addEventListener('click', () => {
    const absId = document.getElementById('sub-absent-select')?.value;
    const repId = document.getElementById('sub-replacement-select')?.value;
    const jp = parseInt(document.getElementById('sub-jp-input')?.value, 10) || 0;
    const note = (document.getElementById('sub-note-input')?.value || '').trim();
    if (absId === repId) {
      showToast('Guru pengganti harus berbeda dengan guru yang tidak hadir.', 'error');
      return;
    }
    if (jp <= 0) {
      showToast('Jumlah JP minimal 1.', 'error');
      return;
    }
    const absT = teachers.find((t) => t.id === absId);
    const repT = teachers.find((t) => t.id === repId);
    if (!repT) return;

    let piketRow = (repT.rows || []).find((r) => r.isPiket || /piket/i.test(r.label));
    if (!piketRow) {
      piketRow = { label: 'Piket Guru yang tidak hadir', rate: 25000, qty: 0, unit: 'JP', isPiket: true };
      repT.rows.push(piketRow);
    }
    piketRow.qty = (Number(piketRow.qty) || 0) + jp;
    substituteLogs.push({
      absentId: absId,
      absentName: absT ? absT.name : '-',
      replacementId: repId,
      replacementName: repT.name,
      jp,
      note,
    });
    const noteInp = document.getElementById('sub-note-input');
    if (noteInp) noteInp.value = '';
    closeSub();
    renderAll();
    showToast(`+${jp} JP otomatis ditambahkan ke Piket ${repT.name}.`, 'success');
  });

  // Slip Preview Modal
  const slipModal = document.getElementById('slip-modal');
  document.getElementById('btn-close-slip')?.addEventListener('click', () => closeModal(slipModal));
  document.getElementById('btn-print-slip')?.addEventListener('click', () => window.print());
  document.getElementById('btn-download-pdf')?.addEventListener('click', () => {
    if (activeSlipTeacherId) downloadSlipPdf(activeSlipTeacherId);
  });
  document.getElementById('btn-slip-upload-drive')?.addEventListener('click', (e) => {
    if (activeSlipTeacherId) uploadTeacherSlipToDrive(activeSlipTeacherId, e.currentTarget);
  });

  // Drive Settings Modal
  const driveModal = document.getElementById('syahriah-drive-modal');
  const closeDrive = () => closeModal(driveModal);
  document.getElementById('btn-syahriah-drive-settings')?.addEventListener('click', openDriveModal);
  document.getElementById('btn-close-drive-modal')?.addEventListener('click', closeDrive);
  document.getElementById('btn-cancel-drive-modal')?.addEventListener('click', closeDrive);
  document.getElementById('btn-save-drive-url')?.addEventListener('click', () => {
    const val = (document.getElementById('syahriah-gas-url')?.value || '').trim();
    if (val && !val.startsWith('https://script.google.com/')) {
      showToast('URL harus berupa Google Apps Script Web App (https://script.google.com/...).', 'error');
      return;
    }
    localStorage.setItem(GAS_URL_KEY, val);
    closeDrive();
    showToast(val ? 'URL Google Drive Web App tersimpan.' : 'URL Google Drive dikosongkan.', 'success');
  });
}
