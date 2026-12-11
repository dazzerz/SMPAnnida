import { describe, it, expect } from 'vitest';
import {
  solveHomography,
  applyHomography,
  detectFiducialMarkers,
  warpPerspective,
  getOmrBubbleCoords,
  evaluateOmrGrid,
  decodeLjkQr,
} from './omr-engine.js';

function makeBlankRgba(width, height, bg = 255) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = bg;
    data[i + 1] = bg;
    data[i + 2] = bg;
    data[i + 3] = 255;
  }
  return { data, width, height };
}

function fillRectRgba(img, x0, y0, w, h, val = 0) {
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(img.height, Math.ceil(y0 + h)); y++) {
    for (let x = Math.max(0, Math.floor(x0)); x < Math.min(img.width, Math.ceil(x0 + w)); x++) {
      const idx = (y * img.width + x) * 4;
      img.data[idx] = val;
      img.data[idx + 1] = val;
      img.data[idx + 2] = val;
    }
  }
}

function fillCircleRgba(img, cx, cy, r, val = 15) {
  const r2 = r * r;
  for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(img.height - 1, Math.ceil(cy + r)); y++) {
    for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(img.width - 1, Math.ceil(cx + r)); x++) {
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r2) {
        const idx = (y * img.width + x) * 4;
        img.data[idx] = val;
        img.data[idx + 1] = val;
        img.data[idx + 2] = val;
      }
    }
  }
}

describe('OMR Engine (Tahap 2)', () => {
  it('solveHomography maps 4 trapezoid corners accurately to destination rectangle', () => {
    const src = [
      { x: 100, y: 80 },
      { x: 520, y: 100 },
      { x: 560, y: 400 },
      { x: 70, y: 390 },
    ];
    const dst = [
      { x: 0, y: 0 },
      { x: 800, y: 0 },
      { x: 800, y: 400 },
      { x: 0, y: 400 },
    ];
    const H = solveHomography(src, dst);
    expect(H).not.toBeNull();
    for (let i = 0; i < 4; i++) {
      const mapped = applyHomography(H, src[i].x, src[i].y);
      expect(mapped.x).toBeCloseTo(dst[i].x, 3);
      expect(mapped.y).toBeCloseTo(dst[i].y, 3);
    }
  });

  it('detectFiducialMarkers finds 4 solid black corner markers accurately', () => {
    const img = makeBlankRgba(600, 400, 250);
    // Draw 4 solid black 20x20 corner squares
    fillRectRgba(img, 50, 40, 20, 20, 0);    // center (60, 50)
    fillRectRgba(img, 530, 40, 20, 20, 0);   // center (540, 50)
    fillRectRgba(img, 50, 340, 20, 20, 0);   // center (60, 350)
    fillRectRgba(img, 530, 340, 20, 20, 0);  // center (540, 350)

    const det = detectFiducialMarkers(img);
    expect(det).not.toBeNull();
    expect(Math.abs(det.tl.x - 60)).toBeLessThan(3);
    expect(Math.abs(det.tl.y - 50)).toBeLessThan(3);
    expect(Math.abs(det.tr.x - 540)).toBeLessThan(3);
    expect(Math.abs(det.tr.y - 50)).toBeLessThan(3);
    expect(Math.abs(det.bl.x - 60)).toBeLessThan(3);
    expect(Math.abs(det.bl.y - 350)).toBeLessThan(3);
    expect(Math.abs(det.br.x - 540)).toBeLessThan(3);
    expect(Math.abs(det.br.y - 350)).toBeLessThan(3);
  });

  it('end-to-end detects markers, warps perspective, and grades 20-question OMR accurately', () => {
    const img = makeBlankRgba(800, 440, 252);
    // 4 fiducial markers framing OMR zone
    const m = 18;
    const x1 = 40;
    const x2 = 742;
    const y1 = 30;
    const y2 = 392;
    fillRectRgba(img, x1, y1, m, m, 0);
    fillRectRgba(img, x2, y1, m, m, 0);
    fillRectRgba(img, x1, y2, m, m, 0);
    fillRectRgba(img, x2, y2, m, m, 0);

    const bx = x1 + m / 2;
    const by = y1 + m / 2;
    const bw = (x2 + m / 2) - bx;
    const bh = (y2 + m / 2) - by;

    const pgCount = 20;
    const optCount = 4;
    const letters = ['A', 'B', 'C', 'D'];
    const answerKeys = Array.from({ length: pgCount }, (_, i) => letters[i % 4]);
    const coords = getOmrBubbleCoords(pgCount, optCount);

    // Fill: Q1..Q16 correct, Q17..Q18 wrong, Q19 blank, Q20 double-marked
    for (let i = 0; i < pgCount; i++) {
      const q = coords[i];
      if (i < 16) {
        const target = q.options.find(o => o.key === answerKeys[i]);
        fillCircleRgba(img, bx + target.u * bw, by + target.v * bh, 7, 10);
      } else if (i < 18) {
        const wrongKey = letters[(letters.indexOf(answerKeys[i]) + 1) % 4];
        const target = q.options.find(o => o.key === wrongKey);
        fillCircleRgba(img, bx + target.u * bw, by + target.v * bh, 7, 10);
      } else if (i === 18) {
        // Leave Q19 blank
      } else {
        // Double-mark Q20 (A and B)
        fillCircleRgba(img, bx + q.options[0].u * bw, by + q.options[0].v * bh, 7, 10);
        fillCircleRgba(img, bx + q.options[1].u * bw, by + q.options[1].v * bh, 7, 10);
      }
    }

    const det = detectFiducialMarkers(img);
    expect(det).not.toBeNull();

    const warped = warpPerspective(img, det, 900, 420);
    const evalRes = evaluateOmrGrid(warped, pgCount, optCount, answerKeys);

    expect(evalRes.summary.totalPg).toBe(20);
    expect(evalRes.summary.correctCount).toBe(16);
    expect(evalRes.summary.wrongCount).toBe(2);
    expect(evalRes.summary.uncertainCount).toBe(2);
    expect(evalRes.summary.pgPercent).toBe(80);
    expect(evalRes.results[18].status).toBe('blank');
    expect(evalRes.results[19].status).toBe('double');
  });

  it('decodeLjkQr returns null safely on blank or invalid buffers', () => {
    expect(decodeLjkQr(null)).toBeNull();
    expect(decodeLjkQr(makeBlankRgba(100, 100, 255))).toBeNull();
  });
});
