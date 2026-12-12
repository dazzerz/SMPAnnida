import supabaseClient from '../core/supabase.js';
import { showToast, escapeHTML, escapeAttr } from '../core/utils.js';

const db = supabaseClient;

let isMapelSectionInitialized = false;

export function buildSubjectsFromSchedules(schedules = [], existingSubjects = []) {
    const byKey = new Map();

    // Seed from existing subjects table
    (existingSubjects || []).forEach((s) => {
        const key = String(s.id || s.nama_mapel || '').toLowerCase();
        if (!key) return;
        byKey.set(key, {
            id: s.id || null,
            kode_mapel: s.kode_mapel || '-',
            nama_mapel: s.nama_mapel || '-',
            guru_id: s.guru_id || null,
            teacher_name: s.teachers?.nama || '',
            kkm: s.kkm ?? 75,
            jam_per_minggu: s.jam_per_minggu ?? 0,
            urutan: s.urutan ?? 99,
            aktif: s.aktif !== false,
            from_schedule: false,
        });
    });

    // Enrich & fill missing subjects from class_schedules
    (schedules || []).forEach((j) => {
        const subj = j.subjects || null;
        const nama = (subj?.nama_mapel || j.mata_pelajaran || j.subject_name || '').trim();
        const id = j.subject_id || subj?.id || null;
        const key = String(id || nama).toLowerCase();
        if (!key || !nama) return;

        const teacherName = j.teachers?.nama || '';
        const teacherId = j.teacher_id || null;

        if (!byKey.has(key)) {
            byKey.set(key, {
                id,
                kode_mapel: subj?.kode_mapel || nama.slice(0, 3).toUpperCase(),
                nama_mapel: nama,
                guru_id: teacherId,
                teacher_name: teacherName,
                kkm: subj?.kkm ?? 75,
                jam_per_minggu: subj?.jam_per_minggu || 1,
                urutan: subj?.urutan ?? 99,
                aktif: subj?.aktif !== false,
                from_schedule: true,
                _scheduleCount: 1,
            });
        } else {
            const cur = byKey.get(key);
            if (!cur.guru_id && teacherId) cur.guru_id = teacherId;
            if (!cur.teacher_name && teacherName) cur.teacher_name = teacherName;
            if (cur.from_schedule) {
                cur._scheduleCount = (cur._scheduleCount || 0) + 1;
                cur.jam_per_minggu = cur._scheduleCount;
            }
        }
    });

    return Array.from(byKey.values()).sort((a, b) => {
        const uDiff = (Number(a.urutan) || 99) - (Number(b.urutan) || 99);
        if (uDiff !== 0) return uDiff;
        return String(a.nama_mapel).localeCompare(String(b.nama_mapel), 'id');
    });
}

export function initMapelSection() {
    const mapelSection = document.getElementById('mata-pelajaran');
    if (!mapelSection || isMapelSectionInitialized) return;
    isMapelSectionInitialized = true;

    // Elements
    const tbodyMapel = document.getElementById('tbody-mapel');
    const btnAddMapel = document.getElementById('btn-add-mapel');
    const btnSyncJadwal = document.getElementById('btn-sync-mapel-jadwal');
    const modalMapel = document.getElementById('modal-mapel');
    const btnCloseModal = document.getElementById('btn-close-modal-mapel');
    const formMapel = document.getElementById('form-mapel');
    const modalTitle = document.getElementById('modal-mapel-title');

    // Filters
    const filterStatus = document.getElementById('filter-status-mapel');
    const filterGuru = document.getElementById('filter-guru-mapel');
    const filterSearch = document.getElementById('filter-search-mapel');

    // Form Inputs
    const inputGuru = document.getElementById('mapel-guru');

    let currentData = [];
    let teachersList = [];

    async function loadTeacherOptions() {
        try {
            const { data } = await db.from('teachers').select('id, nama').order('nama');
            teachersList = data || [];
        } catch (_) {
            teachersList = Array.isArray(window.masterTeachers) ? window.masterTeachers : [];
        }

        if (filterGuru) {
            const prev = filterGuru.value;
            filterGuru.innerHTML = '<option value="">Semua Guru</option>' +
                teachersList.map(t => `<option value="${escapeAttr(t.id)}">${escapeHTML(t.nama)}</option>`).join('');
            if (prev) filterGuru.value = prev;
        }
        if (inputGuru) {
            const prev = inputGuru.value;
            inputGuru.innerHTML = '<option value="">-- Pilih Guru --</option>' +
                teachersList.map(t => `<option value="${escapeAttr(t.id)}">${escapeHTML(t.nama)}</option>`).join('');
            if (prev) inputGuru.value = prev;
        }
    }

    // Load Data (gabungkan tabel subjects + class_schedules agar selalu tampil)
    async function loadData(showSyncToast = false) {
        if (!tbodyMapel) return;
        tbodyMapel.innerHTML = '<tr><td colspan="8" style="text-align: center;">Memuat data mata pelajaran dari jadwal...</td></tr>';

        let subjectsRows = [];
        let scheduleRows = [];

        try {
            const { data, error } = await db
                .from('subjects')
                .select('*, teachers(nama)')
                .order('urutan', { ascending: true });
            if (!error && Array.isArray(data)) {
                subjectsRows = data;
            } else {
                // Fallback jika relasi teachers tidak terdeteksi
                const { data: plainData } = await db.from('subjects').select('*').order('urutan', { ascending: true });
                subjectsRows = plainData || [];
            }
        } catch (err) {
            console.warn('Subjects query fallback to schedule:', err);
        }

        try {
            const { data: schedData, error: schedErr } = await db
                .from('class_schedules')
                .select('subject_id, teacher_id, subjects(id, kode_mapel, nama_mapel, kkm, jam_per_minggu, urutan, aktif), teachers(id, nama)');
            if (!schedErr && Array.isArray(schedData)) {
                scheduleRows = schedData;
            }
        } catch (err) {
            console.warn('Schedule query error:', err);
        }

        currentData = buildSubjectsFromSchedules(scheduleRows, subjectsRows);
        renderTable();

        if (showSyncToast) {
            showToast(`Berhasil menarik ${currentData.length} mata pelajaran dari Jadwal.`, 'success');
        }
    }

    // Render Table
    function renderTable() {
        if (!tbodyMapel) return;
        const sStat = (filterStatus?.value || '').toLowerCase();
        const sGuru = filterGuru?.value || '';
        const sSearch = (filterSearch?.value || '').toLowerCase();

        const filtered = currentData.filter(m => {
            const isAktif = m.aktif !== false;
            const mStat = !sStat ||
                (sStat === 'aktif' && isAktif) ||
                (sStat === 'nonaktif' && !isAktif);

            const mGuru = !sGuru || (String(m.guru_id || '') === String(sGuru));

            const mSearch = !sSearch ||
                (m.nama_mapel && m.nama_mapel.toLowerCase().includes(sSearch)) ||
                (m.kode_mapel && m.kode_mapel.toLowerCase().includes(sSearch));

            return mStat && mGuru && mSearch;
        });

        tbodyMapel.innerHTML = '';
        if (filtered.length === 0) {
            tbodyMapel.innerHTML = '<tr><td colspan="8" style="text-align: center;">Belum ada data mata pelajaran di database maupun jadwal.</td></tr>';
            return;
        }

        filtered.forEach((m, index) => {
            const isAktif = m.aktif !== false;
            const statusBadge = isAktif ?
                '<span style="padding: 4px 8px; background: rgba(40,167,69,0.1); color: var(--success); border-radius: 4px; font-size: 12px;">Aktif</span>' :
                '<span style="padding: 4px 8px; background: rgba(220,53,69,0.1); color: var(--danger); border-radius: 4px; font-size: 12px;">Nonaktif</span>';

            const teacherName = m.teacher_name || m.teachers?.nama || '-';
            const idAttr = escapeAttr(String(m.id || ''));

            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${index + 1}</td>
                <td><strong>${escapeHTML(m.kode_mapel || '-')}</strong></td>
                <td>${escapeHTML(m.nama_mapel || '-')}</td>
                <td>${escapeHTML(teacherName)}</td>
                <td style="text-align: center;">${escapeHTML(String(m.kkm ?? '-'))}</td>
                <td style="text-align: center;">${escapeHTML(String(m.jam_per_minggu ?? '-'))}</td>
                <td style="text-align: center;">${statusBadge}</td>
                <td style="text-align: center;">
                    <button class="btn-edit-mapel btn btn-outline" data-id="${idAttr}" data-idx="${index}" style="padding: 4px 10px; font-size: 12px;">Edit</button>
                    <button class="btn-del-mapel btn btn-outline" data-id="${idAttr}" style="padding: 4px 10px; font-size: 12px; color: var(--danger); border-color: var(--danger);">Hapus</button>
                </td>
            `;
            tbodyMapel.appendChild(tr);
        });

        // Bind Edit Buttons
        tbodyMapel.querySelectorAll('.btn-edit-mapel').forEach(btn => {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-id');
                const idx = Number(btn.getAttribute('data-idx'));
                const mapel = (id ? currentData.find(x => String(x.id) === id) : null) || filtered[idx];
                if (mapel) openModal(mapel);
            });
        });

        // Bind Delete Buttons
        tbodyMapel.querySelectorAll('.btn-del-mapel').forEach(btn => {
            btn.addEventListener('click', async () => {
                const id = btn.getAttribute('data-id');
                if (!id) {
                    showToast('Mapel ini ditarik dari jadwal dan belum punya ID master terpisah.', 'info');
                    return;
                }
                if (confirm('Yakin ingin menghapus mata pelajaran ini?')) {
                    try {
                        const { error } = await db.from('subjects').delete().eq('id', id);
                        if (error) throw error;
                        showToast('Mapel berhasil dihapus', 'success');
                        loadData();
                        if (window.loadGlobalMapelOptions) window.loadGlobalMapelOptions();
                    } catch (err) {
                        console.error(err);
                        showToast('Gagal menghapus mapel', 'error');
                    }
                }
            });
        });
    }

    // Modal Operations
    function openModal(mapel = null) {
        formMapel.reset();
        modalMapel.style.display = 'flex';
        modalMapel.classList.remove('hidden');
        if (mapel) {
            modalTitle.textContent = 'Edit Mata Pelajaran';
            document.getElementById('mapel-id').value = mapel.id || '';
            document.getElementById('mapel-kode').value = mapel.kode_mapel || '';
            document.getElementById('mapel-nama').value = mapel.nama_mapel || '';
            document.getElementById('mapel-guru').value = mapel.guru_id || '';
            document.getElementById('mapel-kkm').value = mapel.kkm ?? 75;
            document.getElementById('mapel-jam').value = mapel.jam_per_minggu ?? '';
            document.getElementById('mapel-urutan').value = mapel.urutan ?? '';
            document.getElementById('mapel-aktif').checked = mapel.aktif !== false;
        } else {
            modalTitle.textContent = 'Tambah Mata Pelajaran';
            document.getElementById('mapel-id').value = '';
            document.getElementById('mapel-aktif').checked = true;
        }
    }

    if (btnAddMapel) {
        btnAddMapel.addEventListener('click', () => openModal());
    }

    if (btnSyncJadwal) {
        btnSyncJadwal.addEventListener('click', () => loadData(true));
    }

    if (btnCloseModal) {
        btnCloseModal.addEventListener('click', () => {
            modalMapel.style.display = 'none';
            modalMapel.classList.add('hidden');
        });
    }

    // Form Submit (Upsert)
    if (formMapel) {
        formMapel.addEventListener('submit', async (e) => {
            e.preventDefault();
            const btnSave = document.getElementById('btn-save-mapel');
            const originalText = btnSave.textContent;
            btnSave.disabled = true;
            btnSave.textContent = 'Menyimpan...';

            const payload = {
                kode_mapel: document.getElementById('mapel-kode').value.trim(),
                nama_mapel: document.getElementById('mapel-nama').value.trim(),
                guru_id: document.getElementById('mapel-guru').value || null,
                kkm: parseInt(document.getElementById('mapel-kkm').value, 10) || 0,
                jam_per_minggu: parseInt(document.getElementById('mapel-jam').value, 10) || 0,
                urutan: parseInt(document.getElementById('mapel-urutan').value, 10) || 99,
                aktif: document.getElementById('mapel-aktif').checked
            };

            const id = document.getElementById('mapel-id').value;

            try {
                if (id) {
                    payload.updated_at = new Date().toISOString();
                    const { error } = await db.from('subjects').update(payload).eq('id', id);
                    if (error) throw error;
                    showToast('Mapel berhasil diperbarui', 'success');
                } else {
                    payload.created_at = new Date().toISOString();
                    const { error } = await db.from('subjects').insert([payload]);
                    if (error) throw error;
                    showToast('Mapel berhasil ditambahkan', 'success');
                }
                modalMapel.style.display = 'none';
                modalMapel.classList.add('hidden');
                loadData();
                if (window.loadGlobalMapelOptions) window.loadGlobalMapelOptions();
            } catch (err) {
                console.error('Error saving mapel:', err);
                showToast('Gagal menyimpan data mapel', 'error');
            } finally {
                btnSave.disabled = false;
                btnSave.textContent = originalText;
            }
        });
    }

    // Filter Events
    [filterStatus, filterGuru, filterSearch].forEach(el => {
        if (el) el.addEventListener('input', renderTable);
    });
    if (filterStatus) filterStatus.addEventListener('change', renderTable);
    if (filterGuru) filterGuru.addEventListener('change', renderTable);

    loadTeacherOptions().then(() => loadData(false));
}

// Global function to load Mapel options into other dropdowns
window.loadGlobalMapelOptions = async function() {
    try {
        let activeSubjects = [];
        const { data, error } = await db.from('subjects').select('id, nama_mapel, kkm, aktif').order('urutan', { ascending: true });
        if (!error && Array.isArray(data) && data.length > 0) {
            activeSubjects = data.filter(s => s.aktif !== false && !/ekstra[kr]ulikuler/i.test(s.nama_mapel || ''));
        } else {
            const { data: schedData } = await db.from('class_schedules').select('subject_id, subjects(id, nama_mapel, kkm, aktif)');
            const seen = new Map();
            (schedData || []).forEach(j => {
                const s = j.subjects;
                if (s?.nama_mapel && s.aktif !== false && !/ekstra[kr]ulikuler/i.test(s.nama_mapel) && !seen.has(s.nama_mapel)) {
                    seen.set(s.nama_mapel, { id: s.id || j.subject_id, nama_mapel: s.nama_mapel, kkm: s.kkm ?? 75, aktif: true });
                }
            });
            activeSubjects = Array.from(seen.values());
        }

        window.masterSubjects = activeSubjects;

        let optionsHtml = '<option value="">-- Pilih Mapel --</option>';
        activeSubjects.forEach(s => {
            optionsHtml += `<option value="${escapeHTML(s.nama_mapel)}">${escapeHTML(s.nama_mapel)}</option>`;
        });

        const selectIds = ['input-mapel-nilai', 'jurnal-subject', 'guru-mapel', 'filter-mapel-guru'];
        selectIds.forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                const prevVal = el.value;
                el.innerHTML = optionsHtml;
                if (prevVal) el.value = prevVal;
            }
        });
    } catch (err) {
        console.error('Gagal memuat opsi mapel global:', err);
    }
};

// Expose globally for lazy router
window.loadSubjects = initMapelSection;
window.loadMapel = initMapelSection;

// Initialize global options immediately
window.loadGlobalMapelOptions();

// Listen for lazy load event or hash
document.addEventListener('sectionLoaded', (e) => {
    if (e.detail && e.detail.id === 'mata-pelajaran') {
        initMapelSection();
    }
});

const isMapelPage = window.location.hash === '#mata-pelajaran';
if (isMapelPage) {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initMapelSection);
    } else {
        initMapelSection();
    }
}
window.addEventListener('hashchange', () => {
    if (window.location.hash === '#mata-pelajaran') {
        initMapelSection();
    }
});
