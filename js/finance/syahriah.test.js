import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

vi.mock('../core/supabase.js', () => ({
  default: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
    }),
  },
}));

vi.mock('../core/auth.js', () => ({
  requireAuth: vi.fn(async () => ({ id: 'u1' })),
  handleLogout: vi.fn(),
}));

import { buildSyahriahExcelSheets, buildAllSlipsPdf, buildPerTeacherPdfZip } from './syahriah.js';

describe('Syahriah Guru Export (Excel & All-in-One / Per-Teacher PDF)', () => {
  const sampleTeachers = [
    {
      id: 't1',
      name: 'Ulwiyah.S.SI',
      rows: [
        { label: 'Masuk Kelas', rate: 25000, qty: 10, unit: 'JP' },
        { label: 'Transport', rate: 7000, qty: 5, unit: 'hari' },
      ],
    },
    {
      id: 't2',
      name: 'Muhammad Alwan.S.Pd.I',
      rows: [
        { label: 'Masuk Kelas', rate: 25000, qty: 8, unit: 'JP' },
        { label: 'Tunjangan Kepsek', rate: 150000, qty: 1, unit: 'bln' },
      ],
    },
  ];
  const sampleSubs = [
    { replacementName: 'Ulwiyah.S.SI', absentName: 'ABDUL HAKIM', jp: 2, note: 'Sakit' },
  ];
  const period = { month: 12, year: 2026, monthName: 'Desember' };

  it('has no duplicate element IDs in pages/finance/dashboard.html and includes Syahriah export buttons', () => {
    const html = fs.readFileSync(path.resolve('pages/finance/dashboard.html'), 'utf8');
    const matches = Array.from(html.matchAll(/\bid="([^"]+)"/g), (m) => m[1]);
    const counts = new Map();
    matches.forEach((id) => counts.set(id, (counts.get(id) || 0) + 1));
    const dupes = Array.from(counts.entries()).filter(([, c]) => c > 1).map(([id]) => id);

    expect(dupes).toEqual([]);
    expect(counts.has('btn-syahriah-export-excel')).toBe(true);
    expect(counts.has('btn-syahriah-export-all-pdf')).toBe(true);
    expect(counts.has('btn-syahriah-export-split-pdf')).toBe(true);
    expect(counts.has('btn-export-excel')).toBe(true); // RAB export button remains intact
  });

  it('buildSyahriahExcelSheets computes exact totals across Detail, Ringkasan, and Pengganti sheets', () => {
    const { detailRows, summaryRows, subRows, grandTotal } = buildSyahriahExcelSheets(sampleTeachers, sampleSubs, period);

    // t1 = 250000 + 35000 = 285000; t2 = 200000 + 150000 = 350000; total = 635000
    expect(grandTotal).toBe(635000);
    expect(summaryRows).toEqual([
      ['No', 'Nama Guru', 'Total Syahriah (Rp)'],
      [1, 'Ulwiyah.S.SI', 285000],
      [2, 'Muhammad Alwan.S.Pd.I', 350000],
      ['', 'TOTAL KESELURUHAN', 635000],
    ]);
    expect(detailRows[detailRows.length - 1]).toEqual(['', 'TOTAL KESELURUHAN', '', '', 635000]);
    expect(subRows).toHaveLength(2);
    expect(subRows[1]).toEqual([1, 'Ulwiyah.S.SI', 'ABDUL HAKIM', 2, 'Sakit']);
  });

  it('buildAllSlipsPdf builds a single multi-page PDF with 1 page per teacher', async () => {
    const { doc, fileName } = await buildAllSlipsPdf(sampleTeachers, period);
    expect(fileName).toBe('Slip_Syahriah_Semua_Guru_Desember_2026.pdf');
    expect(doc.getNumberOfPages()).toBe(sampleTeachers.length);
  });

  it('buildPerTeacherPdfZip packs 1 individual PDF per teacher inside a valid PKZIP archive', async () => {
    const { zipBytes, fileName, entryNames } = await buildPerTeacherPdfZip(sampleTeachers, period);
    expect(fileName).toBe('Slip_Syahriah_Per_Guru_Desember_2026.zip');
    expect(entryNames).toEqual([
      'Slip_Syahriah_Ulwiyah.S.SI_Desember_2026.pdf',
      'Slip_Syahriah_Muhammad_Alwan.S.Pd.I_Desember_2026.pdf',
    ]);
    const dv = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
    // Starts with PK local file header signature 0x04034b50
    expect(dv.getUint32(0, true)).toBe(0x04034b50);
    // Ends with EOCD signature 0x06054b50 and entry count = 2
    const eocdOffset = zipBytes.length - 22;
    expect(dv.getUint32(eocdOffset, true)).toBe(0x06054b50);
    expect(dv.getUint16(eocdOffset + 8, true)).toBe(2);
    expect(dv.getUint16(eocdOffset + 10, true)).toBe(2);
    // First entry payload begins with %PDF-
    const nameLen = dv.getUint16(26, true);
    const pdfMagic = new TextDecoder().decode(zipBytes.slice(30 + nameLen, 35 + nameLen));
    expect(pdfMagic).toBe('%PDF-');
  });
});
