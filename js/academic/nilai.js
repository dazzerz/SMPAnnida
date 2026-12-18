// =====================================================
// SMP ANNIDA - Manajemen Nilai (Rasa Excel) & Rapor Digital
// =====================================================
import { authState } from './authState.js';
import supabaseClient from '../core/supabase.js';
import { escapeHTML, escapeAttr } from '../core/utils.js';

const db = supabaseClient;

const PRESET_MAPEL_ANNIDA = [
    'Pendidikan Agama Islam & Budi Pekerti',
    'Bahasa Arab',
    'Pendidikan Pancasila',
    'Bahasa Indonesia',
    'Matematika',
    'Ilmu Pengetahuan Alam (IPA)',
    'Ilmu Pengetahuan Sosial (IPS)',
    'Bahasa Inggris',
    'PJOK',
    'Informatika',
    'Seni dan Budaya',
    'Baca Tulis Al-Qur\'an (BTQ)',
    'Bimbingan Qiroatul Kutub',
    'Koding dan Kecerdasan Artifisial'
];

const SHORT_MAPEL_LABELS = {
    'Pendidikan Agama Islam & Budi Pekerti': 'PAI',
    'Bahasa Arab': 'B. Arab',
    'Pendidikan Pancasila': 'Pancasila',
    'Bahasa Indonesia': 'B. Indo',
    'Matematika': 'MTK',
    'Ilmu Pengetahuan Alam (IPA)': 'IPA',
    'Ilmu Pengetahuan Sosial (IPS)': 'IPS',
    'Bahasa Inggris': 'B. Ing',
    'PJOK': 'PJOK',
    'Informatika': 'Info',
    'Seni dan Budaya': 'SBK',
    'Baca Tulis Al-Qur\'an (BTQ)': 'BTQ',
    'Bimbingan Qiroatul Kutub': 'BQK',
    'Koding dan Kecerdasan Artifisial': 'Koding'
};

const getPredikatInfo = (score, kktp = 75) => {
    const n = Number(score);
    if (!Number.isFinite(n)) return { predikat: '-', label: '-', cls: '', deskripsi: '' };
    if (n >= 90) return { predikat: 'A', label: 'Sangat Baik', cls: 'capaian-sb', deskripsi: 'Menunjukkan penguasaan yang sangat baik pada seluruh capaian kompetensi semester ini.' };
    if (n >= 80) return { predikat: 'B', label: 'Baik', cls: 'capaian-b', deskripsi: 'Menunjukkan penguasaan yang baik pada materi inti dan aktif dalam pembelajaran.' };
    if (n >= kktp) return { predikat: 'C', label: 'Cukup', cls: 'capaian-c', deskripsi: 'Menunjukkan penguasaan cukup baik, perlu penguatan latihan pada beberapa materi.' };
    return { predikat: 'D', label: 'Perlu Bimbingan', cls: 'capaian-pb', deskripsi: 'Perlu bimbingan lebih intensif untuk mencapai ketuntasan kompetensi.' };
};

const calcNilaiAkhir = (scores) => {
    const tpVals = [scores.tp1, scores.tp2, scores.tp3, scores.tp4].filter(Number.isFinite);
    const sumVals = [scores.sts, scores.sas].filter(Number.isFinite);
    if (tpVals.length > 0 && sumVals.length > 0) {
        const avgTp = tpVals.reduce((a, b) => a + b, 0) / tpVals.length;
        const avgSum = sumVals.reduce((a, b) => a + b, 0) / sumVals.length;
        return Math.round(avgTp * 0.5 + avgSum * 0.5);
    }
    const all = [...tpVals, ...sumVals];
    if (all.length === 0) return NaN;
    return Math.round(all.reduce((a, b) => a + b, 0) / all.length);
};

const generateAutoDeskripsi = (studentName, scores, tpDescs, kktp = 75) => {
    const firstName = (studentName || 'Siswa').trim().split(/\s+/)[0];
    const tpEntries = [
        { val: scores.tp1, desc: tpDescs[0] },
        { val: scores.tp2, desc: tpDescs[1] },
        { val: scores.tp3, desc: tpDescs[2] },
        { val: scores.tp4, desc: tpDescs[3] }
    ].filter(e => Number.isFinite(e.val) && e.desc && e.desc.trim() !== '');

    if (tpEntries.length === 0) {
        const na = calcNilaiAkhir(scores);
        if (!Number.isFinite(na)) return '';
        return `Ananda ${firstName} ${getPredikatInfo(na, kktp).deskripsi.toLowerCase()}`;
    }

    const sorted = [...tpEntries].sort((a, b) => b.val - a.val);
    const strong = sorted.filter(e => e.val >= kktp).slice(0, 2);
    const weak = sorted.filter(e => e.val < kktp);

    const parts = [];
    if (strong.length > 0) {
        const levelTxt = strong[0].val >= 90 ? 'sangat baik' : 'baik';
        parts.push(`Ananda ${firstName} menunjukkan penguasaan yang ${levelTxt} dalam ${strong.map(s => s.desc.trim()).join(' dan ')}.`);
    }
    if (weak.length > 0) {
        parts.push(`Perlu bimbingan dalam ${weak.map(w => w.desc.trim()).join(' dan ')}.`);
    }
    if (parts.length === 0) {
        parts.push(`Ananda ${firstName} perlu bimbingan dalam ${sorted[sorted.length - 1].desc.trim()}.`);
    }
    return parts.join(' ');
};

const getDescStorageKey = (kelas, mapel) => `smpannida_desc_${kelas}_${mapel}`;
const getTpStorageKey = (kelas, mapel) => `smpannida_tp_${kelas}_${mapel}`;

const readJsonLS = (key, fallback = {}) => {
    try { return JSON.parse(localStorage.getItem(key) || 'null') || fallback; } catch (_) { return fallback; }
};
const writeJsonLS = (key, val) => {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (_) {}
};

function initNilaiSection() {
    initNilaiExcelPart();
    initRaporPart();
}

// =====================================================
// BAGIAN 1: INPUT NILAI RASA EXCEL, STATUS & REKAP
// =====================================================
function initNilaiExcelPart() {
    const nilaiSec = document.getElementById('nilai');
    if (!nilaiSec || nilaiSec.dataset.initialized === '1') return;
    nilaiSec.dataset.initialized = '1';

    // Tab switching
    nilaiSec.querySelectorAll('[data-nilai-tab]').forEach(btn => {
        btn.addEventListener('click', () => {
            const target = btn.getAttribute('data-nilai-tab');
            nilaiSec.querySelectorAll('[data-nilai-tab]').forEach(b => b.classList.toggle('is-active', b === btn));
            nilaiSec.querySelectorAll('.nilai-panel').forEach(p => p.classList.toggle('is-active', p.id === `nilai-panel-${target}`));
        });
    });

    const selectKelas = document.getElementById('select-kelas-nilai');
    const selectMapel = document.getElementById('input-mapel-nilai');
    const inputKktp = document.getElementById('input-kktp-nilai');
    const mapelPills = document.getElementById('nilai-mapel-pills');
    const activeMapelLbl = document.getElementById('excel-active-mapel-lbl');
    const kktpInfoLbl = document.getElementById('excel-kktp-info');
    const statusLbl = document.getElementById('status-simpan-nilai');
    const tbodyExcel = document.getElementById('excel-nilai-tbody');
    const btnSaveAll = document.getElementById('btn-simpan-semua-nilai');
    const btnExportExcel = document.getElementById('btn-export-excel-nilai');
    const inputImportExcel = document.getElementById('input-import-excel-nilai');
    const tpInputs = [1, 2, 3, 4].map(i => document.getElementById(`tp-desc-${i}`));

    // Modal deskripsi
    const modalDesc = document.getElementById('modal-deskripsi-capaian');
    const modalDescTitle = document.getElementById('modal-desc-title');
    const modalDescTextarea = document.getElementById('modal-desc-textarea');
    const btnCloseDesc = document.getElementById('btn-close-desc-modal');
    const btnAutoDesc = document.getElementById('btn-auto-desc-modal');
    const btnApplyDesc = document.getElementById('btn-apply-desc-modal');

    let currentStudents = [];
    let currentScores = {}; // { studentId: { tp1, tp2, tp3, tp4, sts, sas } }
    let currentDescs = {};  // { studentId: string }
    let activeModalStudentId = null;
    let masterMapelList = PRESET_MAPEL_ANNIDA.map(name => ({ id: null, nama_mapel: name, kkm: 75 }));

    const getKktpStorageKey = (mapel) => `smpannida_kktp_${mapel}`;

    const getKktp = () => {
        const v = parseInt(inputKktp?.value || '75', 10);
        return Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 75;
    };

    const syncKktpInputForMapel = (mapel) => {
        if (!inputKktp || !mapel) return;
        const savedLocal = localStorage.getItem(getKktpStorageKey(mapel));
        const subj = masterMapelList.find(s => s.nama_mapel === mapel);
        const kktpVal = savedLocal !== null && savedLocal !== ''
            ? parseInt(savedLocal, 10)
            : (Number.isFinite(Number(subj?.kkm)) && Number(subj.kkm) > 0 ? Number(subj.kkm) : 75);
        inputKktp.value = String(Number.isFinite(kktpVal) ? kktpVal : 75);
    };

    const getTpDescs = () => tpInputs.map(el => (el ? el.value.trim() : ''));

    // Render mapel pills from master subjects
    const renderMapelPills = () => {
        if (!mapelPills) return;
        const activeVal = selectMapel?.value || '';
        mapelPills.innerHTML = masterMapelList.map(item => {
            const m = item.nama_mapel;
            const shortLbl = SHORT_MAPEL_LABELS[m] || m;
            const activeCls = m === activeVal ? 'is-active' : '';
            return `<button type="button" class="mapel-pill ${activeCls}" data-mapel-pill="${escapeAttr(m)}" title="${escapeAttr(m)}">${escapeHTML(shortLbl)}</button>`;
        }).join('');
    };

    const populateSelectMapelOptions = () => {
        if (!selectMapel) return;
        const prev = selectMapel.value;
        selectMapel.innerHTML = '<option value="">-- Pilih Mapel --</option>' +
            masterMapelList.map(item =>
                `<option value="${escapeAttr(item.nama_mapel)}">${escapeHTML(item.nama_mapel)}</option>`
            ).join('');
        if (prev && masterMapelList.some(s => s.nama_mapel === prev)) {
            selectMapel.value = prev;
        }
        renderMapelPills();
    };

    const syncMasterSubjectsForNilai = async () => {
        try {
            let rows = [];
            const { data, error } = await db.from('subjects').select('id, nama_mapel, kkm, aktif').order('urutan', { ascending: true });
            if (!error && Array.isArray(data) && data.length > 0) {
                rows = data.filter(s => s.aktif !== false && !/ekstra[kr]ulikuler/i.test(s.nama_mapel || ''));
            } else {
                const { data: schedData } = await db.from('class_schedules').select('subject_id, subjects(id, nama_mapel, kkm, aktif)');
                const seen = new Map();
                (schedData || []).forEach(j => {
                    const s = j.subjects;
                    if (s?.nama_mapel && s.aktif !== false && !/ekstra[kr]ulikuler/i.test(s.nama_mapel) && !seen.has(s.nama_mapel)) {
                        seen.set(s.nama_mapel, { id: s.id || j.subject_id, nama_mapel: s.nama_mapel, kkm: s.kkm ?? 75 });
                    }
                });
                rows = Array.from(seen.values());
            }
            if (rows.length > 0) {
                masterMapelList = rows.map(r => ({ id: r.id || null, nama_mapel: r.nama_mapel, kkm: r.kkm ?? 75 }));
                window.masterSubjects = masterMapelList;
            }
        } catch (_) {
            if (Array.isArray(window.masterSubjects) && window.masterSubjects.length > 0) {
                masterMapelList = window.masterSubjects;
            }
        }
        populateSelectMapelOptions();
        if (selectMapel?.value) syncKktpInputForMapel(selectMapel.value);
    };

    populateSelectMapelOptions();
    syncMasterSubjectsForNilai();

    const syncMasterClassesForNilai = async () => {
        let classNames = [];
        try {
            const { data, error } = await db
                .from('classes')
                .select('nama_kelas, tingkat, aktif')
                .order('tingkat', { ascending: true })
                .order('nama_kelas', { ascending: true });
            if (!error && Array.isArray(data) && data.length > 0) {
                classNames = data.filter(c => c.aktif !== false).map(c => c.nama_kelas).filter(Boolean);
            }
        } catch (_) {}

        if (classNames.length === 0 && Array.isArray(window.masterClasses) && window.masterClasses.length > 0) {
            classNames = window.masterClasses.filter(c => c.aktif !== false).map(c => c.nama_kelas).filter(Boolean);
        }

        if (classNames.length === 0) {
            try {
                const { data: stus } = await db.from('students').select('kelas');
                classNames = Array.from(new Set((stus || []).map(s => s.kelas).filter(Boolean))).sort();
            } catch (_) {}
        }

        const optionsHtml = '<option value="">-- Pilih Kelas --</option>' +
            classNames.map(k => `<option value="${escapeAttr(k)}">${escapeHTML(k)}</option>`).join('');

        ['select-kelas-nilai', 'filter-kelas-status', 'filter-kelas-rekap', 'rapor-kelas'].forEach(id => {
            const el = document.getElementById(id);
            if (!el) return;
            const prev = el.value;
            el.innerHTML = optionsHtml;
            if (prev && classNames.includes(prev)) el.value = prev;
        });
    };

    syncMasterClassesForNilai();

    if (mapelPills) {
        mapelPills.addEventListener('click', (e) => {
            const pill = e.target.closest('[data-mapel-pill]');
            if (!pill || !selectMapel) return;
            const val = pill.getAttribute('data-mapel-pill');
            if (!Array.from(selectMapel.options).some(o => o.value === val)) {
                selectMapel.insertAdjacentHTML('beforeend', `<option value="${escapeAttr(val)}">${escapeHTML(val)}</option>`);
            }
            selectMapel.value = val;
            syncKktpInputForMapel(val);
            renderMapelPills();
            loadExcelGrid();
        });
    }

    const updateRowDisplay = (studentId) => {
        const tr = tbodyExcel?.querySelector(`tr[data-sid="${CSS.escape(studentId)}"]`);
        if (!tr) return;
        const kktp = getKktp();
        const sc = currentScores[studentId] || {};
        const stu = currentStudents.find(s => s.id === studentId);
        const na = calcNilaiAkhir(sc);
        const info = getPredikatInfo(na, kktp);

        tr.querySelectorAll('.excel-input').forEach(inp => {
            const v = parseFloat(inp.value);
            inp.classList.toggle('below-kktp', Number.isFinite(v) && v < kktp);
        });

        const naTd = tr.querySelector('[data-cell="na"]');
        const capTd = tr.querySelector('[data-cell="capaian"]');
        const descBtn = tr.querySelector('[data-cell="desc-btn"]');

        if (naTd) naTd.textContent = Number.isFinite(na) ? String(na) : '-';
        if (capTd) {
            capTd.innerHTML = Number.isFinite(na)
                ? `<span class="capaian-badge ${info.cls}">${escapeHTML(info.label)}</span>`
                : '-';
        }
        const descText = currentDescs[studentId] || generateAutoDeskripsi(stu?.nama_lengkap, sc, getTpDescs(), kktp);
        if (descBtn) {
            descBtn.textContent = descText || 'Klik untuk isi deskripsi...';
            descBtn.title = descText || '';
        }
    };

    const loadExcelGrid = async () => {
        const kelas = selectKelas?.value;
        const mapel = selectMapel?.value;
        const kktp = getKktp();

        if (activeMapelLbl) activeMapelLbl.textContent = (kelas && mapel) ? `${mapel} — Kelas ${kelas}` : 'Pilih Kelas & Mapel';
        if (kktpInfoLbl) kktpInfoLbl.textContent = `KKTP ${kktp} · Nilai Akhir = Rata-rata TP (50%) + STS/SAS (50%)`;

        if (!kelas || !mapel || !tbodyExcel) return;

        // Load saved TP descriptions for this kelas+mapel
        const savedTp = readJsonLS(getTpStorageKey(kelas, mapel), ['', '', '', '']);
        tpInputs.forEach((el, idx) => { if (el) el.value = savedTp[idx] || ''; });
        currentDescs = readJsonLS(getDescStorageKey(kelas, mapel), {});

        tbodyExcel.innerHTML = '<tr><td colspan="12" style="text-align:center; padding:18px; color:#64748b;">Memuat daftar siswa &amp; nilai...</td></tr>';

        try {
            const actSmt = window.activeSemester || 'Ganjil';
            const actThn = (window.activeTahunAjaran || new Date().getFullYear().toString()).split('/')[0];

            const [resStudents, resGrades] = await Promise.all([
                db.from('students').select('id, nama_lengkap, nisn').eq('kelas', kelas).order('nama_lengkap'),
                db.from('grades').select('student_id, jenis_penilaian, nilai').eq('mata_pelajaran', mapel).eq('semester', actSmt).eq('tahun_ajaran', actThn)
            ]);

            if (resStudents.error) throw resStudents.error;
            currentStudents = resStudents.data || [];
            currentScores = {};

            currentStudents.forEach(s => {
                currentScores[s.id] = { tp1: NaN, tp2: NaN, tp3: NaN, tp4: NaN, sts: NaN, sas: NaN };
            });

            (resGrades.data || []).forEach(g => {
                if (!currentScores[g.student_id]) return;
                const j = (g.jenis_penilaian || '').toUpperCase();
                if (j === 'TP 1' || j === 'TUGAS') currentScores[g.student_id].tp1 = g.nilai;
                else if (j === 'TP 2' || j === 'ULANGAN HARIAN' || j === 'UH') currentScores[g.student_id].tp2 = g.nilai;
                else if (j === 'TP 3') currentScores[g.student_id].tp3 = g.nilai;
                else if (j === 'TP 4') currentScores[g.student_id].tp4 = g.nilai;
                else if (j === 'STS' || j === 'UTS') currentScores[g.student_id].sts = g.nilai;
                else if (j === 'SAS' || j === 'UAS') currentScores[g.student_id].sas = g.nilai;
            });

            if (currentStudents.length === 0) {
                tbodyExcel.innerHTML = '<tr><td colspan="12" style="text-align:center; padding:18px; color:#64748b;">Belum ada siswa di kelas ini.</td></tr>';
                return;
            }

            const cols = ['tp1', 'tp2', 'tp3', 'tp4', 'sts', 'sas'];
            tbodyExcel.innerHTML = currentStudents.map((s, idx) => {
                const sc = currentScores[s.id];
                const inputsHtml = cols.map(c => {
                    const val = Number.isFinite(sc[c]) ? String(sc[c]) : '';
                    const lowCls = (Number.isFinite(sc[c]) && sc[c] < kktp) ? 'below-kktp' : '';
                    return `<td style="text-align:center;"><input type="number" class="excel-input ${lowCls}" data-sid="${escapeAttr(s.id)}" data-col="${c}" data-row-idx="${idx}" min="0" max="100" value="${escapeAttr(val)}" /></td>`;
                }).join('');
                return `
                    <tr data-sid="${escapeAttr(s.id)}">
                        <td style="text-align:center;">${idx + 1}</td>
                        <td style="text-align:center; font-size:11.5px; color:#475569;">${escapeHTML(s.nisn || '-')}</td>
                        <td class="col-name">${escapeHTML(s.nama_lengkap)}</td>
                        ${inputsHtml}
                        <td data-cell="na" style="text-align:center; font-weight:800; color:#14532d;">-</td>
                        <td data-cell="capaian" style="text-align:center;">-</td>
                        <td><button type="button" class="desc-preview-btn" data-cell="desc-btn" data-open-desc="${escapeAttr(s.id)}">Klik untuk edit...</button></td>
                    </tr>
                `;
            }).join('');

            currentStudents.forEach(s => updateRowDisplay(s.id));
            if (statusLbl) statusLbl.textContent = `${currentStudents.length} murid dimuat · Ketik nilai lalu tekan Enter`;
        } catch (err) {
            console.error(err);
            tbodyExcel.innerHTML = '<tr><td colspan="12" style="text-align:center; color:#dc2626; padding:16px;">Gagal memuat data nilai.</td></tr>';
        }
    };

    if (selectKelas) selectKelas.addEventListener('change', loadExcelGrid);
    if (selectMapel) selectMapel.addEventListener('change', () => {
        syncKktpInputForMapel(selectMapel.value);
        renderMapelPills();
        loadExcelGrid();
    });
    if (inputKktp) {
        inputKktp.addEventListener('input', () => {
            const kktp = getKktp();
            const mapel = selectMapel?.value || '';
            if (mapel) localStorage.setItem(getKktpStorageKey(mapel), String(kktp));
            if (kktpInfoLbl) kktpInfoLbl.textContent = `KKTP ${kktp} · Nilai Akhir = Rata-rata TP (50%) + STS/SAS (50%)`;
            currentStudents.forEach(s => updateRowDisplay(s.id));
        });
        inputKktp.addEventListener('change', async () => {
            const kktp = getKktp();
            const mapel = selectMapel?.value || '';
            const subj = masterMapelList.find(s => s.nama_mapel === mapel);
            if (subj) {
                subj.kkm = kktp;
                if (subj.id) {
                    try { await db.from('subjects').update({ kkm: kktp }).eq('id', subj.id); } catch (_) {}
                }
            }
        });
    }

    tpInputs.forEach(el => {
        if (!el) return;
        el.addEventListener('input', () => {
            const kelas = selectKelas?.value, mapel = selectMapel?.value;
            if (kelas && mapel) writeJsonLS(getTpStorageKey(kelas, mapel), getTpDescs());
            currentStudents.forEach(s => updateRowDisplay(s.id));
        });
    });

    // Bulk-fill header inputs
    nilaiSec.querySelectorAll('[data-bulk-col]').forEach(bulkInp => {
        bulkInp.addEventListener('change', () => {
            const col = bulkInp.getAttribute('data-bulk-col');
            const val = parseInt(bulkInp.value, 10);
            if (!Number.isFinite(val)) return;
            const clamped = Math.max(0, Math.min(100, val));
            tbodyExcel?.querySelectorAll(`input[data-col="${col}"]`).forEach(inp => {
                inp.value = String(clamped);
                const sid = inp.getAttribute('data-sid');
                if (currentScores[sid]) currentScores[sid][col] = clamped;
                updateRowDisplay(sid);
            });
            bulkInp.value = '';
        });
    });

    // Excel-like input & Enter/Arrow navigation
    if (tbodyExcel) {
        tbodyExcel.addEventListener('input', (e) => {
            const inp = e.target.closest('.excel-input');
            if (!inp) return;
            const sid = inp.getAttribute('data-sid');
            const col = inp.getAttribute('data-col');
            const raw = inp.value === '' ? NaN : Math.max(0, Math.min(100, parseInt(inp.value, 10)));
            if (currentScores[sid]) currentScores[sid][col] = raw;
            updateRowDisplay(sid);
            if (statusLbl) statusLbl.textContent = 'Ada perubahan belum disimpan';
        });

        tbodyExcel.addEventListener('keydown', (e) => {
            const inp = e.target.closest('.excel-input');
            if (!inp) return;
            const rowIdx = parseInt(inp.getAttribute('data-row-idx'), 10);
            const col = inp.getAttribute('data-col');
            if (e.key === 'Enter' || e.key === 'ArrowDown') {
                e.preventDefault();
                const next = tbodyExcel.querySelector(`input[data-row-idx="${rowIdx + 1}"][data-col="${col}"]`);
                if (next) { next.focus(); next.select(); }
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                const prev = tbodyExcel.querySelector(`input[data-row-idx="${rowIdx - 1}"][data-col="${col}"]`);
                if (prev) { prev.focus(); prev.select(); }
            }
        });

        tbodyExcel.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-open-desc]');
            if (!btn || !modalDesc) return;
            activeModalStudentId = btn.getAttribute('data-open-desc');
            const stu = currentStudents.find(s => s.id === activeModalStudentId);
            const sc = currentScores[activeModalStudentId] || {};
            if (modalDescTitle) modalDescTitle.textContent = `Deskripsi Capaian — ${stu?.nama_lengkap || ''}`;
            if (modalDescTextarea) {
                modalDescTextarea.value = currentDescs[activeModalStudentId] || generateAutoDeskripsi(stu?.nama_lengkap, sc, getTpDescs(), getKktp());
            }
            modalDesc.classList.add('is-open');
        });
    }

    if (btnCloseDesc && modalDesc) btnCloseDesc.addEventListener('click', () => modalDesc.classList.remove('is-open'));
    if (btnAutoDesc && modalDescTextarea) {
        btnAutoDesc.addEventListener('click', () => {
            const stu = currentStudents.find(s => s.id === activeModalStudentId);
            const sc = currentScores[activeModalStudentId] || {};
            modalDescTextarea.value = generateAutoDeskripsi(stu?.nama_lengkap, sc, getTpDescs(), getKktp());
        });
    }
    if (btnApplyDesc && modalDesc) {
        btnApplyDesc.addEventListener('click', () => {
            if (!activeModalStudentId) return;
            currentDescs[activeModalStudentId] = (modalDescTextarea?.value || '').trim();
            const kelas = selectKelas?.value, mapel = selectMapel?.value;
            if (kelas && mapel) writeJsonLS(getDescStorageKey(kelas, mapel), currentDescs);
            updateRowDisplay(activeModalStudentId);
            modalDesc.classList.remove('is-open');
        });
    }

    // Save all grades to Supabase
    if (btnSaveAll) {
        btnSaveAll.addEventListener('click', async () => {
            const kelas = selectKelas?.value;
            const mapel = selectMapel?.value;
            if (!kelas || !mapel || currentStudents.length === 0) {
                if (window.showToast) window.showToast('Pilih kelas dan mata pelajaran terlebih dahulu.', 'warning');
                return;
            }
            btnSaveAll.disabled = true;
            btnSaveAll.textContent = 'Menyimpan...';
            try {
                const actSmt = window.activeSemester || 'Ganjil';
                const actThn = (window.activeTahunAjaran || new Date().getFullYear().toString()).split('/')[0];
                const studentIds = currentStudents.map(s => s.id);

                // Replace grades for these students + mapel + semester + tahun_ajaran
                const { error: delErr } = await db
                    .from('grades')
                    .delete()
                    .in('student_id', studentIds)
                    .eq('mata_pelajaran', mapel)
                    .eq('semester', actSmt)
                    .eq('tahun_ajaran', actThn);
                if (delErr) throw delErr;

                const colMap = { tp1: 'TP 1', tp2: 'TP 2', tp3: 'TP 3', tp4: 'TP 4', sts: 'STS', sas: 'SAS' };
                const payload = [];
                currentStudents.forEach(s => {
                    const sc = currentScores[s.id] || {};
                    Object.entries(colMap).forEach(([k, label]) => {
                        if (Number.isFinite(sc[k])) {
                            payload.push({
                                student_id: s.id,
                                mata_pelajaran: mapel,
                                jenis_penilaian: label,
                                nilai: Math.round(sc[k]),
                                semester: actSmt,
                                tahun_ajaran: actThn
                            });
                        }
                    });
                });

                if (payload.length > 0) {
                    const { error: insErr } = await db.from('grades').insert(payload);
                    if (insErr) throw insErr;
                }

                writeJsonLS(getTpStorageKey(kelas, mapel), getTpDescs());
                writeJsonLS(getDescStorageKey(kelas, mapel), currentDescs);

                if (statusLbl) statusLbl.textContent = `Semua perubahan tersimpan (${payload.length} nilai)`;
                if (window.showToast) window.showToast('Semua nilai berhasil disimpan ke database!', 'success');
            } catch (err) {
                console.error(err);
                if (statusLbl) statusLbl.textContent = 'Gagal menyimpan nilai.';
                if (window.showToast) window.showToast('Gagal menyimpan: ' + err.message, 'error');
            } finally {
                btnSaveAll.disabled = false;
                btnSaveAll.textContent = 'Simpan Semua Nilai';
            }
        });
    }

    // Export Excel Template
    if (btnExportExcel) {
        btnExportExcel.addEventListener('click', async () => {
            const kelas = selectKelas?.value, mapel = selectMapel?.value;
            if (!kelas || !mapel || currentStudents.length === 0) {
                if (window.showToast) window.showToast('Pilih kelas & mapel dulu sebelum unduh template.', 'info');
                return;
            }
            try {
                const XLSX = await import('xlsx');
                const rows = currentStudents.map((s, idx) => {
                    const sc = currentScores[s.id] || {};
                    return {
                        No: idx + 1,
                        NISN: s.nisn || '',
                        Nama: s.nama_lengkap,
                        'TP 1': Number.isFinite(sc.tp1) ? sc.tp1 : '',
                        'TP 2': Number.isFinite(sc.tp2) ? sc.tp2 : '',
                        'TP 3': Number.isFinite(sc.tp3) ? sc.tp3 : '',
                        'TP 4': Number.isFinite(sc.tp4) ? sc.tp4 : '',
                        STS: Number.isFinite(sc.sts) ? sc.sts : '',
                        SAS: Number.isFinite(sc.sas) ? sc.sas : ''
                    };
                });
                const ws = XLSX.utils.json_to_sheet(rows);
                const wb = XLSX.utils.book_new();
                XLSX.utils.book_append_sheet(wb, ws, 'Nilai');
                XLSX.writeFile(wb, `Nilai_${kelas}_${mapel.replace(/[^a-zA-Z0-9]/g, '_')}.xlsx`);
            } catch (err) {
                console.error(err);
                if (window.showToast) window.showToast('Gagal membuat file Excel.', 'error');
            }
        });
    }

    // Import Excel
    if (inputImportExcel) {
        inputImportExcel.addEventListener('change', async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            try {
                const XLSX = await import('xlsx');
                const buf = await file.arrayBuffer();
                const wb = XLSX.read(buf, { type: 'array' });
                const ws = wb.Sheets[wb.SheetNames[0]];
                const rows = XLSX.utils.sheet_to_json(ws);
                let matched = 0;
                rows.forEach(r => {
                    const nama = String(r.Nama || r.nama || '').trim().toLowerCase();
                    const nisn = String(r.NISN || r.nisn || '').trim();
                    const stu = currentStudents.find(s => (nisn && s.nisn === nisn) || s.nama_lengkap.toLowerCase() === nama);
                    if (!stu) return;
                    matched++;
                    const parseV = (v) => (v === '' || v === undefined || v === null) ? NaN : Math.max(0, Math.min(100, parseInt(v, 10)));
                    currentScores[stu.id] = {
                        tp1: parseV(r['TP 1'] ?? r.TP1),
                        tp2: parseV(r['TP 2'] ?? r.TP2),
                        tp3: parseV(r['TP 3'] ?? r.TP3),
                        tp4: parseV(r['TP 4'] ?? r.TP4),
                        sts: parseV(r.STS ?? r.UTS),
                        sas: parseV(r.SAS ?? r.UAS)
                    };
                    const tr = tbodyExcel?.querySelector(`tr[data-sid="${CSS.escape(stu.id)}"]`);
                    if (tr) {
                        ['tp1', 'tp2', 'tp3', 'tp4', 'sts', 'sas'].forEach(c => {
                            const inp = tr.querySelector(`input[data-col="${c}"]`);
                            if (inp) inp.value = Number.isFinite(currentScores[stu.id][c]) ? String(currentScores[stu.id][c]) : '';
                        });
                    }
                    updateRowDisplay(stu.id);
                });
                if (window.showToast) window.showToast(`Import selesai: ${matched} siswa berhasil dipetakan. Klik Simpan Semua Nilai.`, 'success');
            } catch (err) {
                console.error(err);
                if (window.showToast) window.showToast('Gagal membaca file Excel.', 'error');
            } finally {
                inputImportExcel.value = '';
            }
        });
    }

    // ===== PANEL 2: STATUS NILAI MAPEL =====
    const filterKelasStatus = document.getElementById('filter-kelas-status');
    const btnCekStatus = document.getElementById('btn-cek-status-nilai');
    const tbodyStatus = document.getElementById('tbody-status-nilai');

    // Sync kelas options into filterKelasStatus if populated later
    if (btnCekStatus && tbodyStatus) {
        btnCekStatus.addEventListener('click', async () => {
            const kelas = filterKelasStatus?.value || selectKelas?.value;
            if (!kelas) {
                if (window.showToast) window.showToast('Pilih kelas terlebih dahulu.', 'warning');
                return;
            }
            tbodyStatus.innerHTML = '<tr><td colspan="4" style="text-align:center;">Memeriksa status nilai...</td></tr>';
            try {
                const actSmt = window.activeSemester || 'Ganjil';
                const actThn = (window.activeTahunAjaran || new Date().getFullYear().toString()).split('/')[0];
                const { data: stus, error: sErr } = await db.from('students').select('id').eq('kelas', kelas);
                if (sErr) throw sErr;
                const sIds = (stus || []).map(s => s.id);
                const { data: grds, error: gErr } = sIds.length > 0
                    ? await db.from('grades').select('student_id, mata_pelajaran').in('student_id', sIds).eq('semester', actSmt).eq('tahun_ajaran', actThn)
                    : { data: [], error: null };
                if (gErr) throw gErr;

                const countByMapel = {};
                (grds || []).forEach(g => {
                    if (!countByMapel[g.mata_pelajaran]) countByMapel[g.mata_pelajaran] = new Set();
                    countByMapel[g.mata_pelajaran].add(g.student_id);
                });

                const baseMapels = masterMapelList.map(s => s.nama_mapel);
                const allMapels = Array.from(new Set([...baseMapels, ...Object.keys(countByMapel)]));
                tbodyStatus.innerHTML = allMapels.map((m, idx) => {
                    const cnt = countByMapel[m] ? countByMapel[m].size : 0;
                    const ok = cnt > 0;
                    const badge = ok
                        ? '<span class="status-badge-ok">&#10003; Terkirim</span>'
                        : '<span class="status-badge-no">&#10007; Belum</span>';
                    return `<tr><td style="text-align:center;">${idx + 1}</td><td>${escapeHTML(m)}</td><td style="text-align:center;">${cnt} / ${sIds.length}</td><td style="text-align:center;">${badge}</td></tr>`;
                }).join('');
            } catch (err) {
                console.error(err);
                tbodyStatus.innerHTML = '<tr><td colspan="4" style="text-align:center; color:#dc2626;">Gagal memuat status nilai.</td></tr>';
            }
        });
    }

    // ===== PANEL 3: REKAP NILAI PER SISWA =====
    const filterKelasRekap = document.getElementById('filter-kelas-rekap');
    const filterSiswaRekap = document.getElementById('filter-siswa-rekap');
    const btnLihatRekap = document.getElementById('btn-lihat-rekap');
    const tbodyRekapNilai = document.getElementById('tbody-rekap-nilai');

    async function populateStudentsDropdown(kelas, selectElement) {
        selectElement.innerHTML = '<option value="">Memuat...</option>';
        selectElement.disabled = true;
        try {
            const { data, error } = await db.from('students').select('id, nama_lengkap').eq('kelas', kelas).order('nama_lengkap');
            if (error) throw error;
            selectElement.innerHTML = '<option value="">-- Pilih Siswa --</option>';
            data.forEach(student => {
                selectElement.insertAdjacentHTML('beforeend', `<option value="${escapeAttr(student.id)}">${escapeHTML(student.nama_lengkap)}</option>`);
            });
            selectElement.disabled = false;
        } catch (err) { selectElement.innerHTML = '<option value="">Gagal</option>'; }
    }

    if (filterKelasRekap) {
        filterKelasRekap.addEventListener('change', (e) => e.target.value
            ? populateStudentsDropdown(e.target.value, filterSiswaRekap)
            : (filterSiswaRekap.innerHTML = '<option value="">-- Pilih Siswa --</option>', filterSiswaRekap.disabled = true));
    }

    if (btnLihatRekap && tbodyRekapNilai) {
        btnLihatRekap.addEventListener('click', async () => {
            const studentId = filterSiswaRekap?.value;
            if (!studentId) return window.showToast?.('Pilih siswa!', 'info');
            tbodyRekapNilai.innerHTML = '<tr><td colspan="6" style="text-align:center;">Memuat...</td></tr>';
            try {
                const { data, error } = await db.from('grades').select('*').eq('student_id', studentId);
                if (error) throw error;
                if (!data || data.length === 0) {
                    tbodyRekapNilai.innerHTML = '<tr><td colspan="6" style="text-align:center;">Belum ada data.</td></tr>';
                    return;
                }
                const mapelGroups = {};
                data.forEach(g => {
                    if (!mapelGroups[g.mata_pelajaran]) mapelGroups[g.mata_pelajaran] = { Tugas: '-', UH: '-', UTS: '-', UAS: '-' };
                    const j = (g.jenis_penilaian || '').toUpperCase();
                    if (j === 'TUGAS' || j === 'TP 1') mapelGroups[g.mata_pelajaran].Tugas = g.nilai;
                    else if (j === 'ULANGAN HARIAN' || j === 'UH' || j === 'TP 2') mapelGroups[g.mata_pelajaran].UH = g.nilai;
                    else if (j === 'UTS' || j === 'STS') mapelGroups[g.mata_pelajaran].UTS = g.nilai;
                    else if (j === 'UAS' || j === 'SAS') mapelGroups[g.mata_pelajaran].UAS = g.nilai;
                });
                tbodyRekapNilai.innerHTML = Object.entries(mapelGroups).map(([mapel, n]) => {
                    let total = 0, count = 0;
                    ['Tugas', 'UH', 'UTS', 'UAS'].forEach(k => { if (n[k] !== '-') { total += n[k]; count++; } });
                    const rata = count > 0 ? (total / count).toFixed(1) : '-';
                    return `<tr><td><strong>${escapeHTML(mapel)}</strong></td><td>${n.Tugas}</td><td>${n.UH}</td><td>${n.UTS}</td><td>${n.UAS}</td><td style="color:var(--primary);font-weight:bold;">${rata}</td></tr>`;
                }).join('');
            } catch (err) {
                tbodyRekapNilai.innerHTML = '<tr><td colspan="6" style="color:var(--danger);">Gagal</td></tr>';
            }
        });
    }
}

// =====================================================
// BAGIAN 2: RAPOR DIGITAL & MANUAL (SAMPUL, IDENTITAS, NILAI, PELENGKAP)
// =====================================================
function initRaporPart() {
    const raporSec = document.getElementById('rapor');
    if (!raporSec || raporSec.dataset.initialized === '1') return;
    raporSec.dataset.initialized = '1';

    const raporTahun = document.getElementById('rapor-tahun');
    const raporSemester = document.getElementById('rapor-semester');
    const raporKelas = document.getElementById('rapor-kelas');
    const raporSiswa = document.getElementById('rapor-siswa');
    const btnTampilkanRapor = document.getElementById('btn-tampilkan-rapor');
    const btnCetakRapor = document.getElementById('btn-cetak-rapor');
    const paperSelect = document.getElementById('rapor-paper-size');
    const tableModeSelect = document.getElementById('rapor-table-mode');
    const paperBadge = document.getElementById('rapor-paper-badge');
    const modeBadge = document.getElementById('rapor-mode-badge');
    const pageStyleEl = document.getElementById('rapor-dynamic-page-style');
    const raporContent = document.getElementById('rapor-content');
    const btnToggleManual = document.getElementById('btn-toggle-manual');
    const btnPresetAnnida = document.getElementById('btn-preset-annida');
    const btnSaveDraft = document.getElementById('btn-save-rapor-draft');
    const btnAddMapelRow = document.getElementById('btn-add-mapel-row');
    const btnAddEkskulRow = document.getElementById('btn-add-ekskul-row');
    const btnAddPrestasiRow = document.getElementById('btn-add-prestasi-row');

    const raporTbody = document.getElementById('rapor-tbody');
    const ekskulTbody = document.getElementById('rapor-ekskul-tbody');
    const prestasiTbody = document.getElementById('rapor-prestasi-tbody');

    const lblNama = document.getElementById('rapor-nama');
    const lblNis = document.getElementById('rapor-nis');
    const lblWali = document.getElementById('rapor-wali');
    const lblKelas = document.getElementById('rapor-kelas-lbl');
    const lblSemester = document.getElementById('rapor-semester-lbl');
    const lblTahun = document.getElementById('rapor-tahun-lbl');
    const lblDate = document.getElementById('rapor-date-lbl');
    const lblTtdWali = document.getElementById('rapor-ttd-wali');
    const lblTotalNilai = document.getElementById('rapor-total-nilai');

    const lblRata = document.getElementById('rapor-rata');
    const lblMax = document.getElementById('rapor-max');
    const lblMin = document.getElementById('rapor-min');
    const lblRank = document.getElementById('rapor-rank');
    const lblJmlMapel = document.getElementById('rapor-jml-mapel');
    const lblPredikatAkhir = document.getElementById('rapor-predikat-akhir');

    const lblHadir = document.getElementById('rapor-hadir');
    const lblSakit = document.getElementById('rapor-sakit');
    const lblIzin = document.getElementById('rapor-izin');
    const lblAlpha = document.getElementById('rapor-alpha');
    const lblJurnalCount = document.getElementById('rapor-jurnal-count');

    const btnTogglePanel = document.getElementById('btn-toggle-rapor-panel');
    const raporGrid = raporSec.querySelector('.aca-inline-102');
    if (btnTogglePanel && raporGrid) {
        btnTogglePanel.addEventListener('click', () => {
            const isWide = raporGrid.classList.toggle('is-wide-preview');
            document.body.classList.toggle('rapor-focus-mode', isWide);
            btnTogglePanel.innerHTML = isWide
                ? '<span class="material-symbols-outlined text-sm">left_panel_open</span><span>Tampilkan Sidebar &amp; Panel</span>'
                : '<span class="material-symbols-outlined text-sm">left_panel_close</span><span>Sembunyikan Sidebar &amp; Panel</span>';
        });
        window.addEventListener('hashchange', () => {
            if (window.location.hash !== '#rapor') {
                document.body.classList.remove('rapor-focus-mode');
            }
        });
    }

    let isManualMode = false;

    // Checklist bagian cetak
    const partToggles = [
        ['chk-part-sampul', 'rapor-part-sampul'],
        ['chk-part-identitas', 'rapor-part-identitas'],
        ['chk-part-nilai', 'rapor-part-nilai'],
        ['chk-part-pelengkap', 'rapor-part-pelengkap']
    ];
    partToggles.forEach(([chkId, partId]) => {
        const chk = document.getElementById(chkId);
        const part = document.getElementById(partId);
        if (!chk || !part) return;
        const sync = () => part.classList.toggle('is-hidden', !chk.checked);
        sync();
        chk.addEventListener('change', sync);
    });

    if (tableModeSelect && raporContent) {
        tableModeSelect.addEventListener('change', () => {
            raporContent.classList.toggle('is-compact-table', tableModeSelect.value === 'compact');
        });
    }

    const chkBgBekasi = document.getElementById('chk-bg-bekasi');
    if (chkBgBekasi && raporContent) {
        const syncBg = () => raporContent.classList.toggle('has-bekasi-bg', chkBgBekasi.checked);
        syncBg();
        chkBgBekasi.addEventListener('change', syncBg);
    }

    const applyPaperSize = (size) => {
        const paper = size === 'A4' ? 'A4' : 'F4';
        if (raporContent) raporContent.setAttribute('data-paper', paper);
        if (paperBadge) {
            paperBadge.textContent = paper === 'A4' ? 'Kertas: A4 (210 × 297 mm)' : 'Kertas: F4 (215 × 330 mm)';
        }
        if (pageStyleEl) {
            pageStyleEl.textContent = paper === 'A4'
                ? '@page { size: A4 portrait; margin: 0; }'
                : '@page { size: 215mm 330mm; margin: 0; }';
        }
        try { localStorage.setItem('smpannida_rapor_paper', paper); } catch (_) {}
    };

    const savedPaper = (() => { try { return localStorage.getItem('smpannida_rapor_paper') || 'F4'; } catch (_) { return 'F4'; } })();
    if (paperSelect) {
        paperSelect.value = savedPaper;
        applyPaperSize(savedPaper);
        paperSelect.addEventListener('change', (e) => applyPaperSize(e.target.value));
    }

    const formatterDate = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    const todayStr = `Bekasi, ${formatterDate.format(new Date())}`;
    if (lblDate && lblDate.textContent.trim() === 'Bekasi, -') lblDate.textContent = todayStr;
    const idTglCetak = document.getElementById('id-tgl-cetak');
    if (idTglCetak && idTglCetak.textContent.trim() === 'Bekasi, -') idTglCetak.textContent = todayStr;

    const syncEditableState = () => {
        if (!raporContent) return;
        raporContent.classList.toggle('is-manual', isManualMode);
        raporContent.querySelectorAll('.rapor-editable').forEach(el => {
            el.setAttribute('contenteditable', isManualMode ? 'true' : 'false');
        });
        if (btnToggleManual) {
            btnToggleManual.classList.toggle('is-active', isManualMode);
            btnToggleManual.innerHTML = isManualMode
                ? '<span class="material-symbols-outlined text-sm">check_circle</span><span>Selesai Edit Manual</span>'
                : '<span class="material-symbols-outlined text-sm">edit_document</span><span>Aktifkan Mode Edit Manual</span>';
        }
        if (modeBadge) {
            modeBadge.textContent = isManualMode ? 'Mode: Edit Manual Aktif' : 'Mode: Preview';
            modeBadge.style.background = isManualMode ? '#fef9c3' : '#f1f5f9';
            modeBadge.style.color = isManualMode ? '#854d0e' : '#334155';
        }
        if (btnAddMapelRow) btnAddMapelRow.style.display = isManualMode ? 'inline-flex' : 'none';
        if (btnAddEkskulRow) btnAddEkskulRow.style.display = isManualMode ? 'inline-flex' : 'none';
        if (btnAddPrestasiRow) btnAddPrestasiRow.style.display = isManualMode ? 'inline-flex' : 'none';
    };

    const renumberRows = (tbody) => {
        if (!tbody) return;
        Array.from(tbody.querySelectorAll('tr[data-row]')).forEach((tr, idx) => {
            const firstTd = tr.querySelector('td');
            if (firstTd) firstTd.textContent = String(idx + 1);
        });
    };

    const recalcRaporSummary = () => {
        if (!raporTbody) return;
        const rows = Array.from(raporTbody.querySelectorAll('tr[data-row="mapel"]'));
        if (rows.length === 0) {
            if (lblJmlMapel) lblJmlMapel.textContent = '0';
            if (lblTotalNilai) lblTotalNilai.textContent = '-';
            if (lblRata) lblRata.textContent = '-';
            if (lblMax) lblMax.textContent = '-';
            if (lblMin) lblMin.textContent = '-';
            if (lblPredikatAkhir) lblPredikatAkhir.textContent = '-';
            return;
        }
        let total = 0, count = 0, maxN = -Infinity, minN = Infinity;
        rows.forEach(tr => {
            const nilaiTd = tr.querySelector('[data-col="nilai"]');
            const predTd = tr.querySelector('[data-col="predikat"]');
            const raw = nilaiTd ? parseFloat(nilaiTd.textContent.replace(/[^\d.]/g, '')) : NaN;
            if (Number.isFinite(raw)) {
                const rounded = Math.max(0, Math.min(100, Math.round(raw)));
                total += rounded;
                count++;
                if (rounded > maxN) maxN = rounded;
                if (rounded < minN) minN = rounded;
                if (predTd) predTd.textContent = getPredikatInfo(rounded, 70).predikat;
            }
        });
        if (lblJmlMapel) lblJmlMapel.textContent = String(count);
        if (lblTotalNilai) lblTotalNilai.textContent = count > 0 ? String(total) : '-';
        if (count > 0) {
            const avg = Math.round(total / count);
            if (lblRata) lblRata.textContent = String(avg);
            if (lblMax) lblMax.textContent = String(maxN);
            if (lblMin) lblMin.textContent = String(minN);
            const p = getPredikatInfo(avg, 70).predikat;
            const labelMap = { A: 'A (Sangat Baik)', B: 'B (Baik)', C: 'C (Cukup)', D: 'D (Perlu Bimbingan)' };
            if (lblPredikatAkhir) lblPredikatAkhir.textContent = labelMap[p] || '-';
        }
    };

    const buildMapelRowHTML = (idx, mapel, nilai, predikat, deskripsi) => `
        <tr data-row="mapel">
            <td style="width:28px; text-align:center;">${idx}</td>
            <td class="rapor-editable" data-col="mapel">${escapeHTML(mapel)}</td>
            <td class="rapor-editable" data-col="nilai" style="text-align:center; font-weight:700;">${escapeHTML(String(nilai))}</td>
            <td class="rapor-editable col-kompetensi" data-col="deskripsi">${escapeHTML(deskripsi)}</td>
            <td class="rapor-manual-col"><button type="button" class="rapor-del-btn" data-del-row="mapel">&times;</button></td>
        </tr>
    `;

    const buildEkskulRowHTML = (idx, kegiatan, predikat, keterangan) => `
        <tr data-row="ekskul">
            <td style="text-align:center;">${idx}</td>
            <td class="rapor-editable">${escapeHTML(kegiatan)}</td>
            <td class="rapor-editable" style="text-align:center;">${escapeHTML(predikat)}</td>
            <td class="rapor-editable">${escapeHTML(keterangan)}</td>
            <td class="rapor-manual-col"><button type="button" class="rapor-del-btn" data-del-row="ekskul">&times;</button></td>
        </tr>
    `;

    const buildPrestasiRowHTML = (idx, jenis, ket) => `
        <tr data-row="prestasi">
            <td style="text-align:center;">${idx}</td>
            <td class="rapor-editable">${escapeHTML(jenis)}</td>
            <td class="rapor-editable">${escapeHTML(ket)}</td>
            <td class="rapor-manual-col"><button type="button" class="rapor-del-btn" data-del-row="prestasi">&times;</button></td>
        </tr>
    `;

    if (btnToggleManual) {
        btnToggleManual.addEventListener('click', () => {
            isManualMode = !isManualMode;
            syncEditableState();
            if (isManualMode && window.showToast) {
                window.showToast('Mode Edit Manual aktif. Klik teks kuning untuk mengedit langsung.', 'info');
            }
        });
    }

    if (btnPresetAnnida && raporTbody) {
        btnPresetAnnida.addEventListener('click', () => {
            const list = (Array.isArray(window.masterSubjects) && window.masterSubjects.length > 0)
                ? window.masterSubjects.map(s => s.nama_mapel)
                : PRESET_MAPEL_ANNIDA;
            raporTbody.innerHTML = list.map((m, i) => {
                const info = getPredikatInfo(85, 70);
                return buildMapelRowHTML(i + 1, m, 85, info.predikat, info.deskripsi);
            }).join('');
            isManualMode = true;
            syncEditableState();
            recalcRaporSummary();
            if (window.showToast) window.showToast('Daftar mapel sekolah dimuat. Silakan ubah nilai sesuai siswa.', 'success');
        });
    }

    if (btnAddMapelRow && raporTbody) {
        btnAddMapelRow.addEventListener('click', () => {
            const placeholderRow = raporTbody.querySelector('tr:not([data-row="mapel"])');
            if (placeholderRow) placeholderRow.remove();
            const nextIdx = raporTbody.querySelectorAll('tr[data-row="mapel"]').length + 1;
            const info = getPredikatInfo(80, 70);
            raporTbody.insertAdjacentHTML('beforeend', buildMapelRowHTML(nextIdx, 'Mata Pelajaran Baru', 80, info.predikat, info.deskripsi));
            syncEditableState();
            recalcRaporSummary();
        });
    }

    if (btnAddEkskulRow && ekskulTbody) {
        btnAddEkskulRow.addEventListener('click', () => {
            const nextIdx = ekskulTbody.querySelectorAll('tr').length + 1;
            ekskulTbody.insertAdjacentHTML('beforeend', buildEkskulRowHTML(nextIdx, 'Hadroh / Panahan', 'Baik', 'Aktif mengikuti latihan rutin.'));
            syncEditableState();
        });
    }

    if (btnAddPrestasiRow && prestasiTbody) {
        btnAddPrestasiRow.addEventListener('click', () => {
            const nextIdx = prestasiTbody.querySelectorAll('tr').length + 1;
            prestasiTbody.insertAdjacentHTML('beforeend', buildPrestasiRowHTML(nextIdx, 'Juara Lomba', 'Tingkat Kecamatan / Kabupaten'));
            syncEditableState();
        });
    }

    if (btnSaveDraft) {
        btnSaveDraft.addEventListener('click', () => {
            const sid = raporSiswa?.value || 'manual';
            const draft = {
                kokurikuler: document.getElementById('rapor-kokurikuler')?.textContent || '',
                catatan: document.getElementById('rapor-catatan-wali')?.textContent || '',
                tanggapan: document.getElementById('rapor-tanggapan-ortu')?.textContent || ''
            };
            writeJsonLS(`smpannida_rapor_draft_${sid}`, draft);
            if (window.showToast) window.showToast('Draft catatan rapor disimpan di browser.', 'success');
        });
    }

    if (raporContent) {
        raporContent.addEventListener('click', (e) => {
            const delBtn = e.target.closest('[data-del-row]');
            if (!delBtn) return;
            const tr = delBtn.closest('tr');
            const tbody = tr ? tr.parentElement : null;
            if (tr) tr.remove();
            if (tbody) renumberRows(tbody);
            recalcRaporSummary();
        });
        raporContent.addEventListener('input', (e) => {
            if (e.target && e.target.getAttribute('data-col') === 'nilai') recalcRaporSummary();
        });
    }

    async function populateRaporStudents(kelas) {
        raporSiswa.innerHTML = '<option value="">Memuat...</option>';
        raporSiswa.disabled = true;
        try {
            const { data, error } = await db.from('students').select('id, nama_lengkap').eq('kelas', kelas).order('nama_lengkap');
            if (error) throw error;
            raporSiswa.innerHTML = '<option value="">-- Pilih Siswa --</option>';
            (data || []).forEach(s => {
                raporSiswa.insertAdjacentHTML('beforeend', `<option value="${escapeAttr(s.id)}">${escapeHTML(s.nama_lengkap)}</option>`);
            });
            raporSiswa.disabled = false;
        } catch (err) { raporSiswa.innerHTML = '<option value="">Gagal</option>'; }
    }

    if (raporKelas) {
        raporKelas.addEventListener('change', (e) => {
            if (e.target.value) populateRaporStudents(e.target.value);
            else { raporSiswa.innerHTML = '<option value="">-- Pilih Siswa --</option>'; raporSiswa.disabled = true; }
        });
    }

    // Ensure dropdowns are populated even if user lands directly on #rapor
    (async () => {
        try {
            if (raporTahun && raporTahun.options.length <= 1) {
                const { data: yrs } = await db.from('academic_years').select('tahun_ajaran, semester, aktif').order('tahun_ajaran', { ascending: false });
                if (yrs && yrs.length > 0) {
                    const seen = new Set();
                    yrs.forEach(y => {
                        if (!seen.has(y.tahun_ajaran)) {
                            seen.add(y.tahun_ajaran);
                            raporTahun.insertAdjacentHTML('beforeend', `<option value="${escapeAttr(y.tahun_ajaran)}">${escapeHTML(y.tahun_ajaran)}</option>`);
                        }
                    });
                    const active = yrs.find(y => y.aktif) || yrs[0];
                    if (!raporTahun.value && active) raporTahun.value = active.tahun_ajaran;
                    if (raporSemester && raporSemester.options.length <= 1) {
                        raporSemester.insertAdjacentHTML('beforeend', '<option value="Ganjil">Ganjil</option><option value="Genap">Genap</option>');
                        if (!raporSemester.value && active?.semester) raporSemester.value = active.semester;
                    }
                }
            }
            if (raporKelas && raporKelas.options.length <= 1) {
                const { data: cls } = await db.from('classes').select('nama_kelas').order('nama_kelas');
                if (cls && cls.length > 0) {
                    cls.forEach(c => {
                        raporKelas.insertAdjacentHTML('beforeend', `<option value="${escapeAttr(c.nama_kelas)}">${escapeHTML(c.nama_kelas)}</option>`);
                    });
                }
            }
        } catch (_) {}
    })();

    if (btnTampilkanRapor) {
        btnTampilkanRapor.addEventListener('click', async () => {
            const tahun = (raporTahun?.value || window.activeTahunAjaran || '2026/2027').trim();
            const semester = (raporSemester?.value || window.activeSemester || 'Ganjil').trim();
            const kelas = raporKelas?.value;
            const studentId = raporSiswa?.value;

            if (!kelas || !studentId) {
                if (window.showToast) window.showToast('Pilih kelas dan siswa terlebih dahulu.', 'warning');
                return;
            }

            btnTampilkanRapor.disabled = true;
            btnTampilkanRapor.textContent = 'Memuat...';
            raporTbody.innerHTML = '<tr><td colspan="4" style="text-align:center;">Memuat data nilai...</td></tr>';

            try {
                const yearStr = tahun.split('/')[0] || String(new Date().getFullYear());
                const yearVariants = Array.from(new Set([yearStr, tahun].filter(Boolean)));
                const startDate = semester === 'Ganjil' ? `${yearStr}-07-01` : `${parseInt(yearStr, 10) + 1}-01-01`;
                const endDate = semester === 'Ganjil' ? `${yearStr}-12-31` : `${parseInt(yearStr, 10) + 1}-06-30`;

                const [resStudents, resRanking, resStudentGrades, resAttendance, resJournals, resClass] = await Promise.all([
                    db.from('students').select('*').eq('kelas', kelas),
                    db.rpc('get_class_ranking', { p_kelas: kelas, p_tahun_ajaran: yearStr, p_semester: semester }),
                    db.from('grades').select('student_id, mata_pelajaran, jenis_penilaian, nilai, capaian_kompetensi').eq('student_id', studentId).eq('semester', semester).in('tahun_ajaran', yearVariants),
                    db.from('attendance_students').select('status').eq('student_id', studentId).gte('attendance_date', startDate).lte('attendance_date', endDate),
                    db.from('teacher_journals').select('id, classes!inner(nama_kelas)', { count: 'exact', head: true }).eq('classes.nama_kelas', kelas).gte('date', startDate).lte('date', endDate),
                    db.from('classes').select('nama_kelas, teachers(nama)').eq('nama_kelas', kelas).maybeSingle()
                ]);

                if (resStudents.error) throw resStudents.error;
                if (resRanking.error) throw resRanking.error;
                if (resStudentGrades.error) throw resStudentGrades.error;
                if (resAttendance.error) throw resAttendance.error;
                if (resJournals.error) throw resJournals.error;

                const student = (resStudents.data || []).find(s => s.id === studentId);
                if (!student) throw new Error('Siswa tidak ditemukan dalam kelas.');

                const rankingData = resRanking.data || [];
                const studentRankData = rankingData.find(r => r.student_id === studentId);
                const currentRank = studentRankData ? parseInt(studentRankData.rank, 10) : '-';
                const totalStudentsWithGrades = rankingData.filter(r => parseFloat(r.avg_nilai) > 0).length;

                const mapelMap = {};
                (resStudentGrades.data || []).forEach(g => {
                    if (!mapelMap[g.mata_pelajaran]) mapelMap[g.mata_pelajaran] = { total: 0, count: 0, capaian: '', nilaiAkhir: null };
                    if (g.jenis_penilaian === 'Nilai Akhir') {
                        mapelMap[g.mata_pelajaran].nilaiAkhir = g.nilai;
                    }
                    mapelMap[g.mata_pelajaran].total += g.nilai;
                    mapelMap[g.mata_pelajaran].count++;
                    if (g.capaian_kompetensi) mapelMap[g.mata_pelajaran].capaian = g.capaian_kompetensi;
                });

                raporTbody.innerHTML = '';
                if (Object.keys(mapelMap).length === 0) {
                    raporTbody.innerHTML = '<tr><td colspan="4" style="text-align:center;">Belum ada nilai di semester ini. Gunakan "Mode Edit Manual" atau "Isi Preset Mapel SMP Annida".</td></tr>';
                    if (lblRank) lblRank.textContent = '-';
                } else {
                    let rowIdx = 1;
                    for (const [mapel, stats] of Object.entries(mapelMap).sort((a, b) => a[0].localeCompare(b[0]))) {
                        const avgMapel = stats.nilaiAkhir !== null ? stats.nilaiAkhir : Math.round(stats.total / stats.count);
                        const info = getPredikatInfo(avgMapel, 70);
                        const customDescs = readJsonLS(getDescStorageKey(kelas, mapel), {});
                        const deskripsi = stats.capaian || customDescs[studentId] || info.deskripsi;
                        raporTbody.insertAdjacentHTML('beforeend', buildMapelRowHTML(rowIdx++, mapel, avgMapel, info.predikat, deskripsi));
                    }
                    if (lblRank) {
                        lblRank.textContent = (currentRank !== '-' && totalStudentsWithGrades > 0)
                            ? `${currentRank} dari ${totalStudentsWithGrades}`
                            : '-';
                    }
                }
                recalcRaporSummary();
                syncEditableState();

                let h = 0, i = 0, s = 0, a = 0;
                (resAttendance.data || []).forEach(att => {
                    if (att.status === 'Hadir') h++;
                    else if (att.status === 'Izin') i++;
                    else if (att.status === 'Sakit') s++;
                    else if (att.status === 'Alpha') a++;
                });
                const hasOfficialRaporAbsen =
                    student.rapor_izin !== null && student.rapor_izin !== undefined ||
                    student.rapor_sakit !== null && student.rapor_sakit !== undefined ||
                    student.rapor_alpha !== null && student.rapor_alpha !== undefined;
                if (hasOfficialRaporAbsen) {
                    i = Number(student.rapor_izin) || 0;
                    s = Number(student.rapor_sakit) || 0;
                    a = Number(student.rapor_alpha) || 0;
                }
                i = Math.min(i, 3);
                s = Math.min(s, 3);
                a = Math.min(a, 3);
                if (lblHadir) lblHadir.textContent = String(h);
                if (lblIzin) lblIzin.textContent = String(i);
                if (lblSakit) lblSakit.textContent = String(s);
                if (lblAlpha) lblAlpha.textContent = String(a);
                if (lblJurnalCount) lblJurnalCount.textContent = String(resJournals.count || 0);

                // Populate Identitas & Sampul
                const setText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val || '-'; };
                const fmtTglID = (raw) => {
                    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(raw || '').trim());
                    if (!m) return raw || '';
                    const bulan = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
                    return `${m[3]} ${bulan[parseInt(m[2], 10) - 1] || m[2]} ${m[1]}`;
                };
                const nisCombo = [student.nis, student.nisn].filter(Boolean).join(' / ') || '-';
                setText('rapor-nama', student.nama_lengkap);
                setText('rapor-nis', nisCombo);
                setText('rapor-kelas-lbl', kelas);
                setText('rapor-semester-lbl', semester);
                setText('rapor-tahun-lbl', tahun);

                setText('sampul-nama', student.nama_lengkap);
                setText('sampul-nis', nisCombo);
                setText('sampul-kelas', `${kelas} / Fase D`);

                setText('id-nama', student.nama_lengkap);
                setText('id-nis', student.nis || '-');
                setText('id-nisn', student.nisn || '-');
                setText('id-ttl', [student.tempat_lahir, fmtTglID(student.tanggal_lahir)].filter(Boolean).join(', ') || '-');
                setText('id-jk', student.jenis_kelamin === 'L' ? 'Laki-laki' : student.jenis_kelamin === 'P' ? 'Perempuan' : (student.jenis_kelamin || '-'));
                setText('id-alamat', student.alamat || '-');
                setText('id-hp', student.no_hp_orang_tua || student.no_hp || '-');
                setText('id-sekolah-asal', student.sekolah_asal || '-');
                setText('id-ayah', student.nama_orang_tua || '-');
                setText('id-ibu', student.nama_ibu || '-');
                setText('id-alamat-ortu', student.alamat || '-');
                setText('id-kerja-ayah', student.pekerjaan_ayah || '-');
                setText('id-kerja-ibu', student.pekerjaan_ibu || '-');

                const waliName = resClass.data?.teachers?.nama || 'Belum Diatur';
                if (lblWali) lblWali.textContent = waliName;
                if (lblTtdWali) lblTtdWali.textContent = `( ${waliName} )`;
                if (lblDate && (!lblDate.textContent.trim() || lblDate.textContent.trim() === 'Bekasi, -')) lblDate.textContent = todayStr;

                const catatanWaliEl = document.getElementById('rapor-catatan-wali');
                if (catatanWaliEl) catatanWaliEl.textContent = student.catatan_wali_kelas || '';

                // Restore local draft if any
                const draft = readJsonLS(`smpannida_rapor_draft_${studentId}`, null);
                if (draft) {
                    if (draft.kokurikuler) setText('rapor-kokurikuler', draft.kokurikuler);
                    if (draft.catatan) setText('rapor-catatan-wali', draft.catatan);
                    if (draft.tanggapan) setText('rapor-tanggapan-ortu', draft.tanggapan);
                }

                if (window.showToast) window.showToast('Rapor berhasil dimuat. Anda bisa langsung cetak atau aktifkan Mode Edit Manual.', 'success');
            } catch (err) {
                console.error(err);
                raporTbody.innerHTML = '<tr><td colspan="5" style="color:var(--danger); text-align:center;">Gagal memuat rapor dari database. Anda tetap dapat menggunakan Mode Edit Manual.</td></tr>';
            } finally {
                btnTampilkanRapor.disabled = false;
                btnTampilkanRapor.textContent = 'Tarik dari Database';
            }
        });
    }

    if (btnCetakRapor) {
        btnCetakRapor.addEventListener('click', () => window.print());
    }
}

document.addEventListener('DOMContentLoaded', initNilaiSection);
window.addEventListener('sectionLoaded', (e) => {
    if (e.detail && (e.detail.id === 'nilai' || e.detail.id === 'rapor')) {
        initNilaiSection();
    }
});
if (document.getElementById('nilai') || document.getElementById('rapor')) {
    initNilaiSection();
}

window.loadGrades = initNilaiSection;
export { initNilaiSection, calcNilaiAkhir, generateAutoDeskripsi, getPredikatInfo };
