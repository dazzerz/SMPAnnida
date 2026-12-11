import jsQR from 'jsqr';

// =========================================================================
// 1. QR CODE DECODER (OFFLINE VIA jsQR)
// =========================================================================
export function decodeLjkQr(imageData) {
  if (!imageData || !imageData.data || !imageData.width || !imageData.height) {
    return null;
  }
  const code = jsQR(imageData.data, imageData.width, imageData.height, {
    inversionAttempts: 'attemptBoth',
  });
  if (!code || !code.data) return null;
  try {
    const parsed = JSON.parse(code.data);
    if (parsed && typeof parsed === 'object' && parsed.v === 1) {
      return {
        raw: code.data,
        quizId: String(parsed.q || ''),
        studentId: String(parsed.s || ''),
        pgCount: Math.max(5, Math.min(50, Number(parsed.n) || 20)),
        optCount: Number(parsed.o) === 5 ? 5 : 4,
        location: code.location || null,
      };
    }
  } catch (_) {
    // Non-LJK QR payload
  }
  return { raw: code.data, quizId: '', studentId: '', pgCount: 0, optCount: 4, location: code.location || null };
}

// =========================================================================
// 2. PROJECTIVE HOMOGRAPHY & PERSPECTIVE WARP (PURE JS)
// =========================================================================
function solveLinearSystem8(A, b) {
  const n = 8;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    if (Math.abs(M[pivot][col]) < 1e-12) return null;
    [M[col], M[pivot]] = [M[pivot], M[col]];

    const div = M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= div;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let j = col; j <= n; j++) M[r][j] -= factor * M[col][j];
    }
  }
  return M.map((row) => row[n]);
}

/**
 * Computes 3x3 homography H mapping srcPts[i] -> dstPts[i] (4 corner points: TL, TR, BR, BL).
 */
export function solveHomography(srcPts, dstPts) {
  const A = [];
  const b = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = srcPts[i];
    const { x: u, y: v } = dstPts[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const h = solveLinearSystem8(A, b);
  if (!h) return null;
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

export function applyHomography(H, x, y) {
  const w = H[6] * x + H[7] * y + H[8];
  if (Math.abs(w) < 1e-12) return { x: 0, y: 0 };
  return {
    x: (H[0] * x + H[1] * y + H[2]) / w,
    y: (H[3] * x + H[4] * y + H[5]) / w,
  };
}

/**
 * Warps quadrilateral corners { tl, tr, br, bl } from srcImageData into a flat dstWidth x dstHeight buffer.
 * Uses inverse mapping (dst -> src) with bilinear interpolation for crisp bubble edges.
 */
export function warpPerspective(srcImageData, corners, dstWidth = 900, dstHeight = 420) {
  const dstPts = [
    { x: 0, y: 0 },
    { x: dstWidth - 1, y: 0 },
    { x: dstWidth - 1, y: dstHeight - 1 },
    { x: 0, y: dstHeight - 1 },
  ];
  const srcPts = [corners.tl, corners.tr, corners.br, corners.bl];
  // Inverse homography: map each destination pixel back to source coordinates
  const Hinv = solveHomography(dstPts, srcPts);
  const out = new Uint8ClampedArray(dstWidth * dstHeight * 4);
  if (!Hinv) {
    return { data: out, width: dstWidth, height: dstHeight };
  }

  const sw = srcImageData.width;
  const sh = srcImageData.height;
  const sdata = srcImageData.data;

  for (let dy = 0; dy < dstHeight; dy++) {
    for (let dx = 0; dx < dstWidth; dx++) {
      const denom = Hinv[6] * dx + Hinv[7] * dy + Hinv[8];
      const sx = (Hinv[0] * dx + Hinv[1] * dy + Hinv[2]) / denom;
      const sy = (Hinv[3] * dx + Hinv[4] * dy + Hinv[5]) / denom;

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const outIdx = (dy * dstWidth + dx) * 4;

      if (x0 < 0 || y0 < 0 || x0 >= sw - 1 || y0 >= sh - 1) {
        out[outIdx] = 255;
        out[outIdx + 1] = 255;
        out[outIdx + 2] = 255;
        out[outIdx + 3] = 255;
        continue;
      }

      const fx = sx - x0;
      const fy = sy - y0;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const i00 = (y0 * sw + x0) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + sw * 4;
      const i11 = i01 + 4;

      out[outIdx] = sdata[i00] * w00 + sdata[i10] * w10 + sdata[i01] * w01 + sdata[i11] * w11;
      out[outIdx + 1] = sdata[i00 + 1] * w00 + sdata[i10 + 1] * w10 + sdata[i01 + 1] * w01 + sdata[i11 + 1] * w11;
      out[outIdx + 2] = sdata[i00 + 2] * w00 + sdata[i10 + 2] * w10 + sdata[i01 + 2] * w01 + sdata[i11 + 2] * w11;
      out[outIdx + 3] = 255;
    }
  }

  return { data: out, width: dstWidth, height: dstHeight };
}

// =========================================================================
// 3. 4-CORNER FIDUCIAL MARKER DETECTOR (SOLID BLACK SQUARES)
// =========================================================================
function toGrayscale(imageData) {
  const { data, width, height } = imageData;
  const gray = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    gray[i] = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
  }
  return gray;
}

/**
 * Detects 4 solid black square fiducial markers framing the OMR zone.
 * Works on downsampled grayscale for fast (<30ms) execution, then maps back to original coordinates.
 */
export function detectFiducialMarkers(imageData) {
  const { width, height } = imageData;
  if (!width || !height) return null;

  const maxDim = 480;
  const scale = Math.min(1, maxDim / Math.max(width, height));
  const sw = Math.max(16, Math.round(width * scale));
  const sh = Math.max(16, Math.round(height * scale));

  // Downsample grayscale
  const fullGray = toGrayscale(imageData);
  const gray = new Uint8Array(sw * sh);
  let sumLuma = 0;
  for (let y = 0; y < sh; y++) {
    const sy = Math.min(height - 1, Math.floor(y / scale));
    for (let x = 0; x < sw; x++) {
      const sx = Math.min(width - 1, Math.floor(x / scale));
      const v = fullGray[sy * width + sx];
      gray[y * sw + x] = v;
      sumLuma += v;
    }
  }
  const meanLuma = sumLuma / (sw * sh);
  const threshold = Math.max(40, Math.min(145, meanLuma * 0.58));

  // Binary mask + connected component BFS
  const visited = new Uint8Array(sw * sh);
  const candidates = [];
  const queue = new Int32Array(sw * sh);

  const minSide = Math.max(4, Math.round(Math.min(sw, sh) * 0.012));
  const maxSide = Math.max(18, Math.round(Math.min(sw, sh) * 0.095));

  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const start = y * sw + x;
      if (visited[start] || gray[start] > threshold) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      visited[start] = 1;

      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let count = 0;

      while (head < tail) {
        const idx = queue[head++];
        const cx = idx % sw;
        const cy = (idx - cx) / sw;
        count++;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        if (cx > 0 && !visited[idx - 1] && gray[idx - 1] <= threshold) {
          visited[idx - 1] = 1;
          queue[tail++] = idx - 1;
        }
        if (cx < sw - 1 && !visited[idx + 1] && gray[idx + 1] <= threshold) {
          visited[idx + 1] = 1;
          queue[tail++] = idx + 1;
        }
        if (cy > 0 && !visited[idx - sw] && gray[idx - sw] <= threshold) {
          visited[idx - sw] = 1;
          queue[tail++] = idx - sw;
        }
        if (cy < sh - 1 && !visited[idx + sw] && gray[idx + sw] <= threshold) {
          visited[idx + sw] = 1;
          queue[tail++] = idx + sw;
        }
      }

      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      if (bw < minSide || bh < minSide || bw > maxSide || bh > maxSide) continue;

      const aspect = bw / bh;
      const fillRatio = count / (bw * bh);
      // Solid black square markers have aspect ~1.0 and fillRatio > 0.68
      if (aspect >= 0.65 && aspect <= 1.55 && fillRatio >= 0.65) {
        candidates.push({
          x: ((minX + maxX) / 2) / scale,
          y: ((minY + maxY) / 2) / scale,
          area: count / (scale * scale),
          fillRatio,
        });
      }
    }
  }

  if (candidates.length < 4) return null;

  // Pick best candidate in each quadrant by extremum distance from opposite corner
  const scoreTL = (p) => p.x + p.y;
  const scoreTR = (p) => (width - p.x) + p.y;
  const scoreBL = (p) => p.x + (height - p.y);
  const scoreBR = (p) => (width - p.x) + (height - p.y);

  const pickBest = (fn) => candidates.reduce((best, cur) => (fn(cur) < fn(best) ? cur : best), candidates[0]);
  const tl = pickBest(scoreTL);
  const tr = pickBest(scoreTR);
  const bl = pickBest(scoreBL);
  const br = pickBest(scoreBR);

  // Ensure all 4 points are distinct and form a valid rectangle (>25% image width & >15% height)
  const unique = new Set([tl, tr, bl, br]);
  if (unique.size < 4) return null;
  const topW = tr.x - tl.x;
  const botW = br.x - bl.x;
  const leftH = bl.y - tl.y;
  const rightH = br.y - tr.y;
  if (topW < width * 0.25 || botW < width * 0.25 || leftH < height * 0.12 || rightH < height * 0.12) {
    return null;
  }

  return {
    tl: { x: tl.x, y: tl.y },
    tr: { x: tr.x, y: tr.y },
    br: { x: br.x, y: br.y },
    bl: { x: bl.x, y: bl.y },
    confidence: Math.min(1, (tl.fillRatio + tr.fillRatio + bl.fillRatio + br.fillRatio) / 4),
  };
}

// =========================================================================
// 4. DETERMINISTIC OMR BUBBLE COORDINATE MAP & GRADER
// =========================================================================
/**
 * Computes normalized [0..1] (u, v) centers for every bubble inside the
 * 4-marker-framed `.ljk-omr-zone`. Matches the fixed CSS geometry in bank-soal.html.
 */
export function getOmrBubbleCoords(pgCount, optCount = 4, offset = { dx: 0, dy: 0 }) {
  const letters = optCount === 5 ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D'];
  const cols = Math.ceil(pgCount / 10);
  const rowsPerCol = Math.min(10, pgCount);

  // Inner grid inset relative to marker-center bounding box
  const insetX = 0.022;
  const insetY = 0.052;
  const colGap = cols > 1 ? 0.014 : 0;
  const colW = (1 - 2 * insetX - (cols - 1) * colGap) / cols;
  const innerH = 1 - 2 * insetY;

  const coords = [];
  for (let q = 1; q <= pgCount; q++) {
    const colIdx = Math.floor((q - 1) / 10);
    const rowIdx = (q - 1) % 10;

    const colLeft = insetX + colIdx * (colW + colGap);
    // Inside each column block: small horizontal padding (4% of colW)
    const padCol = colW * 0.04;
    const usableColW = colW - 2 * padCol;
    // Left 24% of usable column is question number; right 76% is equal-grid bubbles
    const numFrac = 0.24;
    const bubblesLeft = colLeft + padCol + usableColW * numFrac;
    const bubblesW = usableColW * (1 - numFrac);

    const v = insetY + innerH * ((rowIdx + 0.5) / rowsPerCol) + (offset.dy || 0);

    const options = letters.map((key, optIdx) => ({
      key,
      u: bubblesLeft + bubblesW * ((optIdx + 0.5) / letters.length) + (offset.dx || 0),
      v,
    }));

    coords.push({ number: q, colIdx, rowIdx, options });
  }
  return coords;
}

/**
 * Evaluates a perspective-warped OMR zone ImageData against answerKeys (array of 'A'..'E').
 */
export function evaluateOmrGrid(warpedImageData, pgCount, optCount = 4, answerKeys = [], opts = {}) {
  const { width, height } = warpedImageData;
  const gray = toGrayscale(warpedImageData);
  const cols = Math.ceil(pgCount / 10);

  // Sampling radius proportional to bubble size inside warped image
  const radius = Math.max(4, Math.round(Math.min(width / (cols * (optCount + 2) * 3.2), height / 34)));
  const coords = getOmrBubbleCoords(pgCount, optCount, opts.offset || { dx: 0, dy: 0 });
  const fillThreshold = typeof opts.threshold === 'number' ? opts.threshold : 0.28;
  const doubleMargin = 0.14;

  // Estimate paper white level from 90th percentile luma
  let sampleCount = 0;
  const hist = new Uint32Array(256);
  for (let i = 0; i < gray.length; i += 4) {
    hist[gray[i]]++;
    sampleCount++;
  }
  let acc = 0;
  let paperWhite = 235;
  for (let v = 255; v >= 0; v--) {
    acc += hist[v];
    if (acc >= sampleCount * 0.12) {
      paperWhite = Math.max(150, v);
      break;
    }
  }

  const results = [];
  let correctCount = 0;
  let wrongCount = 0;
  let uncertainCount = 0;

  for (let i = 0; i < coords.length; i++) {
    const q = coords[i];
    const expectedKey = String(answerKeys[i] || '').toUpperCase();

    const optScores = q.options.map((o) => {
      const cx = Math.round(o.u * width);
      const cy = Math.round(o.v * height);
      let darkSum = 0;
      let pxCount = 0;

      for (let dy = -radius; dy <= radius; dy++) {
        const py = cy + dy;
        if (py < 0 || py >= height) continue;
        for (let dx = -radius; dx <= radius; dx++) {
          if (dx * dx + dy * dy > radius * radius) continue;
          const px = cx + dx;
          if (px < 0 || px >= width) continue;
          const luma = gray[py * width + px];
          // Darkness normalized against paperWhite (0 = white, 1 = pure black)
          const darkness = Math.max(0, (paperWhite - luma) / paperWhite);
          darkSum += darkness;
          pxCount++;
        }
      }

      return {
        key: o.key,
        u: o.u,
        v: o.v,
        cx,
        cy,
        score: pxCount > 0 ? darkSum / pxCount : 0,
      };
    });

    const sorted = [...optScores].sort((a, b) => b.score - a.score);
    const top = sorted[0];
    const second = sorted[1] || { score: 0 };

    let selected = null;
    let status = 'blank';

    if (top.score >= fillThreshold) {
      if (second.score >= fillThreshold && (top.score - second.score) < doubleMargin) {
        selected = null;
        status = 'double';
        uncertainCount++;
      } else {
        selected = top.key;
        if (!expectedKey) {
          status = 'detected';
        } else if (selected === expectedKey) {
          status = 'correct';
          correctCount++;
        } else {
          status = 'wrong';
          wrongCount++;
        }
      }
    } else {
      status = 'blank';
      uncertainCount++;
    }

    results.push({
      number: q.number,
      selected,
      expected: expectedKey || null,
      status,
      radius,
      options: optScores,
    });
  }

  const pgPercent = pgCount > 0 ? Math.round((correctCount / pgCount) * 1000) / 10 : 0;

  return {
    results,
    summary: {
      totalPg: pgCount,
      correctCount,
      wrongCount,
      uncertainCount,
      pgPercent,
      paperWhite,
    },
  };
}
