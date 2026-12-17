/**
 * Relative crop regions for the right 2 team cards in a 16:9 Eternal Return
 * lobby/route-select fullscreen capture (middle card = teammate 1, right card = teammate 2).
 */
export const FULLSCREEN_TEAM_CARDS = [
  { x: 0.642, y: 0.811, w: 0.141, h: 0.077 }, // Teammate 1 (middle card)
  { x: 0.790, y: 0.811, w: 0.141, h: 0.077 }  // Teammate 2 (rightmost card)
];

/**
 * Heuristic check to detect a full-screen game screenshot vs. a cropped single card.
 * Single card captures are wide/short (~3:1) and small; fullscreen captures are ~16:9 and large.
 */
export function isFullscreenCapture(image) {
  const w = image.naturalWidth || image.width;
  const h = image.naturalHeight || image.height;
  if (w < 960 || h < 540) return false;
  const aspect = w / h;
  return aspect >= 1.45 && aspect <= 2.15;
}

/**
 * Extracts the right two teammate cards from a fullscreen capture as standalone canvases.
 */
export function extractRightTwoTeamCards(image) {
  const imgW = image.naturalWidth || image.width;
  const imgH = image.naturalHeight || image.height;

  return FULLSCREEN_TEAM_CARDS.map((rect) => {
    const sx = Math.round(imgW * rect.x);
    const sy = Math.round(imgH * rect.y);
    const sw = Math.max(1, Math.round(imgW * rect.w));
    const sh = Math.max(1, Math.round(imgH * rect.h));

    const cardCanvas = document.createElement('canvas');
    cardCanvas.width = sw;
    cardCanvas.height = sh;
    const ctx = cardCanvas.getContext('2d');
    ctx.drawImage(image, sx, sy, sw, sh, 0, 0, sw, sh);
    return cardCanvas;
  });
}

/**
 * Computes pixel rectangle for the bottom-right ROI based on percentage settings.
 */
export function computeRoiRect(imgWidth, imgHeight, settings) {
  const rightMarginPx = Math.round(imgWidth * (settings.roiRightMargin / 100));
  const bottomMarginPx = Math.round(imgHeight * (settings.roiBottomMargin / 100));

  const maxAvailW = Math.max(1, imgWidth - rightMarginPx);
  const maxAvailH = Math.max(1, imgHeight - bottomMarginPx);

  const width = Math.max(1, Math.min(maxAvailW, Math.round(imgWidth * (settings.roiWidth / 100))));
  const height = Math.max(1, Math.min(maxAvailH, Math.round(imgHeight * (settings.roiHeight / 100))));

  const x = Math.max(0, imgWidth - rightMarginPx - width);
  const y = Math.max(0, imgHeight - bottomMarginPx - height);

  return { x, y, width, height };
}

/**
 * Draws the original image onto sourceCanvas with a highlighted ROI overlay box.
 */
export function renderSourcePreview(image, sourceCanvas, settings) {
  const w = image.naturalWidth || image.width;
  const h = image.naturalHeight || image.height;
  sourceCanvas.width = w;
  sourceCanvas.height = h;

  const ctx = sourceCanvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(image, 0, 0, w, h);

  const roi = computeRoiRect(w, h, settings);

  // Subtle dim outside ROI so user can see exact crop target
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.rect(roi.x, roi.y, roi.width, roi.height);
  ctx.fill('evenodd');

  // ROI border
  const lineWidth = Math.max(1.5, Math.min(w, h) * 0.008);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = lineWidth;
  ctx.strokeRect(roi.x + lineWidth / 2, roi.y + lineWidth / 2, roi.width - lineWidth, roi.height - lineWidth);
  ctx.restore();

  return roi;
}

/**
 * Crops the bottom-right ROI, upscales it smoothly, and isolates white text
 * as dark ink on a pure white background (optimal for Tesseract).
 */
export function buildPreprocessedCanvas(image, targetCanvas, settings) {
  const imgW = image.naturalWidth || image.width;
  const imgH = image.naturalHeight || image.height;
  const roi = computeRoiRect(imgW, imgH, settings);

  const scale = Math.max(1, Math.min(5, Number(settings.scaleFactor) || 4));
  const scaledW = Math.max(1, Math.round(roi.width * scale));
  const scaledH = Math.max(1, Math.round(roi.height * scale));
  const pad = 24;

  // Step 1: Upscale ROI onto an offscreen canvas with smooth interpolation
  const workCanvas = document.createElement('canvas');
  workCanvas.width = scaledW;
  workCanvas.height = scaledH;
  const workCtx = workCanvas.getContext('2d', { willReadFrequently: true });
  workCtx.imageSmoothingEnabled = true;
  workCtx.imageSmoothingQuality = 'high';
  workCtx.drawImage(image, roi.x, roi.y, roi.width, roi.height, 0, 0, scaledW, scaledH);

  // Step 2: Filter white / near-white low-saturation pixels and invert to black-on-white
  const imgData = workCtx.getImageData(0, 0, scaledW, scaledH);
  const data = imgData.data;

  const threshold = Number(settings.whiteThreshold) || 165;
  const maxSat = (Number(settings.maxSaturation) || 28) / 100;
  // Soft transition band preserves anti-aliased thin strokes (CJK / Katakana)
  const softBand = 28;
  const lowCut = Math.max(0, threshold - softBand);

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;

    let out = 255; // default white background

    if (sat <= maxSat && lum >= lowCut) {
      if (lum >= threshold) {
        out = 0; // solid black ink
      } else {
        // Smooth anti-aliased edge between lowCut and threshold
        const t = (lum - lowCut) / softBand;
        out = Math.round(255 * (1 - t));
      }
    }

    data[i] = out;
    data[i + 1] = out;
    data[i + 2] = out;
    data[i + 3] = 255;
  }

  workCtx.putImageData(imgData, 0, 0);

  // Step 3: Copy onto targetCanvas with clean white padding around text
  targetCanvas.width = scaledW + pad * 2;
  targetCanvas.height = scaledH + pad * 2;
  const outCtx = targetCanvas.getContext('2d');
  outCtx.fillStyle = '#ffffff';
  outCtx.fillRect(0, 0, targetCanvas.width, targetCanvas.height);
  outCtx.drawImage(workCanvas, pad, pad);

  return {
    roi,
    outputWidth: targetCanvas.width,
    outputHeight: targetCanvas.height
  };
}
