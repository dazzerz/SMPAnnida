import { authState } from './authState.js';
import supabaseClient from '../core/supabase.js';
import { escapeHTML } from '../core/utils.js';
const db = supabaseClient;

let isNilaiSectionInitialized = false;

function initNilaiSection() {
    const nilaiSec = document.getElementById('nilai') || document.getElementById('rapor');
    if (!nilaiSec || isNilaiSectionInitialized) return;
    isNilaiSectionInitialized = true;

    const selectKelasNilai = document.getElementById('select-kelas-nilai');
    const selectSiswaNilai = document.getElementById('select-siswa-nilai');
    const btnSimpanNilai = document.getElementById('btn-simpan-nilai');
    const statusSimpanNilai = document.getElementById('status-simpan-nilai');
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
                selectElement.insertAdjacentHTML('beforeend', `<option value="${student.id}">${escapeHTML(student.nama_lengkap)}</option>`);
            });
            selectElement.disabled = false;
        } catch (err) { selectElement.innerHTML = '<option value="">Gagal</option>'; }
    }

    if(selectKelasNilai) selectKelasNilai.addEventListener('change', (e) => e.target.value ? populateStudentsDropdown(e.target.value, selectSiswaNilai) : (selectSiswaNilai.innerHTML = '<option value="">-- Pilih Siswa --</option>', selectSiswaNilai.disabled = true));
    if(filterKelasRekap) filterKelasRekap.addEventListener('change', (e) => e.target.value ? populateStudentsDropdown(e.target.value, filterSiswaRekap) : (filterSiswaRekap.innerHTML = '<option value="">-- Pilih Siswa --</option>', filterSiswaRekap.disabled = true));

    if(btnSimpanNilai) {
        btnSimpanNilai.addEventListener('click', async () => {
            const studentId = selectSiswaNilai.value, mapel = document.getElementById('input-mapel-nilai').value.trim(), jenis = document.getElementById('select-jenis-nilai').value, nilai = document.getElementById('input-angka-nilai').value;
            if (!studentId || !mapel || !nilai) return statusSimpanNilai.textContent = "Mohon lengkapi semua data.", statusSimpanNilai.style.color = "var(--danger)";
            btnSimpanNilai.disabled = true; statusSimpanNilai.textContent = "Menyimpan..."; statusSimpanNilai.style.color = "var(--text-muted)";
            try {
                const actSmt = window.activeSemester || 'Ganjil';
                const actThn = window.activeTahunAjaran || new Date().getFullYear().toString();
                const { error } = await db.from('grades').insert([{ student_id: studentId, mata_pelajaran: mapel, jenis_penilaian: jenis, nilai: parseInt(nilai), semester: actSmt, tahun_ajaran: actThn }]);
                if (error) throw error;
                statusSimpanNilai.textContent = "Disimpan!"; statusSimpanNilai.style.color = "var(--success)"; document.getElementById('input-angka-nilai').value = '';
            } catch (err) { statusSimpanNilai.textContent = "Gagal."; statusSimpanNilai.style.color = "var(--danger)"; } finally { btnSimpanNilai.disabled = false; }
        });
    }

    if(btnLihatRekap) {
        btnLihatRekap.addEventListener('click', async () => {
            const studentId = filterSiswaRekap.value;
            if (!studentId) return showToast("Pilih siswa!", 'info');
            tbodyRekapNilai.innerHTML = '<tr><td colspan="6" style="text-align:center;">Memuat...</td></tr>';
            try {
                const { data, error } = await db.from('grades').select('*').eq('student_id', studentId);
                if (error) throw error;
                if (data.length === 0) return tbodyRekapNilai.innerHTML = '<tr><td colspan="6" style="text-align:center;">Belum ada data.</td></tr>';
                const mapelGroups = {};
                data.forEach(g => {
                    if (!mapelGroups[g.mata_pelajaran]) mapelGroups[g.mata_pelajaran] = { Tugas: '-', UH: '-', UTS: '-', UAS: '-' };
                    let key = g.jenis_penilaian === 'Ulangan Harian' ? 'UH' : g.jenis_penilaian;
                    mapelGroups[g.mata_pelajaran][key] = g.nilai;
                });
                tbodyRekapNilai.innerHTML = '';
                for (const [mapel, n] of Object.entries(mapelGroups)) {
                    let total = 0, count = 0;
                    ['Tugas', 'UH', 'UTS', 'UAS'].forEach(k => { if (n[k] !== '-') total += n[k], count++; });
                    const rata = count > 0 ? (total / count).toFixed(1) : '-';
                    tbodyRekapNilai.insertAdjacentHTML('beforeend', `<tr><td><strong>${escapeHTML(mapel)}</strong></td><td>${n.Tugas}</td><td>${n.UH}</td><td>${n.UTS}</td><td>${n.UAS}</td><td style="color:var(--primary);font-weight:bold;">${rata}</td></tr>`);
                }
            } catch (err) { tbodyRekapNilai.innerHTML = '<tr><td colspan="6" style="color:var(--danger);">Gagal</td></tr>'; }
        });
    }

    // ==========================================
    // RAPOR DIGITAL & MANUAL LOGIC (F4 / A4)
    // ==========================================
    const raporTahun = document.getElementById('rapor-tahun');
    const raporSemester = document.getElementById('rapor-semester');
    const raporKelas = document.getElementById('rapor-kelas');
    const raporSiswa = document.getElementById('rapor-siswa');
    const btnTampilkanRapor = document.getElementById('btn-tampilkan-rapor');
    const btnCetakRapor = document.getElementById('btn-cetak-rapor');
    const paperSelect = document.getElementById('rapor-paper-size');
    const paperBadge = document.getElementById('rapor-paper-badge');
    const modeBadge = document.getElementById('rapor-mode-badge');
    const pageStyleEl = document.getElementById('rapor-dynamic-page-style');
    const raporContent = document.getElementById('rapor-content');
    const btnToggleManual = document.getElementById('btn-toggle-manual');
    const btnPresetAnnida = document.getElementById('btn-preset-annida');
    const btnAddMapelRow = document.getElementById('btn-add-mapel-row');
    const btnAddEkskulRow = document.getElementById('btn-add-ekskul-row');

    // Identitas
    const lblNama = document.getElementById('rapor-nama');
    const lblNis = document.getElementById('rapor-nis');
    const lblWali = document.getElementById('rapor-wali');
    const lblKelas = document.getElementById('rapor-kelas-lbl');
    const lblSemester = document.getElementById('rapor-semester-lbl');
    const lblTahun = document.getElementById('rapor-tahun-lbl');
    const lblDate = document.getElementById('rapor-date-lbl');
    const lblTtdWali = document.getElementById('rapor-ttd-wali');

    // Stats & Attendance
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
            <td class="rapor-editable">${escapeHTML(kegiatan)}</td>
            <td class="rapor-editable" style="text-align:center;">${escapeHTML(predikat)}</td>
            <td class="rapor-editable">${escapeHTML(keterangan)}</td>
            <td class="rapor-manual-col"><button type="button" class="rapor-del-btn" data-del-row="ekskul">&times;</button></td>
        </tr>
    `;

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
                const yearStr = tahun.split('/')[0];
                let startDate = '', endDate = '';
                if (semester === 'Ganjil') {
                    startDate = `${yearStr}-07-01`;
                    endDate = `${yearStr}-12-31`;
                } else {
                    startDate = `${parseInt(yearStr) + 1}-01-01`;
                    endDate = `${parseInt(yearStr) + 1}-06-30`;
                }

                const [resStudents, resRanking, resStudentGrades, resAttendance, resJournals, resClass] = await Promise.all([
                    db.from('students').select('id, nama_lengkap, nisn').eq('kelas', kelas),
                    db.rpc('get_class_ranking', { p_kelas: kelas, p_tahun_ajaran: yearStr, p_semester: semester }),
                    db.from('grades').select('student_id, mata_pelajaran, nilai').eq('student_id', studentId).eq('semester', semester).eq('tahun_ajaran', yearStr),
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
                const currentRank = studentRankData ? parseInt(studentRankData.rank) : '-';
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
                    raporTbody.innerHTML = '<tr><td colspan="5" style="text-align:center;">Belum ada nilai di semester ini. Gunakan "Mode Edit Manual" atau "Isi Preset Mapel SMP Annida".</td></tr>';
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
                resAttendance.data.forEach(att => {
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
        btnCetakRapor.addEventListener('click', () => {
            window.print();
        });
    }
}

// Listen for DOM, sectionLoaded, and hashchange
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
export { initNilaiSection };


