import { describe, it, expect, vi } from 'vitest';

vi.mock('../core/supabase.js', () => ({
  default: {
    from: () => ({
      select: () => ({ order: async () => ({ data: [], error: null }) }),
      insert: () => ({ select: () => ({ single: async () => ({ data: { id: 'q1' }, error: null }) }) }),
      update: () => ({ eq: async () => ({ error: null }) }),
      delete: () => ({ eq: async () => ({ error: null }) }),
    }),
  },
}));

vi.mock('qrcode', () => ({
  default: {
    toDataURL: vi.fn(async () => 'data:image/png;base64,MOCKQR'),
  },
}));

import {
  buildAIPrompt,
  parseAIQuestionsOutput,
  buildLjkQrPayload,
  computeExamAnalytics,
} from './bank-soal.js';

describe('Bank Soal & LJK helpers', () => {
  it('buildAIPrompt formats Indonesian 4-option and Arabic RTL 5-option specs', () => {
    const promptId = buildAIPrompt({
      mapel: 'Matematika',
      kelas: 'VII-A',
      topic: 'Aljabar Linear',
      pgCount: 15,
      essayCount: 3,
      optCount: 4,
      level: 'Sedang',
      lang: 'Bahasa Indonesia',
    });
    expect(promptId).toContain('Mata Pelajaran: Matematika');
    expect(promptId).toContain('Jumlah Pilihan Ganda (PG): 15 soal (masing-masing 4 opsi: A, B, C, D)');
    expect(promptId).toContain('"rtl":false');

    const promptAr = buildAIPrompt({
      mapel: 'Bahasa Arab',
      kelas: 'VIII-A',
      topic: 'Fiil Madhi',
      pgCount: 10,
      essayCount: 2,
      optCount: 5,
      level: 'Sulit',
      lang: 'Bahasa Arab (RTL)',
    });
    expect(promptAr).toContain('5 opsi: A, B, C, D, E');
    expect(promptAr).toContain('"rtl":true');
  });

  it('parseAIQuestionsOutput parses fenced JSON arrays containing PG and Essay', () => {
    const raw = [
      'Berikut soalnya:',
      '```json',
      JSON.stringify([
        {
          type: 'multiple_choice',
          question_text: 'Hasil dari 2 + 3 adalah...',
          options: [
            { key: 'A', text: '4' },
            { key: 'B', text: '5' },
            { key: 'C', text: '6' },
            { key: 'D', text: '7' },
          ],
          correct_key: 'b',
          points: 2,
          rtl: false,
        },
        {
          type: 'essay',
          question_text: 'Jelaskan hukum Newton I!',
          correct_key: 'Benda diam tetap diam jika resultan gaya nol.',
          points: 10,
          rtl: false,
        },
      ]),
      '```',
    ].join('\n');

    const parsed = parseAIQuestionsOutput(raw, 4);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].type).toBe('multiple_choice');
    expect(parsed[0].correct_key).toBe('B');
    expect(parsed[0].options).toHaveLength(4);
    expect(parsed[1].type).toBe('essay');
    expect(parsed[1].points).toBe(10);
  });

  it('parseAIQuestionsOutput parses plain-text numbered questions and detects Arabic RTL', () => {
    const raw = `
1. Ibukota Indonesia adalah...
A. Bandung
B. Jakarta
C. Surabaya
D. Medan
Kunci: B

2. ما معنى كلمة "المدرسة"؟
A. Rumah
B. Sekolah
C. Masjid
D. Pasar
Jawaban: B

3. Jelaskan makna kejujuran dalam Islam!
    `;

    const parsed = parseAIQuestionsOutput(raw, 4);
    expect(parsed).toHaveLength(3);
    expect(parsed[0].type).toBe('multiple_choice');
    expect(parsed[0].correct_key).toBe('B');
    expect(parsed[0].rtl).toBe(false);
    expect(parsed[1].type).toBe('multiple_choice');
    expect(parsed[1].rtl).toBe(true);
    expect(parsed[2].type).toBe('essay');
  });

  it('parseAIQuestionsOutput returns empty array for empty input', () => {
    expect(parseAIQuestionsOutput('')).toEqual([]);
    expect(parseAIQuestionsOutput('   ')).toEqual([]);
  });

  it('buildLjkQrPayload generates compact v1 OMR QR JSON payload', () => {
    const payload = buildLjkQrPayload({
      quizId: 'quiz-123',
      studentId: 'stu-456',
      pgCount: 30,
      optCount: 4,
    });
    expect(JSON.parse(payload)).toEqual({
      v: 1,
      q: 'quiz-123',
      s: 'stu-456',
      n: 30,
      o: 4,
    });
  });

  it('computeExamAnalytics computes class KPIs, ranking, and per-item difficulty accurately', () => {
    const scans = [
      {
        studentName: 'Budi',
        finalScore: 60,
        answers: [
          { n: 1, s: 'A', e: 'A', st: 'correct' },
          { n: 2, s: 'B', e: 'C', st: 'wrong' },
        ],
      },
      {
        studentName: 'Siti',
        finalScore: 90,
        answers: [
          { n: 1, s: 'A', e: 'A', st: 'correct' },
          { n: 2, s: 'C', e: 'C', st: 'correct' },
        ],
      },
      {
        studentName: 'Ahmad',
        finalScore: 80,
        answers: [
          { n: 1, s: 'A', e: 'A', st: 'correct' },
          { n: 2, s: null, e: 'C', st: 'blank' },
        ],
      },
    ];

    const stats = computeExamAnalytics(scans, 75);
    expect(stats.count).toBe(3);
    expect(stats.max).toBe(90);
    expect(stats.min).toBe(60);
    expect(stats.avg).toBeCloseTo(76.7, 1);
    expect(stats.passedCount).toBe(2);
    expect(stats.ranked[0].studentName).toBe('Siti');
    expect(stats.items).toHaveLength(2);
    expect(stats.items[0].pctCorrect).toBe(100);
    expect(stats.items[0].difficulty).toBe('Mudah');
    expect(stats.items[1].pctCorrect).toBeCloseTo(33.3, 1);
    expect(stats.items[1].difficulty).toBe('Sulit');
    expect(stats.items[1].dist.blank).toBe(1);
  });
});
