import { authState } from './authState.js';
import supabaseClient from '../core/supabase.js';
import { escapeHTML } from '../core/utils.js';
const db = supabaseClient;

let isNilaiTabInitialized = false;
let isRaporTabInitialized = false;

function normalizeTahunAjaran(val) {
    const raw = String(val || '').trim();
    if (!raw) return String(new Date().getFullYear());
    return raw.split('/')[0].trim();
}

function tahunAjaranVariants(val) {
    const raw = String(val || '').trim();
    const shortYear = normalizeTahunAjaran(raw);
    const set = new Set([shortYear]);
    if (raw) set.add(raw);
    const num = parseInt(shortYear, 10);
    if (Number.isFinite(num)) set.add(`${num}/${num + 1}`);
    return Array.from(set);
}

async function populateStudentsDropdown(kelas, selectElement) {
    if (!selectElement) return;
    selectElement.innerHTML = '<option value="">Memuat...</option>';
    selectElement.disabled = true;
    try {
        const { data, error } = await db.from('students').select('id, nama_lengkap').eq('kelas', kelas).order('nama_lengkap');
        if (error) throw error;
        selectElement.innerHTML = '<option value="">-- Pilih Siswa --</option>';
        (data || []).forEach(student => {
            selectElement.insertAdjacentHTML('beforeend', `<option value="${student.id}">${escapeHTML(student.nama_lengkap)}</option>`);
        });
        selectElement.disabled = false;
    } catch (_) {
        selectElement.innerHTML = '<option value="">Gagal</option>';
    }
}

const DEFAULT_MAPEL_LIST = [
    'Pendidikan Agama Islam & Budi Pekerti',
    'Pendidikan Pancasila',
    'Bahasa Indonesia',
    'Matematika',
    'Ilmu Pengetahuan Alam (IPA)',
    'Ilmu Pengetahuan Sosial (IPS)',
    'Bahasa Inggris',
    'PJOK',
    'Informatika',
    'Tahfidz Al-Qur\'an',
    'Bahasa Arab'
];

async function populateAcademicDropdowns({ kelasSelects = [], mapelSelects = [], tahunSelects = [], semesterSelects = [] }) {
    // 1. Tahun Ajaran & Semester defaults (never empty)
    const defaultYears = ['2025/2026', '2026/2027', '2027/2028'];
    tahunSelects.filter(Boolean).forEach((sel) => {
        if (sel.options.length <= 1) {
            defaultYears.forEach((y) => {
                sel.insertAdjacentHTML('beforeend', `<option value="${y}">${y}</option>`);
            });
            sel.value = window.activeTahunAjaran && defaultYears.includes(window.activeTahunAjaran) ? window.activeTahunAjaran : '2026/2027';
        }
    });
    semesterSelects.filter(Boolean).forEach((sel) => {
        if (sel.options.length <= 1) {
            sel.insertAdjacentHTML('beforeend', '<option value="Ganjil">Ganjil</option><option value="Genap">Genap</option>');
            sel.value = window.activeSemester || 'Ganjil';
        }
    });

    // 2. Kelas dari tabel classes (fallback ke distinct students.kelas jika classes kosong)
    const needKelas = kelasSelects.filter(s => s && s.options.length <= 1);
    if (needKelas.length > 0) {
        let kelasList = [];
        try {
            const { data: cls } = await db.from('classes').select('nama_kelas').order('nama_kelas');
            kelasList = (cls || []).map(c => c.nama_kelas).filter(Boolean);
        } catch (_) {}
        if (kelasList.length === 0) {
            try {
                const { data: sts } = await db.from('students').select('kelas');
                kelasList = Array.from(new Set((sts || []).map(s => s.kelas).filter(Boolean))).sort();
            } catch (_) {}
        }
        needKelas.forEach((sel) => {
            kelasList.forEach((k) => {
                sel.insertAdjacentHTML('beforeend', `<option value="${escapeHTML(k)}">${escapeHTML(k)}</option>`);
            });
        });
    }

    // 3. Mapel dari tabel subjects (fallback ke DEFAULT_MAPEL_LIST jika subjects kosong)
    const needMapel = mapelSelects.filter(s => s && s.options.length <= 1);
    if (needMapel.length > 0) {
        let mapelList = [];
        try {
            const { data: subjs } = await db.from('subjects').select('nama_mapel').order('nama_mapel');
            mapelList = (subjs || []).map(m => m.nama_mapel).filter(Boolean);
        } catch (_) {}
        if (mapelList.length === 0) mapelList = DEFAULT_MAPEL_LIST;
        needMapel.forEach((sel) => {
            mapelList.forEach((m) => {
                sel.insertAdjacentHTML('beforeend', `<option value="${escapeHTML(m)}">${escapeHTML(m)}</option>`);
            });
        });
    }
}

function initNilaiTab() {
    const nilaiSec = document.getElementById('nilai');
    if (!nilaiSec || isNilaiTabInitialized) return;
    isNilaiTabInitialized = true;

    // 1. LEGER MASSAL 1 KELAS
    const legerTahun = document.getElementById('leger-tahun-nilai');
    const legerSemester = document.getElementById('leger-semester-nilai');
    const legerKelas = document.getElementById('leger-kelas-nilai');
    const legerMapel = document.getElementById('leger-mapel-nilai');
    const btnMuatLeger = document.getElementById('btn-muat-leger');
    const btnSimpanLeger = document.getElementById('btn-simpan-leger');
    const statusLeger = document.getElementById('status-leger-nilai');
    const tbodyLeger = document.getElementById('tbody-leger-nilai');

    populateAcademicDropdowns({
        kelasSelects: [legerKelas, document.getElementById('select-kelas-nilai'), document.getElementById('filter-kelas-rekap')],
        mapelSelects: [legerMapel, document.getElementById('input-mapel-nilai')],
        tahunSelects: [legerTahun],
        semesterSelects: [legerSemester]
    });

    if (legerTahun && window.activeTahunAjaran) {
        const matchOpt = Array.from(legerTahun.options).find(o => o.value === window.activeTahunAjaran || o.value.startsWith(normalizeTahunAjaran(window.activeTahunAjaran)));
        if (matchOpt) legerTahun.value = matchOpt.value;
    }
    if (legerSemester && window.activeSemester) {
        legerSemester.value = window.activeSemester;
    }

    const recalcLegerRow = (tr) => {
        const inputs = Array.from(tr.querySelectorAll('input[data-jenis]'));
        let sum = 0, cnt = 0;
        inputs.forEach((inp) => {
            const v = parseFloat(inp.value);
            if (Number.isFinite(v)) { sum += v; cnt++; }
        });
        const avgCell = tr.querySelector('[data-leger-avg]');
        if (avgCell) avgCell.textContent = cnt > 0 ? String(Math.round(sum / cnt)) : '-';
    };

    if (tbodyLeger) {
        tbodyLeger.addEventListener('input', (e) => {
            if (e.target && e.target.matches('input[data-jenis]')) {
                const tr = e.target.closest('tr');
                if (tr) recalcLegerRow(tr);
            }
        });
    }

    if (btnMuatLeger && tbodyLeger) {
        btnMuatLeger.addEventListener('click', async () => {
            const kelas = legerKelas ? legerKelas.value : '';
            const mapel = legerMapel ? legerMapel.value : '';
            const semester = legerSemester ? legerSemester.value : 'Ganjil';
            const tahunVal = legerTahun ? legerTahun.value : (window.activeTahunAjaran || '');
            const tahunList = tahunAjaranVariants(tahunVal);

            if (!kelas || !mapel) {
                if (window.showToast) window.showToast('Pilih kelas dan mata pelajaran terlebih dahulu.', 'warning');
                return;
            }

            btnMuatLeger.disabled = true;
            if (btnSimpanLeger) btnSimpanLeger.disabled = true;
            if (statusLeger) { statusLeger.textContent = 'Memuat siswa & nilai...'; statusLeger.style.color = 'var(--text-muted)'; }
            tbodyLeger.innerHTML = '<tr><td colspan="7" style="text-align:center;">Memuat data kelas...</td></tr>';

            try {
                const { data: students, error: sErr } = await db
                    .from('students')
                    .select('id, nama_lengkap')
                    .eq('kelas', kelas)
                    .order('nama_lengkap');
                if (sErr) throw sErr;

                if (!students || students.length === 0) {
                    tbodyLeger.innerHTML = '<tr><td colspan="7" style="text-align:center;">Belum ada siswa di kelas ini.</td></tr>';
                    if (statusLeger) statusLeger.textContent = '';
                    return;
                }

                const studentIds = students.map(s => s.id);
                const { data: existingGrades, error: gErr } = await db
                    .from('grades')
                    .select('student_id, jenis_penilaian, nilai')
                    .in('student_id', studentIds)
                    .eq('mata_pelajaran', mapel)
                    .eq('semester', semester)
                    .in('tahun_ajaran', tahunList);
                if (gErr) throw gErr;

                const byStudent = {};
                (existingGrades || []).forEach((g) => {
                    if (!byStudent[g.student_id]) byStudent[g.student_id] = {};
                    byStudent[g.student_id][g.jenis_penilaian] = g.nilai;
                });

                tbodyLeger.innerHTML = students.map((st, idx) => {
                    const g = byStudent[st.id] || {};
                    const vTugas = g['Tugas'] ?? '';
                    const vUh = g['Ulangan Harian'] ?? '';
                    const vUts = g['UTS'] ?? '';
                    const vUas = g['UAS'] ?? '';
                    const nums = [vTugas, vUh, vUts, vUas].filter(v => v !== '' && Number.isFinite(Number(v))).map(Number);
                    const avg = nums.length ? Math.round(nums.reduce((a, b) => a + b, 0) / nums.length) : '-';
                    return `
                        <tr data-student-id="${escapeHTML(st.id)}">
                            <td style="text-align:center;">${idx + 1}</td>
                            <td><strong>${escapeHTML(st.nama_lengkap)}</strong></td>
                            <td><input type="number" min="0" max="100" class="input-control" data-jenis="Tugas" value="${escapeHTML(String(vTugas))}" style="width:78px; text-align:center; padding:4px 6px;"></td>
                            <td><input type="number" min="0" max="100" class="input-control" data-jenis="Ulangan Harian" value="${escapeHTML(String(vUh))}" style="width:78px; text-align:center; padding:4px 6px;"></td>
                            <td><input type="number" min="0" max="100" class="input-control" data-jenis="UTS" value="${escapeHTML(String(vUts))}" style="width:78px; text-align:center; padding:4px 6px;"></td>
                            <td><input type="number" min="0" max="100" class="input-control" data-jenis="UAS" value="${escapeHTML(String(vUas))}" style="width:78px; text-align:center; padding:4px 6px;"></td>
                            <td data-leger-avg style="text-align:center; font-weight:700; color:var(--primary);">${avg}</td>
                        </tr>
                    `;
                }).join('');

                if (btnSimpanLeger) btnSimpanLeger.disabled = false;
                if (statusLeger) {
                    statusLeger.textContent = `${students.length} siswa dimuat (${mapel} - ${semester} ${tahunVal}).`;
                    statusLeger.style.color = 'var(--success)';
                }
            } catch (err) {
                console.error(err);
                tbodyLeger.innerHTML = '<tr><td colspan="7" style="color:var(--danger); text-align:center;">Gagal memuat leger kelas.</td></tr>';
                if (statusLeger) { statusLeger.textContent = 'Gagal memuat data.'; statusLeger.style.color = 'var(--danger)'; }
            } finally {
                btnMuatLeger.disabled = false;
            }
        });
    }

    if (btnSimpanLeger && tbodyLeger) {
        btnSimpanLeger.addEventListener('click', async () => {
            const mapel = legerMapel ? legerMapel.value : '';
            const semester = legerSemester ? legerSemester.value : 'Ganjil';
            const tahunVal = legerTahun ? legerTahun.value : (window.activeTahunAjaran || '');
            const yearStr = normalizeTahunAjaran(tahunVal);
            const tahunList = tahunAjaranVariants(tahunVal);
            const rows = Array.from(tbodyLeger.querySelectorAll('tr[data-student-id]'));

            if (!mapel || rows.length === 0) return;

            btnSimpanLeger.disabled = true;
            if (statusLeger) { statusLeger.textContent = 'Menyimpan semua nilai kelas...'; statusLeger.style.color = 'var(--text-muted)'; }

            try {
                const studentIds = rows.map(r => r.getAttribute('data-student-id'));
                const recordsToInsert = [];

                rows.forEach((tr) => {
                    const studentId = tr.getAttribute('data-student-id');
                    tr.querySelectorAll('input[data-jenis]').forEach((inp) => {
                        const raw = inp.value.trim();
                        if (raw === '') return;
                        const num = Math.max(0, Math.min(100, Math.round(parseFloat(raw))));
                        if (!Number.isFinite(num)) return;
                        recordsToInsert.push({
                            student_id: studentId,
                            mata_pelajaran: mapel,
                            jenis_penilaian: inp.getAttribute('data-jenis'),
                            nilai: num,
                            semester,
                            tahun_ajaran: yearStr
                        });
                    });
                });

                // Hapus nilai lama mapel+semester+tahun ini agar tidak duplikat saat update
                const { error: delErr } = await db
                    .from('grades')
                    .delete()
                    .in('student_id', studentIds)
                    .eq('mata_pelajaran', mapel)
                    .eq('semester', semester)
                    .in('tahun_ajaran', tahunList);
                if (delErr) throw delErr;

                if (recordsToInsert.length > 0) {
                    const { error: insErr } = await db.from('grades').insert(recordsToInsert);
                    if (insErr) throw insErr;
                }

                if (statusLeger) {
                    statusLeger.textContent = `Berhasil menyimpan ${recordsToInsert.length} entri nilai ke database (siap ditarik di Rapor).`;
                    statusLeger.style.color = 'var(--success)';
                }
                if (window.showToast) window.showToast(`Leger ${mapel} berhasil disimpan!`, 'success');
            } catch (err) {
                console.error(err);
                if (statusLeger) { statusLeger.textContent = 'Gagal menyimpan leger kelas.'; statusLeger.style.color = 'var(--danger)'; }
                if (window.showToast) window.showToast('Gagal menyimpan leger kelas.', 'error');
            } finally {
                btnSimpanLeger.disabled = false;
            }
        });
    }

    // 2. INPUT SATUAN & REKAP SISWA
    const selectKelasNilai = document.getElementById('select-kelas-nilai');
    const selectSiswaNilai = document.getElementById('select-siswa-nilai');
    const btnSimpanNilai = document.getElementById('btn-simpan-nilai');
    const statusSimpanNilai = document.getElementById('status-simpan-nilai');
    const filterKelasRekap = document.getElementById('filter-kelas-rekap');
    const filterSiswaRekap = document.getElementById('filter-siswa-rekap');
    const btnLihatRekap = document.getElementById('btn-lihat-rekap');
    const tbodyRekapNilai = document.getElementById('tbody-rekap-nilai');

    if (selectKelasNilai) selectKelasNilai.addEventListener('change', (e) => e.target.value ? populateStudentsDropdown(e.target.value, selectSiswaNilai) : (selectSiswaNilai.innerHTML = '<option value="">-- Pilih Siswa --</option>', selectSiswaNilai.disabled = true));
    if (filterKelasRekap) filterKelasRekap.addEventListener('change', (e) => e.target.value ? populateStudentsDropdown(e.target.value, filterSiswaRekap) : (filterSiswaRekap.innerHTML = '<option value="">-- Pilih Siswa --</option>', filterSiswaRekap.disabled = true));

    if (btnSimpanNilai) {
        btnSimpanNilai.addEventListener('click', async () => {
            const studentId = selectSiswaNilai.value;
            const mapel = document.getElementById('input-mapel-nilai').value.trim();
            const jenis = document.getElementById('select-jenis-nilai').value;
            const nilai = document.getElementById('input-angka-nilai').value;
            if (!studentId || !mapel || !nilai) {
                statusSimpanNilai.textContent = 'Mohon lengkapi semua data.';
                statusSimpanNilai.style.color = 'var(--danger)';
                return;
            }
            btnSimpanNilai.disabled = true;
            statusSimpanNilai.textContent = 'Menyimpan...';
            statusSimpanNilai.style.color = 'var(--text-muted)';
            try {
                const actSmt = (legerSemester && legerSemester.value) || window.activeSemester || 'Ganjil';
                const actThn = normalizeTahunAjaran((legerTahun && legerTahun.value) || window.activeTahunAjaran);
                const { error } = await db.from('grades').insert([{
                    student_id: studentId,
                    mata_pelajaran: mapel,
                    jenis_penilaian: jenis,
                    nilai: parseInt(nilai, 10),
                    semester: actSmt,
                    tahun_ajaran: actThn
                }]);
                if (error) throw error;
                statusSimpanNilai.textContent = 'Disimpan!';
                statusSimpanNilai.style.color = 'var(--success)';
                document.getElementById('input-angka-nilai').value = '';
            } catch (err) {
                statusSimpanNilai.textContent = 'Gagal.';
                statusSimpanNilai.style.color = 'var(--danger)';
            } finally {
                btnSimpanNilai.disabled = false;
            }
        });
    }

    if (btnLihatRekap) {
        btnLihatRekap.addEventListener('click', async () => {
            const studentId = filterSiswaRekap.value;
            if (!studentId) return window.showToast && window.showToast('Pilih siswa!', 'info');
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
                    const key = g.jenis_penilaian === 'Ulangan Harian' ? 'UH' : g.jenis_penilaian;
                    mapelGroups[g.mata_pelajaran][key] = g.nilai;
                });
                tbodyRekapNilai.innerHTML = '';
                for (const [mapel, n] of Object.entries(mapelGroups)) {
                    let total = 0, count = 0;
                    ['Tugas', 'UH', 'UTS', 'UAS'].forEach(k => { if (n[k] !== '-') { total += n[k]; count++; } });
                    const rata = count > 0 ? (total / count).toFixed(1) : '-';
                    tbodyRekapNilai.insertAdjacentHTML('beforeend', `<tr><td><strong>${escapeHTML(mapel)}</strong></td><td>${n.Tugas}</td><td>${n.UH}</td><td>${n.UTS}</td><td>${n.UAS}</td><td style="color:var(--primary);font-weight:bold;">${rata}</td></tr>`);
                }
            } catch (_) {
                tbodyRekapNilai.innerHTML = '<tr><td colspan="6" style="color:var(--danger);">Gagal</td></tr>';
            }
        });
    }
}

function initRaporTab() {
    const raporSec = document.getElementById('rapor');
    if (!raporSec || isRaporTabInitialized) return;
    isRaporTabInitialized = true;

    const raporTahun = document.getElementById('rapor-tahun');
    const raporSemester = document.getElementById('rapor-semester');
    const raporKelas = document.getElementById('rapor-kelas');
    const raporSiswa = document.getElementById('rapor-siswa');

    populateAcademicDropdowns({
        kelasSelects: [raporKelas],
        tahunSelects: [raporTahun],
        semesterSelects: [raporSemester]
    });
    const btnTampilkanRapor = document.getElementById('btn-tampilkan-rapor');
    const btnCetakRapor = document.getElementById('btn-cetak-rapor');
    const btnSimpanDraft = document.getElementById('btn-simpan-draft-rapor');
    const paperSelect = document.getElementById('rapor-paper-size');
    const paperBadge = document.getElementById('rapor-paper-badge');
    const modeBadge = document.getElementById('rapor-mode-badge');
    const pageStyleEl = document.getElementById('rapor-dynamic-page-style');
    const raporContent = document.getElementById('rapor-content');
    const btnToggleManual = document.getElementById('btn-toggle-manual');
    const btnPresetAnnida = document.getElementById('btn-preset-annida');
    const btnAddMapelRow = document.getElementById('btn-add-mapel-row');
    const btnAddEkskulRow = document.getElementById('btn-add-ekskul-row');

    const lblNama = document.getElementById('rapor-nama');
    const lblNis = document.getElementById('rapor-nis');
    const lblWali = document.getElementById('rapor-wali');
    const lblKelas = document.getElementById('rapor-kelas-lbl');
    const lblSemester = document.getElementById('rapor-semester-lbl');
    const lblTahun = document.getElementById('rapor-tahun-lbl');
    const lblDate = document.getElementById('rapor-date-lbl');
    const lblTtdWali = document.getElementById('rapor-ttd-wali');
    const lblTtdKepsek = document.getElementById('rapor-ttd-kepsek');
    const lblCatatanWali = document.getElementById('rapor-catatan-wali');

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

    const raporTbody = document.getElementById('rapor-tbody');
    const ekskulTbody = document.getElementById('rapor-ekskul-tbody');

    let isManualMode = false;

    const getPredikatInfo = (score) => {
        const n = Number(score);
        if (!Number.isFinite(n)) return { predikat: '-', deskripsi: '' };
        if (n >= 90) return { predikat: 'A', deskripsi: 'Menunjukkan penguasaan sangat baik pada seluruh capaian kompetensi semester ini.' };
        if (n >= 80) return { predikat: 'B', deskripsi: 'Menunjukkan penguasaan baik pada materi inti dan aktif dalam pembelajaran.' };
        if (n >= 70) return { predikat: 'C', deskripsi: 'Menunjukkan penguasaan cukup baik, perlu penguatan latihan pada beberapa materi.' };
        return { predikat: 'D', deskripsi: 'Memerlukan bimbingan lebih intensif untuk mencapai ketuntasan kompetensi.' };
    };

    const applyPaperSize = (size) => {
        const paper = size === 'A4' ? 'A4' : 'F4';
        if (raporContent) raporContent.setAttribute('data-paper', paper);
        if (paperBadge) {
            paperBadge.textContent = paper === 'A4'
                ? 'Kertas: A4 (210 × 297 mm)'
                : 'Kertas: F4 (215 × 330 mm)';
        }
        if (pageStyleEl) {
            pageStyleEl.textContent = paper === 'A4'
                ? '@page { size: A4 portrait; margin: 12mm 14mm 12mm 22mm; }'
                : '@page { size: 215mm 330mm; margin: 12mm 14mm 12mm 22mm; }';
        }
        try { localStorage.setItem('smpannida_rapor_paper', paper); } catch (_) {}
    };

    const savedPaper = (() => {
        try { return localStorage.getItem('smpannida_rapor_paper') || 'F4'; } catch (_) { return 'F4'; }
    })();
    if (paperSelect) {
        paperSelect.value = savedPaper;
        applyPaperSize(savedPaper);
        paperSelect.addEventListener('change', (e) => applyPaperSize(e.target.value));
    }

    const formatterDate = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    if (lblDate && lblDate.textContent.trim() === 'Bekasi, -') {
        lblDate.textContent = `Bekasi, ${formatterDate.format(new Date())}`;
    }

    const syncEditableState = () => {
        if (!raporContent) return;
        raporContent.classList.toggle('is-manual', isManualMode);
        raporContent.querySelectorAll('.rapor-editable').forEach((el) => {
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
            if (lblRata) lblRata.textContent = '-';
            if (lblMax) lblMax.textContent = '-';
            if (lblMin) lblMin.textContent = '-';
            if (lblPredikatAkhir) lblPredikatAkhir.textContent = '-';
            return;
        }
        let total = 0, count = 0, maxN = -Infinity, minN = Infinity;
        rows.forEach((tr) => {
            const nilaiTd = tr.querySelector('[data-col="nilai"]');
            const predTd = tr.querySelector('[data-col="predikat"]');
            const raw = nilaiTd ? parseFloat(nilaiTd.textContent.replace(/[^\d.]/g, '')) : NaN;
            if (Number.isFinite(raw)) {
                const rounded = Math.max(0, Math.min(100, Math.round(raw)));
                total += rounded;
                count++;
                if (rounded > maxN) maxN = rounded;
                if (rounded < minN) minN = rounded;
                if (predTd) predTd.textContent = getPredikatInfo(rounded).predikat;
            }
        });
        if (lblJmlMapel) lblJmlMapel.textContent = String(count);
        if (count > 0) {
            const avg = Math.round(total / count);
            if (lblRata) lblRata.textContent = String(avg);
            if (lblMax) lblMax.textContent = String(maxN);
            if (lblMin) lblMin.textContent = String(minN);
            const p = getPredikatInfo(avg).predikat;
            const labelMap = { A: 'A (Sangat Baik)', B: 'B (Baik)', C: 'C (Cukup)', D: 'D (Perlu Bimbingan)' };
            if (lblPredikatAkhir) lblPredikatAkhir.textContent = labelMap[p] || '-';
        }
    };

    const buildMapelRowHTML = (idx, mapel, nilai, predikat, deskripsi) => `
        <tr data-row="mapel">
            <td style="text-align:center;">${idx}</td>
            <td class="rapor-editable" data-col="mapel">${escapeHTML(mapel)}</td>
            <td class="rapor-editable" data-col="nilai" style="text-align:center; font-weight:700;">${escapeHTML(String(nilai))}</td>
            <td data-col="predikat" style="text-align:center; font-weight:700;">${escapeHTML(predikat)}</td>
            <td class="rapor-editable" data-col="deskripsi">${escapeHTML(deskripsi)}</td>
            <td class="rapor-manual-col"><button type="button" class="rapor-del-btn" data-del-row="mapel">&times;</button></td>
        </tr>
    `;

    const buildEkskulRowHTML = (idx, kegiatan, predikat, keterangan) => `
        <tr data-row="ekskul">
            <td style="text-align:center;">${idx}</td>
            <td class="rapor-editable" data-col="kegiatan">${escapeHTML(kegiatan)}</td>
            <td class="rapor-editable" data-col="predikat" style="text-align:center;">${escapeHTML(predikat)}</td>
            <td class="rapor-editable" data-col="keterangan">${escapeHTML(keterangan)}</td>
            <td class="rapor-manual-col"><button type="button" class="rapor-del-btn" data-del-row="ekskul">&times;</button></td>
        </tr>
    `;

    const getDraftKey = () => {
        const yr = normalizeTahunAjaran(raporTahun ? raporTahun.value : '');
        const smt = (raporSemester && raporSemester.value) || 'Ganjil';
        const sid = (raporSiswa && raporSiswa.value) || 'manual';
        return `smpannida_rapor_draft:${yr}:${smt}:${sid}`;
    };

    const saveCurrentDraft = () => {
        try {
            const mapelRows = Array.from(raporTbody.querySelectorAll('tr[data-row="mapel"]')).map((tr) => ({
                mapel: tr.querySelector('[data-col="mapel"]')?.textContent.trim() || '',
                nilai: tr.querySelector('[data-col="nilai"]')?.textContent.trim() || '',
                predikat: tr.querySelector('[data-col="predikat"]')?.textContent.trim() || '-',
                deskripsi: tr.querySelector('[data-col="deskripsi"]')?.textContent.trim() || ''
            }));
            const ekskulRows = Array.from(ekskulTbody.querySelectorAll('tr')).map((tr) => {
                const tds = tr.querySelectorAll('td');
                return {
                    kegiatan: tds[1]?.textContent.trim() || '',
                    predikat: tds[2]?.textContent.trim() || '',
                    keterangan: tds[3]?.textContent.trim() || ''
                };
            }).filter(r => r.kegiatan);

            const payload = {
                nama: lblNama?.textContent || '-',
                nis: lblNis?.textContent || '-',
                wali: lblWali?.textContent || '-',
                kelas: lblKelas?.textContent || '-',
                semester: lblSemester?.textContent || '-',
                tahun: lblTahun?.textContent || '-',
                date: lblDate?.textContent || '',
                ttdWali: lblTtdWali?.textContent || '',
                ttdKepsek: lblTtdKepsek?.textContent || 'Muhammad Alwan, S.Pd.I',
                rank: lblRank?.textContent || '-',
                sakit: lblSakit?.textContent || '0',
                izin: lblIzin?.textContent || '0',
                alpha: lblAlpha?.textContent || '0',
                catatan: lblCatatanWali?.textContent || '',
                mapelRows,
                ekskulRows
            };
            localStorage.setItem(getDraftKey(), JSON.stringify(payload));
            if (window.showToast) window.showToast('Draft rapor siswa tersimpan.', 'success');
        } catch (err) {
            console.error(err);
            if (window.showToast) window.showToast('Gagal menyimpan draft lokal.', 'error');
        }
    };

    const loadDraftIfExists = () => {
        try {
            const raw = localStorage.getItem(getDraftKey());
            if (!raw) return false;
            const d = JSON.parse(raw);
            if (lblNama && d.nama) lblNama.textContent = d.nama;
            if (lblNis && d.nis) lblNis.textContent = d.nis;
            if (lblWali && d.wali) lblWali.textContent = d.wali;
            if (lblKelas && d.kelas) lblKelas.textContent = d.kelas;
            if (lblSemester && d.semester) lblSemester.textContent = d.semester;
            if (lblTahun && d.tahun) lblTahun.textContent = d.tahun;
            if (lblDate && d.date) lblDate.textContent = d.date;
            if (lblTtdWali && d.ttdWali) lblTtdWali.textContent = d.ttdWali;
            if (lblTtdKepsek && d.ttdKepsek) lblTtdKepsek.textContent = d.ttdKepsek;
            if (lblRank && d.rank) lblRank.textContent = d.rank;
            if (lblSakit && d.sakit != null) lblSakit.textContent = d.sakit;
            if (lblIzin && d.izin != null) lblIzin.textContent = d.izin;
            if (lblAlpha && d.alpha != null) lblAlpha.textContent = d.alpha;
            if (lblCatatanWali && d.catatan != null) lblCatatanWali.textContent = d.catatan;
            if (Array.isArray(d.mapelRows) && d.mapelRows.length > 0 && raporTbody) {
                raporTbody.innerHTML = d.mapelRows.map((r, i) => buildMapelRowHTML(i + 1, r.mapel, r.nilai, r.predikat, r.deskripsi)).join('');
            }
            if (Array.isArray(d.ekskulRows) && d.ekskulRows.length > 0 && ekskulTbody) {
                ekskulTbody.innerHTML = d.ekskulRows.map((r, i) => buildEkskulRowHTML(i + 1, r.kegiatan, r.predikat, r.keterangan)).join('');
            }
            recalcRaporSummary();
            syncEditableState();
            return true;
        } catch (_) {
            return false;
        }
    };

    const PRESET_MAPEL_ANNIDA = [
        'Pendidikan Agama Islam & Budi Pekerti',
        'Pendidikan Pancasila',
        'Bahasa Indonesia',
        'Matematika',
        'Ilmu Pengetahuan Alam (IPA)',
        'Ilmu Pengetahuan Sosial (IPS)',
        'Bahasa Inggris',
        'PJOK',
        'Informatika',
        'Tahfidz Al-Qur\'an',
        'Bahasa Arab'
    ];

    if (btnSimpanDraft) btnSimpanDraft.addEventListener('click', saveCurrentDraft);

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
            raporTbody.innerHTML = PRESET_MAPEL_ANNIDA.map((m, i) => {
                const info = getPredikatInfo(85);
                return buildMapelRowHTML(i + 1, m, 85, info.predikat, info.deskripsi);
            }).join('');
            isManualMode = true;
            syncEditableState();
            recalcRaporSummary();
            if (window.showToast) window.showToast('Preset mapel SMP Annida dimuat. Silakan ubah nilai sesuai siswa.', 'success');
        });
    }

    if (btnAddMapelRow && raporTbody) {
        btnAddMapelRow.addEventListener('click', () => {
            const placeholderRow = raporTbody.querySelector('tr:not([data-row="mapel"])');
            if (placeholderRow) placeholderRow.remove();
            const nextIdx = raporTbody.querySelectorAll('tr[data-row="mapel"]').length + 1;
            const info = getPredikatInfo(80);
            raporTbody.insertAdjacentHTML('beforeend', buildMapelRowHTML(nextIdx, 'Mata Pelajaran Baru', 80, info.predikat, info.deskripsi));
            syncEditableState();
            recalcRaporSummary();
        });
    }

    if (btnAddEkskulRow && ekskulTbody) {
        btnAddEkskulRow.addEventListener('click', () => {
            const nextIdx = ekskulTbody.querySelectorAll('tr').length + 1;
            ekskulTbody.insertAdjacentHTML('beforeend', buildEkskulRowHTML(nextIdx, 'Panahan / Ekskul', 'Baik', 'Aktif mengikuti latihan rutin.'));
            syncEditableState();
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
            if (e.target && e.target.getAttribute('data-col') === 'nilai') {
                recalcRaporSummary();
            }
        });
    }

    if (raporKelas) {
        raporKelas.addEventListener('change', (e) => {
            if (e.target.value) populateStudentsDropdown(e.target.value, raporSiswa);
            else { raporSiswa.innerHTML = '<option value="">-- Pilih Siswa --</option>'; raporSiswa.disabled = true; }
        });
    }

    if (raporSiswa) {
        raporSiswa.addEventListener('change', () => {
            if (raporSiswa.value && loadDraftIfExists() && window.showToast) {
                window.showToast('Draft rapor tersimpan untuk siswa ini dimuat otomatis.', 'info');
            }
        });
    }

    if (btnTampilkanRapor) {
        btnTampilkanRapor.addEventListener('click', async () => {
            const tahun = raporTahun.value;
            const semester = raporSemester.value;
            const kelas = raporKelas.value;
            const studentId = raporSiswa.value;

            if (!kelas || !studentId) {
                if (window.showToast) window.showToast('Pilih kelas dan siswa terlebih dahulu.', 'warning');
                return;
            }

            btnTampilkanRapor.disabled = true;
            btnTampilkanRapor.textContent = 'Memuat...';
            raporTbody.innerHTML = '<tr><td colspan="5" style="text-align:center;">Memuat data nilai...</td></tr>';

            try {
                const yearStr = normalizeTahunAjaran(tahun);
                const tahunList = tahunAjaranVariants(tahun);
                let startDate = '', endDate = '';
                if (semester === 'Ganjil') {
                    startDate = `${yearStr}-07-01`;
                    endDate = `${yearStr}-12-31`;
                } else {
                    startDate = `${parseInt(yearStr, 10) + 1}-01-01`;
                    endDate = `${parseInt(yearStr, 10) + 1}-06-30`;
                }

                const [resStudents, resRanking, resStudentGrades, resAttendance, resJournals, resClass] = await Promise.all([
                    db.from('students').select('id, nama_lengkap, nisn').eq('kelas', kelas),
                    db.rpc('get_class_ranking', { p_kelas: kelas, p_tahun_ajaran: yearStr, p_semester: semester }),
                    db.from('grades').select('student_id, mata_pelajaran, nilai').eq('student_id', studentId).eq('semester', semester).in('tahun_ajaran', tahunList),
                    db.from('attendance_students').select('status').eq('student_id', studentId).gte('attendance_date', startDate).lte('attendance_date', endDate),
                    db.from('teacher_journals').select('id, classes!inner(nama_kelas)', { count: 'exact', head: true }).eq('classes.nama_kelas', kelas).gte('date', startDate).lte('date', endDate),
                    db.from('classes').select('nama_kelas, teachers(nama)').eq('nama_kelas', kelas).single()
                ]);

                if (resStudents.error) throw resStudents.error;
                if (resRanking.error) throw resRanking.error;
                if (resStudentGrades.error) throw resStudentGrades.error;
                if (resAttendance.error) throw resAttendance.error;
                if (resJournals.error) throw resJournals.error;
                if (resClass.error && resClass.error.code !== 'PGRST116') throw resClass.error;

                const classStudents = resStudents.data;
                const student = classStudents.find(s => s.id === studentId);
                if (!student) throw new Error('Siswa tidak ditemukan dalam kelas.');

                const rankingData = resRanking.data || [];
                const studentRankData = rankingData.find(r => r.student_id === studentId);
                const currentRank = studentRankData ? parseInt(studentRankData.rank, 10) : '-';
                const totalStudentsWithGrades = rankingData.filter(r => parseFloat(r.avg_nilai) > 0).length;

                const studentGrades = resStudentGrades.data || [];
                const mapelMap = {};
                studentGrades.forEach(g => {
                    if (!mapelMap[g.mata_pelajaran]) mapelMap[g.mata_pelajaran] = { total: 0, count: 0 };
                    mapelMap[g.mata_pelajaran].total += g.nilai;
                    mapelMap[g.mata_pelajaran].count++;
                });

                raporTbody.innerHTML = '';

                if (Object.keys(mapelMap).length === 0) {
                    raporTbody.innerHTML = '<tr><td colspan="5" style="text-align:center;">Belum ada nilai di semester ini. Input di tab Nilai atau gunakan "Mode Edit Manual".</td></tr>';
                    lblRank.textContent = '-';
                } else {
                    let rowIdx = 1;
                    for (const [mapel, stats] of Object.entries(mapelMap)) {
                        const avgMapel = Math.round(stats.total / stats.count);
                        const info = getPredikatInfo(avgMapel);
                        raporTbody.insertAdjacentHTML('beforeend', buildMapelRowHTML(rowIdx++, mapel, avgMapel, info.predikat, info.deskripsi));
                    }
                    lblRank.textContent = (currentRank !== '-' && totalStudentsWithGrades > 0)
                        ? `${currentRank} dari ${totalStudentsWithGrades}`
                        : '-';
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
                lblHadir.textContent = String(h);
                lblIzin.textContent = String(i);
                lblSakit.textContent = String(s);
                lblAlpha.textContent = String(a);
                lblJurnalCount.textContent = String(resJournals.count || 0);

                lblNama.textContent = student.nama_lengkap;
                lblNis.textContent = student.nisn || '-';
                lblKelas.textContent = kelas;
                lblSemester.textContent = semester;
                lblTahun.textContent = tahun;

                let waliName = 'Belum Diatur';
                if (resClass.data && resClass.data.teachers && resClass.data.teachers.nama) {
                    waliName = resClass.data.teachers.nama;
                }
                lblWali.textContent = waliName;
                lblTtdWali.textContent = `( ${waliName} )`;
                lblDate.textContent = `Bekasi, ${formatterDate.format(new Date())}`;

                if (window.showToast) window.showToast('Rapor berhasil dimuat dari database.', 'success');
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
        btnCetakRapor.addEventListener('click', () => {
            window.print();
        });
    }
}

export function initNilaiSection() {
    initNilaiTab();
    initRaporTab();
}

document.addEventListener('DOMContentLoaded', initNilaiSection);
window.addEventListener('sectionLoaded', (e) => {
    if (e.detail && e.detail.id === 'nilai') {
        isNilaiTabInitialized = false;
        initNilaiTab();
    } else if (e.detail && e.detail.id === 'rapor') {
        isRaporTabInitialized = false;
        initRaporTab();
    }
});
if (document.getElementById('nilai') || document.getElementById('rapor')) {
    initNilaiSection();
}

window.loadGrades = initNilaiSection;
