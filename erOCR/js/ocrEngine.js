import { detectAndDecodeBarcode } from './barcodeDecoder.js';

/**
 * Dual-worker Tesseract.js v5 manager.
 * Maintains one independent Web Worker per slot (0 and 1) so two images
 * can be recognized genuinely in parallel without blocking each other.
 */

const slotWorkers = [
  { worker: null, lang: null, busy: false },
  { worker: null, lang: null, busy: false }
];

const STATUS_LABELS = {
  'loading tesseract core': 'OCR 엔진 로딩',
  'initializing tesseract': '엔진 초기화',
  'loading language traineddata': '언어 데이터 로딩',
  'initializing api': 'API 준비',
  'recognizing text': '텍스트 인식 중'
};

function formatProgressStatus(status) {
  return STATUS_LABELS[status] || status || '처리 중';
}

/**
 * Cleans OCR output for game nicknames:
 * - Joins lines / removes empty lines
 * - Removes spurious spaces inserted between CJK characters (Kor/Jpn/Chi)
 * - Trims stray border artifacts at the very start/end
 */
export function cleanNickname(rawText) {
  if (!rawText) return '';

  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) return '';

  // Usually nickname is a single line; pick the longest non-empty line if multiple
  const primary = lines.reduce((best, cur) => (cur.length > best.length ? cur : best), lines[0]);

  let cleaned = primary
    // Collapse multiple spaces
    .replace(/\s+/g, ' ')
    // Remove spurious spaces between CJK/Hangul/Kana characters
    .replace(/([\u3000-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF])\s+([\u3000-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF])/g, '$1$2')
    // Run twice to catch consecutive single-char splits (e.g. "ピ ザ パ")
    .replace(/([\u3000-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF])\s+([\u3000-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF])/g, '$1$2')
    // Strip stray edge border symbols often misread from UI frame lines
    .replace(/^[\s|¦┃│\[\]「」『』\-_=~•·.,:;]+/, '')
    .replace(/[\s|¦┃│\[\]「」『』\-_=~•·.,:;]+$/, '')
    .trim();

  return cleaned || primary;
}

/**
 * Ensures the slot has a ready Tesseract worker for the requested language.
 */
async function ensureWorker(slotIndex, lang, onProgress) {
  if (typeof window.Tesseract === 'undefined') {
    throw new Error('Tesseract.js 라이브러리가 로드되지 않았습니다. 네트워크 연결을 확인해주세요.');
  }

  const entry = slotWorkers[slotIndex];

  if (entry.worker && entry.lang === lang) {
    return entry.worker;
  }

  if (entry.worker) {
    try {
      await entry.worker.terminate();
    } catch {
      // Ignore cleanup error
    }
    entry.worker = null;
    entry.lang = null;
  }

  const worker = await window.Tesseract.createWorker(lang, 1, {
    logger: (msg) => {
      if (onProgress && msg && typeof msg.progress === 'number') {
        onProgress({
          status: formatProgressStatus(msg.status),
          progress: Math.round(msg.progress * 100)
        });
      }
    }
  });

  // PSM 7: Treat the image as a single text line (ideal for nickname bar)
  await worker.setParameters({
    tessedit_pageseg_mode: '7',
    preserve_interword_spaces: '0'
  });

  entry.worker = worker;
  entry.lang = lang;
  return worker;
}

/**
 * Runs OCR on a preprocessed canvas for a given slot (0 or 1).
 */
export async function recognizeSlotCanvas(slotIndex, canvas, lang, onProgress) {
  const entry = slotWorkers[slotIndex];
  if (entry.busy) {
    throw new Error('이미 인식이 진행 중입니다.');
  }

  entry.busy = true;
  try {
    // Fast geometric path for barcode nicknames (I / l / 1 combinations)
    const barcodeResult = detectAndDecodeBarcode(canvas);
    if (barcodeResult) {
      onProgress?.({ status: '바코드닉 감지 완료', progress: 100 });
      return barcodeResult;
    }

    onProgress?.({ status: '언어 모델 준비', progress: 5 });
    const worker = await ensureWorker(slotIndex, lang, onProgress);

    onProgress?.({ status: '텍스트 인식 중', progress: 35 });
    const { data } = await worker.recognize(canvas);

    const rawText = (data.text || '').trim();
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const nickname = cleanNickname(rawText);
    const confidence = typeof data.confidence === 'number' ? Math.round(data.confidence) : null;

    onProgress?.({ status: '완료', progress: 100 });
    return {
      nickname,
      rawText,
      lines,
      confidence
    };
  } finally {
    entry.busy = false;
  }
}

export function isSlotBusy(slotIndex) {
  return Boolean(slotWorkers[slotIndex]?.busy);
}
