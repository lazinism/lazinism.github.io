/**
 * Specialized geometric decoder for "barcode nicknames" composed of
 * vertical-stroke characters: 'I' (uppercase i), 'l' (lowercase L), and '1' (digit one).
 *
 * LSTM OCR engines (like Tesseract) frequently collapse repeated vertical strokes
 * into noise (e.g. "ll" with 0% confidence). In Eternal Return's UI font, however,
 * the three characters have clean, scale-invariant geometric differences:
 *   - 'l': bottom tip curves noticeably to the right (positive bottom x-centroid shift)
 *          and is slightly taller than 'I'
 *   - '1': top-left serif/flag protrudes to the left (negative top x-centroid shift)
 *   - 'I': straight vertical bar (near-zero top and bottom shift)
 */

const INK_THRESHOLD = 140; // grayscale < 140 counts as dark ink on white background

function extractColumnRuns(data, width, height) {
  const colCounts = new Int32Array(width);
  for (let x = 0; x < width; x++) {
    let count = 0;
    for (let y = 0; y < height; y++) {
      const idx = (y * width + x) * 4;
      if (data[idx] < INK_THRESHOLD) {
        count++;
      }
    }
    colCounts[x] = count;
  }

  // Require at least 3 dark pixels in a column to ignore stray speckles
  const runs = [];
  let start = -1;
  for (let x = 0; x < width; x++) {
    if (colCounts[x] >= 3) {
      if (start < 0) start = x;
    } else if (start >= 0) {
      runs.push({ x0: start, x1: x - 1 });
      start = -1;
    }
  }
  if (start >= 0) {
    runs.push({ x0: start, x1: width - 1 });
  }
  return runs;
}

function measureGlyph(data, width, height, run) {
  let minY = height;
  let maxY = -1;
  let totalInk = 0;

  for (let y = 0; y < height; y++) {
    for (let x = run.x0; x <= run.x1; x++) {
      if (data[(y * width + x) * 4] < INK_THRESHOLD) {
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        totalInk++;
      }
    }
  }

  if (maxY < minY || totalInk === 0) return null;

  const gw = run.x1 - run.x0 + 1;
  const gh = maxY - minY + 1;

  let topCx = 0;
  let topN = 0;
  let topMinX = width;

  let midCx = 0;
  let midN = 0;
  let midMinX = width;
  let midMaxX = -1;
  let midRowCount = 0;
  let midRowWidthSum = 0;

  let botCx = 0;
  let botN = 0;
  let botMaxX = -1;

  const denom = Math.max(1, gh - 1);

  for (let y = minY; y <= maxY; y++) {
    const rel = (y - minY) / denom;
    let rowMinX = width;
    let rowMaxX = -1;

    for (let x = run.x0; x <= run.x1; x++) {
      if (data[(y * width + x) * 4] < INK_THRESHOLD) {
        if (x < rowMinX) rowMinX = x;
        if (x > rowMaxX) rowMaxX = x;

        if (rel <= 0.26) {
          topCx += x;
          topN++;
          if (x < topMinX) topMinX = x;
        } else if (rel >= 0.35 && rel <= 0.65) {
          midCx += x;
          midN++;
          if (x < midMinX) midMinX = x;
          if (x > midMaxX) midMaxX = x;
        } else if (rel >= 0.74) {
          botCx += x;
          botN++;
          if (x > botMaxX) botMaxX = x;
        }
      }
    }

    if (rel >= 0.35 && rel <= 0.65 && rowMaxX >= rowMinX) {
      midRowWidthSum += rowMaxX - rowMinX + 1;
      midRowCount++;
    }
  }

  if (topN === 0 || midN === 0 || botN === 0) return null;

  const avgTopX = topCx / topN;
  const avgMidX = midCx / midN;
  const avgBotX = botCx / botN;
  const avgMidStrokeW = midRowCount > 0 ? midRowWidthSum / midRowCount : gw;

  return {
    x0: run.x0,
    x1: run.x1,
    gw,
    gh,
    aspect: gw / gh,
    midStrokeRatio: avgMidStrokeW / gh,
    // Normalized shifts relative to glyph height (scale-invariant)
    topLeftShift: (avgMidX - avgTopX) / gh,
    topLeftProtrusion: (midMinX - topMinX) / gh,
    botRightShift: (avgBotX - avgMidX) / gh,
    botRightProtrusion: (botMaxX - midMaxX) / gh
  };
}

function median(values) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/**
 * Attempts to detect and decode a barcode nickname directly from the preprocessed
 * black-on-white canvas. Returns null if the image does not look like a barcode nickname.
 */
export function detectAndDecodeBarcode(canvas) {
  const width = canvas.width;
  const height = canvas.height;
  if (width < 20 || height < 20) return null;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const { data } = ctx.getImageData(0, 0, width, height);

  const rawRuns = extractColumnRuns(data, width, height);
  if (rawRuns.length < 4) return null;

  const measured = rawRuns
    .map((run) => measureGlyph(data, width, height, run))
    .filter(Boolean);

  if (measured.length < 4) return null;

  // Filter out tiny stray border speckles (< 45% of max glyph height)
  const maxH = Math.max(...measured.map((g) => g.gh));
  if (maxH < 14) return null;

  const glyphs = measured.filter((g) => g.gh >= maxH * 0.45);
  if (glyphs.length < 4) return null;

  // Strict barcode-only check so normal Korean/Japanese/Chinese/English text is never hijacked:
  // 1) All glyphs must be tall & narrow vertical bars
  // 2) Uniform height across glyphs
  // 3) Thin middle stroke (rules out wider letters like B, H, E, 0, Hangul, Katakana, Kanji)
  const minH = Math.min(...glyphs.map((g) => g.gh));
  if (minH / maxH < 0.7) return null;

  const aspects = glyphs.map((g) => g.aspect);
  const maxAspect = Math.max(...aspects);
  const medAspect = median(aspects);
  const maxMidStroke = Math.max(...glyphs.map((g) => g.midStrokeRatio));

  if (maxAspect > 0.46 || medAspect > 0.36 || maxMidStroke > 0.30) {
    return null;
  }

  // Classify each vertical glyph into '1', 'l', or 'I'
  const chars = glyphs.map((g) => {
    // Digit '1': distinct top-left flag/serif without a right-curved bottom hook
    const isOne =
      (g.topLeftShift >= 0.024 && g.botRightShift < 0.018) ||
      (g.topLeftProtrusion >= 0.055 && g.botRightShift < 0.015);

    if (isOne) return '1';

    // Lowercase 'l': bottom curves rightward (empirically botRightShift ~ 0.027..0.045 vs 'I' ~ 0.000..0.003)
    const isLowerL =
      g.botRightShift >= 0.015 ||
      (g.botRightShift >= 0.010 && g.botRightProtrusion >= 0.04);

    if (isLowerL) return 'l';

    return 'I';
  });

  const nickname = chars.join('');
  return {
    nickname,
    rawText: nickname,
    lines: [nickname],
    confidence: 98,
    method: 'barcode'
  };
}
