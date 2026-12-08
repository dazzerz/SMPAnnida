import { describe, it, expect, vi } from 'vitest';
import * as XLSX from 'xlsx';

vi.mock('../core/supabase.js', () => ({
  default: {
    from: () => ({
      insert: () => ({ select: async () => ({ data: [], error: null }) })
    })
  }
}));

import { parseExcelFile, validateAndMapRows } from './import.js';

function makeXlsxBlob(aoa) {
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

describe('Finance Excel Import (parseExcelFile + validateAndMapRows)', () => {
  const mockCategories = [
    { id: 'c1', name: 'Operasional', type: 'expense', icon: '📦' },
    { id: 'c2', name: 'Donasi', type: 'income', icon: '🤲' },
  ];

  it('parses standard Annida2Finance template without throwing ReferenceError when Gemini API key is unset', async () => {
    const blob = makeXlsxBlob([
      ['tanggal', 'keterangan', 'tipe', 'kategori', 'jumlah', 'sumber_dana'],
      ['2026-08-24', 'Listrik Gerbang', 'pengeluaran', 'Operasional', 300000, 'bank'],
      ['2026-08-25', 'Biaya Admin', 'pengeluaran', 'Kategori Tidak Ada', 7000, 'bank'],
    ]);
    const raw = await parseExcelFile(blob);
    expect(raw.length).toBe(2);
    const mapped = await validateAndMapRows(raw, mockCategories);
    expect(mapped.length).toBe(2);
    expect(mapped[0].valid).toBe(true);
    expect(mapped[0].type).toBe('expense');
    expect(mapped[0].amount).toBe(300000);
    expect(mapped[0].sumber_dana).toBe('bank');
    expect(mapped[1].valid).toBe(true);
  });

  it('parses raw English BSI Account Statement (Date / Description / Amount / DB / CR)', async () => {
    const blob = makeXlsxBlob([
      ['SMP ANNIDA AL ISLAMY / IDR'],
      ['Account', "'2092025473"],
      ['Date', 'FT Number', 'Description', 'Currency', 'Amount', 'DB', 'CR', 'Balance'],
      ['2026-08-24 12:07:44', 'FT1', 'Pemindahbukuan Trf Dari - NISWATUN ZUHDIAH', 'IDR', '450,000.00', '', 'CR', '2,671,786.76'],
      ['2026-08-24 15:49:47', 'FT2', 'Subsidi Listrik Trf Ke - MUHAMAD ALWAN', 'IDR', '300,000.00', 'DB', '', '2,371,786.76'],
    ]);
    const raw = await parseExcelFile(blob);
    expect(raw.length).toBe(2);
    const mapped = await validateAndMapRows(raw, mockCategories);
    expect(mapped.filter(r => r.valid).length).toBe(2);
    expect(mapped[0].type).toBe('income');
    expect(mapped[0].amount).toBe(450000);
    expect(mapped[1].type).toBe('expense');
    expect(mapped[1].amount).toBe(300000);
    expect(mapped[1].sumber_dana).toBe('bank');
  });
});
