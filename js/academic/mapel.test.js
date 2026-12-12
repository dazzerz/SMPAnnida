import { describe, it, expect, vi } from 'vitest';

vi.mock('../core/supabase.js', () => ({
  default: {
    from: () => ({
      select: () => ({
        order: async () => ({ data: [], error: null }),
      }),
    }),
  },
}));

import { buildSubjectsFromSchedules } from './mapel.js';

describe('Master Mata Pelajaran (buildSubjectsFromSchedules)', () => {
  it('derives distinct subjects, teachers, and weekly hours from class_schedules when subjects table is empty', () => {
    const schedules = [
      {
        subject_id: 's1',
        teacher_id: 't1',
        subjects: { id: 's1', kode_mapel: 'MTK', nama_mapel: 'Matematika', kkm: 75, jam_per_minggu: 4, urutan: 1, aktif: true },
        teachers: { id: 't1', nama: 'Ustadz Ahmad' },
      },
      {
        subject_id: 's1',
        teacher_id: 't1',
        subjects: { id: 's1', kode_mapel: 'MTK', nama_mapel: 'Matematika', kkm: 75, jam_per_minggu: 4, urutan: 1, aktif: true },
        teachers: { id: 't1', nama: 'Ustadz Ahmad' },
      },
      {
        subject_id: 's2',
        teacher_id: 't2',
        subjects: { id: 's2', kode_mapel: 'IPA', nama_mapel: 'Ilmu Pengetahuan Alam', kkm: 75, jam_per_minggu: 3, urutan: 2, aktif: true },
        teachers: { id: 't2', nama: 'Ustadzah Siti' },
      },
    ];

    const res = buildSubjectsFromSchedules(schedules, []);
    expect(res).toHaveLength(2);
    expect(res[0].nama_mapel).toBe('Matematika');
    expect(res[0].teacher_name).toBe('Ustadz Ahmad');
    expect(res[0].jam_per_minggu).toBe(2);
    expect(res[1].nama_mapel).toBe('Ilmu Pengetahuan Alam');
  });

  it('enriches existing subjects with missing teacher info from schedules without duplicates', () => {
    const existing = [
      { id: 's1', kode_mapel: 'MTK', nama_mapel: 'Matematika', guru_id: null, kkm: 75, jam_per_minggu: 4, urutan: 1, aktif: true },
    ];
    const schedules = [
      {
        subject_id: 's1',
        teacher_id: 't1',
        subjects: { id: 's1', nama_mapel: 'Matematika' },
        teachers: { id: 't1', nama: 'Ustadz Ahmad' },
      },
    ];

    const res = buildSubjectsFromSchedules(schedules, existing);
    expect(res).toHaveLength(1);
    expect(res[0].guru_id).toBe('t1');
    expect(res[0].teacher_name).toBe('Ustadz Ahmad');
    expect(res[0].jam_per_minggu).toBe(4);
  });
});
