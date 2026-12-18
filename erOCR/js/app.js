import {
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
  loadHistory,
  saveHistory
} from './config.js';
import {
  renderSourcePreview,
  buildPreprocessedCanvas,
  isFullscreenCapture,
  extractRightTwoTeamCards
} from './preprocess.js';
import { recognizeSlotCanvas, isSlotBusy } from './ocrEngine.js';

let settings = loadSettings();
let historyItems = loadHistory();
let activeSlotIndex = 0;
let toastTimer = null;

// DOM references for global controls
const el = {
  autoSplitToggle: document.getElementById('autoSplitToggle'),
  autoRunToggle: document.getElementById('autoRunToggle'),
  runAllBtn: document.getElementById('runAllBtn'),
  copyAllBtn: document.getElementById('copyAllBtn'),
  clearAllBtn: document.getElementById('clearAllBtn'),
  globalLangSelect: document.getElementById('globalLangSelect'),
  roiWidthInput: document.getElementById('roiWidthInput'),
  roiWidthVal: document.getElementById('roiWidthVal'),
  roiHeightInput: document.getElementById('roiHeightInput'),
  roiHeightVal: document.getElementById('roiHeightVal'),
  whiteThresholdInput: document.getElementById('whiteThresholdInput'),
  whiteThresholdVal: document.getElementById('whiteThresholdVal'),
  maxSaturationInput: document.getElementById('maxSaturationInput'),
  maxSaturationVal: document.getElementById('maxSaturationVal'),
  roiRightMarginInput: document.getElementById('roiRightMarginInput'),
  roiRightMarginVal: document.getElementById('roiRightMarginVal'),
  roiBottomMarginInput: document.getElementById('roiBottomMarginInput'),
  roiBottomMarginVal: document.getElementById('roiBottomMarginVal'),
  scaleFactorInput: document.getElementById('scaleFactorInput'),
  scaleFactorVal: document.getElementById('scaleFactorVal'),
  resetSettingsBtn: document.getElementById('resetSettingsBtn'),
  historyList: document.getElementById('historyList'),
  clearHistoryBtn: document.getElementById('clearHistoryBtn'),
  toast: document.getElementById('toast')
};

// Per-slot state & DOM references
const slots = Array.from(document.querySelectorAll('.slot-card')).map((card, index) => ({
  index,
  card,
  image: null,
  status: card.querySelector('[data-role="status"]'),
  langSelect: card.querySelector('[data-role="langSelect"]'),
  runBtn: card.querySelector('[data-role="runBtn"]'),
  clearBtn: card.querySelector('[data-role="clearBtn"]'),
  dropzone: card.querySelector('[data-role="dropzone"]'),
  fileInput: card.querySelector('[data-role="fileInput"]'),
  emptyState: card.querySelector('[data-role="emptyState"]'),
  previewWrap: card.querySelector('[data-role="previewWrap"]'),
  sourceCanvas: card.querySelector('[data-role="sourceCanvas"]'),
  processedSection: card.querySelector('[data-role="processedSection"]'),
  processedDims: card.querySelector('[data-role="processedDims"]'),
  processedCanvas: card.querySelector('[data-role="processedCanvas"]'),
  progressWrap: card.querySelector('[data-role="progressWrap"]'),
  progressFill: card.querySelector('[data-role="progressFill"]'),
  confidenceBadge: card.querySelector('[data-role="confidenceBadge"]'),
  nicknameOutput: card.querySelector('[data-role="nicknameOutput"]'),
  copyBtn: card.querySelector('[data-role="copyBtn"]'),
  dakLinkRow: card.querySelector('[data-role="dakLinkRow"]'),
  dakLink: card.querySelector('[data-role="dakLink"]'),
  rawLines: card.querySelector('[data-role="rawLines"]')
}));

function showToast(message) {
  el.toast.textContent = message;
  el.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.classList.remove('show');
  }, 2000);
}

async function copyText(text, label = '복사됨') {
  if (!text) {
    showToast('복사할 텍스트가 없습니다.');
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    showToast(`${label}: ${text}`);
  } catch {
    // Fallback for restricted clipboard contexts
    const temp = document.createElement('textarea');
    temp.value = text;
    document.body.appendChild(temp);
    temp.select();
    document.execCommand('copy');
    temp.remove();
    showToast(`${label}: ${text}`);
  }
}

function setActiveSlot(index) {
  activeSlotIndex = index;
  slots.forEach((slot) => {
    slot.card.classList.toggle('active-slot', slot.index === index);
  });
}

function setSlotStatus(slot, text, state = 'idle') {
  slot.status.textContent = text;
  slot.status.className = 'slot-status';
  if (state !== 'idle') {
    slot.status.classList.add(state);
  }
}

function updateDakLink(slot) {
  const nickname = slot.nicknameOutput.value.trim();
  if (!nickname) {
    slot.dakLinkRow.classList.add('hidden');
    slot.dakLink.href = '#';
    slot.dakLink.textContent = '';
    return;
  }
  const url = `https://dak.gg/er/players/${encodeURIComponent(nickname)}?gameMode=RANK`;
  slot.dakLink.href = url;
  slot.dakLink.textContent = `dak.gg 랭크 전적 열기 ↗ (${nickname})`;
  slot.dakLink.title = `https://dak.gg/er/players/${nickname}?gameMode=RANK`;
  slot.dakLinkRow.classList.remove('hidden');
}

function syncControlsFromSettings() {
  el.autoSplitToggle.checked = settings.autoSplitFullscreen;
  el.autoRunToggle.checked = settings.autoRun;
  el.globalLangSelect.value = settings.globalLang;

  el.roiWidthInput.value = settings.roiWidth;
  el.roiWidthVal.textContent = `${settings.roiWidth}%`;

  el.roiHeightInput.value = settings.roiHeight;
  el.roiHeightVal.textContent = `${settings.roiHeight}%`;

  el.whiteThresholdInput.value = settings.whiteThreshold;
  el.whiteThresholdVal.textContent = `${settings.whiteThreshold}`;

  el.maxSaturationInput.value = settings.maxSaturation;
  el.maxSaturationVal.textContent = `${settings.maxSaturation}%`;

  el.roiRightMarginInput.value = settings.roiRightMargin;
  el.roiRightMarginVal.textContent = `${settings.roiRightMargin}%`;

  el.roiBottomMarginInput.value = settings.roiBottomMargin;
  el.roiBottomMarginVal.textContent = `${settings.roiBottomMargin}%`;

  el.scaleFactorInput.value = settings.scaleFactor;
  el.scaleFactorVal.textContent = `${settings.scaleFactor}x`;
}

function updateSlotVisuals(slot) {
  if (!slot.image) return;

  slot.emptyState.classList.add('hidden');
  slot.previewWrap.classList.remove('hidden');
  slot.processedSection.classList.remove('hidden');

  renderSourcePreview(slot.image, slot.sourceCanvas, settings);
  const info = buildPreprocessedCanvas(slot.image, slot.processedCanvas, settings);
  slot.processedDims.textContent = `크롭 ${info.roi.width}×${info.roi.height}px → ${info.outputWidth}×${info.outputHeight}px`;
}

function refreshAllSlotVisuals() {
  slots.forEach((slot) => {
    if (slot.image) updateSlotVisuals(slot);
  });
}

function getEffectiveLang(slot) {
  const chosen = slot.langSelect.value;
  return chosen === 'inherit' ? settings.globalLang : chosen;
}

function addHistory(nickname) {
  if (!nickname) return;
  const now = new Date();
  const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  // Move duplicate to top
  historyItems = historyItems.filter((item) => item.text !== nickname);
  historyItems.unshift({ text: nickname, time: timeStr });
  historyItems = historyItems.slice(0, 30);

  saveHistory(historyItems);
  renderHistory();
}

function renderHistory() {
  el.historyList.innerHTML = '';
  if (historyItems.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'history-empty';
    empty.textContent = '아직 추출된 닉네임이 없습니다.';
    el.historyList.appendChild(empty);
    return;
  }

  historyItems.forEach((item) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'history-chip';
    btn.title = '클릭해서 복사';

    const textSpan = document.createElement('span');
    textSpan.textContent = item.text;

    const timeSpan = document.createElement('span');
    timeSpan.className = 'history-time';
    timeSpan.textContent = item.time;

    btn.appendChild(textSpan);
    btn.appendChild(timeSpan);
    btn.addEventListener('click', () => copyText(item.text));
    el.historyList.appendChild(btn);
  });
}

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      reject(new Error('이미지 파일만 지원합니다.'));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('이미지를 불러오지 못했습니다.'));
    };
    img.src = url;
  });
}

async function runSlotOcr(slot) {
  if (!slot.image) {
    showToast(`이미지 #${slot.index + 1}이 비어 있습니다.`);
    return;
  }
  if (isSlotBusy(slot.index)) {
    return;
  }

  // Ensure preprocessed canvas reflects latest settings
  updateSlotVisuals(slot);

  const lang = getEffectiveLang(slot);
  slot.runBtn.disabled = true;
  slot.progressWrap.classList.remove('hidden');
  slot.progressFill.style.width = '5%';
  slot.confidenceBadge.classList.add('hidden');
  slot.rawLines.classList.add('hidden');
  slot.rawLines.innerHTML = '';
  setSlotStatus(slot, '준비 중...', 'running');

  try {
    const result = await recognizeSlotCanvas(slot.index, slot.processedCanvas, lang, ({ status, progress }) => {
      setSlotStatus(slot, `${status} (${progress}%)`, 'running');
      slot.progressFill.style.width = `${Math.max(5, progress)}%`;
    });

    slot.nicknameOutput.value = result.nickname;
    updateDakLink(slot);

    if (result.method === 'barcode') {
      slot.confidenceBadge.textContent = `바코드닉 전용 (${result.nickname.length}자)`;
      slot.confidenceBadge.classList.remove('hidden');
    } else if (result.confidence !== null) {
      slot.confidenceBadge.textContent = `신뢰도 ${result.confidence}%`;
      slot.confidenceBadge.classList.remove('hidden');
    }

    if (result.lines.length > 1) {
      result.lines.forEach((line) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'raw-line-chip';
        chip.textContent = line;
        chip.title = '클릭해서 닉네임 칸에 적용';
        chip.addEventListener('click', () => {
          slot.nicknameOutput.value = line;
          updateDakLink(slot);
          copyText(line);
        });
        slot.rawLines.appendChild(chip);
      });
      slot.rawLines.classList.remove('hidden');
    }

    if (result.nickname) {
      setSlotStatus(slot, '완료', 'done');
      addHistory(result.nickname);
    } else {
      setSlotStatus(slot, '텍스트 없음', 'error');
    }
  } catch (err) {
    setSlotStatus(slot, '오류', 'error');
    showToast(err.message || 'OCR 처리 중 오류가 발생했습니다.');
  } finally {
    slot.runBtn.disabled = false;
    setTimeout(() => {
      slot.progressWrap.classList.add('hidden');
    }, 350);
  }
}

async function runAllSlots() {
  const readySlots = slots.filter((s) => s.image);
  if (readySlots.length === 0) {
    showToast('먼저 이미지를 1개 이상 넣어주세요.');
    return;
  }
  el.runAllBtn.disabled = true;
  try {
    await Promise.all(readySlots.map((slot) => runSlotOcr(slot)));
  } finally {
    el.runAllBtn.disabled = false;
  }
}

function clearSlot(slot) {
  slot.image = null;
  slot.fileInput.value = '';
  slot.emptyState.classList.remove('hidden');
  slot.previewWrap.classList.add('hidden');
  slot.processedSection.classList.add('hidden');
  slot.progressWrap.classList.add('hidden');
  slot.confidenceBadge.classList.add('hidden');
  slot.rawLines.classList.add('hidden');
  slot.rawLines.innerHTML = '';
  slot.nicknameOutput.value = '';
  updateDakLink(slot);
  setSlotStatus(slot, '대기 중', 'idle');
}

async function assignFiles(fileList, targetSlotIndex) {
  const imageFiles = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
  if (imageFiles.length === 0) {
    showToast('이미지 파일을 선택해주세요.');
    return;
  }

  // Single image: check if it's a fullscreen capture to auto-split right 2 team cards
  if (imageFiles.length === 1) {
    try {
      const img = await loadImageFromFile(imageFiles[0]);
      if (settings.autoSplitFullscreen && isFullscreenCapture(img)) {
        const [card1, card2] = extractRightTwoTeamCards(img);
        const cards = [card1, card2];
        cards.forEach((cardCanvas, idx) => {
          const slot = slots[idx];
          slot.image = cardCanvas;
          slot.nicknameOutput.value = '';
          updateDakLink(slot);
          updateSlotVisuals(slot);
          setSlotStatus(slot, '전체화면에서 분할됨', 'idle');
        });
        showToast('전체화면 감지: 우측 하단 팀원 카드 2개를 자동 분할했습니다.');
        if (settings.autoRun) {
          await Promise.all(slots.map((slot) => runSlotOcr(slot)));
        }
        return;
      }

      const slot = slots[targetSlotIndex];
      slot.image = img;
      slot.nicknameOutput.value = '';
      updateDakLink(slot);
      updateSlotVisuals(slot);
      setSlotStatus(slot, '이미지 로드됨', 'idle');
      if (settings.autoRun) {
        await runSlotOcr(slot);
      }
      return;
    } catch (err) {
      showToast(err.message);
      return;
    }
  }

  // If 2+ images are dropped/selected at once, fill Slot 0 and Slot 1 in parallel
  const assignments = [
    { slot: slots[0], file: imageFiles[0] },
    { slot: slots[1], file: imageFiles[1] }
  ];

  const loadedSlots = [];
  await Promise.all(
    assignments.map(async ({ slot, file }) => {
      try {
        const img = await loadImageFromFile(file);
        slot.image = img;
        slot.nicknameOutput.value = '';
        updateDakLink(slot);
        updateSlotVisuals(slot);
        setSlotStatus(slot, '이미지 로드됨', 'idle');
        loadedSlots.push(slot);
      } catch (err) {
        showToast(err.message);
      }
    })
  );

  if (settings.autoRun && loadedSlots.length > 0) {
    await Promise.all(loadedSlots.map((slot) => runSlotOcr(slot)));
  }
}

function bindGlobalControls() {
  el.autoSplitToggle.addEventListener('change', () => {
    settings.autoSplitFullscreen = el.autoSplitToggle.checked;
    saveSettings(settings);
  });

  el.autoRunToggle.addEventListener('change', () => {
    settings.autoRun = el.autoRunToggle.checked;
    saveSettings(settings);
  });

  el.globalLangSelect.addEventListener('change', () => {
    settings.globalLang = el.globalLangSelect.value;
    saveSettings(settings);
  });

  const sliderBindings = [
    { input: el.roiWidthInput, val: el.roiWidthVal, key: 'roiWidth', suffix: '%' },
    { input: el.roiHeightInput, val: el.roiHeightVal, key: 'roiHeight', suffix: '%' },
    { input: el.whiteThresholdInput, val: el.whiteThresholdVal, key: 'whiteThreshold', suffix: '' },
    { input: el.maxSaturationInput, val: el.maxSaturationVal, key: 'maxSaturation', suffix: '%' },
    { input: el.roiRightMarginInput, val: el.roiRightMarginVal, key: 'roiRightMargin', suffix: '%' },
    { input: el.roiBottomMarginInput, val: el.roiBottomMarginVal, key: 'roiBottomMargin', suffix: '%' },
    { input: el.scaleFactorInput, val: el.scaleFactorVal, key: 'scaleFactor', suffix: 'x' }
  ];

  sliderBindings.forEach(({ input, val, key, suffix }) => {
    input.addEventListener('input', () => {
      const num = Number(input.value);
      settings[key] = num;
      val.textContent = `${num}${suffix}`;
      saveSettings(settings);
      refreshAllSlotVisuals();
    });
  });

  el.resetSettingsBtn.addEventListener('click', () => {
    settings = { ...DEFAULT_SETTINGS };
    saveSettings(settings);
    syncControlsFromSettings();
    refreshAllSlotVisuals();
    showToast('설정이 기본값으로 복원되었습니다.');
  });

  el.runAllBtn.addEventListener('click', runAllSlots);

  el.copyAllBtn.addEventListener('click', () => {
    const texts = slots.map((s) => s.nicknameOutput.value.trim()).filter(Boolean);
    if (texts.length === 0) {
      showToast('복사할 닉네임이 없습니다.');
      return;
    }
    copyText(texts.join('\n'), `${texts.length}개 복사됨`);
  });

  el.clearAllBtn.addEventListener('click', () => {
    slots.forEach(clearSlot);
    setActiveSlot(0);
    showToast('모든 슬롯을 초기화했습니다.');
  });

  el.clearHistoryBtn.addEventListener('click', () => {
    historyItems = [];
    saveHistory(historyItems);
    renderHistory();
  });
}

function bindSlotEvents() {
  slots.forEach((slot) => {
    slot.card.addEventListener('click', () => setActiveSlot(slot.index));

    slot.dropzone.addEventListener('click', () => {
      setActiveSlot(slot.index);
      slot.fileInput.click();
    });

    slot.fileInput.addEventListener('change', (e) => {
      if (e.target.files?.length) {
        assignFiles(e.target.files, slot.index);
        slot.fileInput.value = '';
      }
    });

    slot.dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      slot.dropzone.classList.add('drag-over');
    });

    slot.dropzone.addEventListener('dragleave', () => {
      slot.dropzone.classList.remove('drag-over');
    });

    slot.dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      slot.dropzone.classList.remove('drag-over');
      setActiveSlot(slot.index);
      if (e.dataTransfer?.files?.length) {
        assignFiles(e.dataTransfer.files, slot.index);
      }
    });

    slot.runBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      runSlotOcr(slot);
    });

    slot.clearBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      clearSlot(slot);
    });

    slot.copyBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      copyText(slot.nicknameOutput.value.trim());
    });

    slot.nicknameOutput.addEventListener('input', () => {
      updateDakLink(slot);
    });
  });
}

function bindGlobalPaste() {
  window.addEventListener('paste', (e) => {
    // Do not hijack paste when typing in text input
    if (document.activeElement?.tagName === 'INPUT' && document.activeElement.type === 'text') {
      return;
    }

    const items = Array.from(e.clipboardData?.items || []);
    const imageFiles = items
      .filter((item) => item.type.startsWith('image/'))
      .map((item) => item.getAsFile())
      .filter(Boolean);

    if (imageFiles.length === 0) return;

    e.preventDefault();

    if (imageFiles.length >= 2) {
      assignFiles(imageFiles, 0);
      return;
    }

    // Single pasted image: prefer active slot if empty, else first empty slot, else active slot
    let targetIndex = activeSlotIndex;
    if (slots[targetIndex].image) {
      const emptySlot = slots.find((s) => !s.image);
      if (emptySlot) {
        targetIndex = emptySlot.index;
      }
    }

    assignFiles(imageFiles, targetIndex);
    // Advance active slot so consecutive Ctrl+V fills Slot 1 -> Slot 2 seamlessly
    setActiveSlot((targetIndex + 1) % slots.length);
  });
}

// Initialize
syncControlsFromSettings();
renderHistory();
bindGlobalControls();
bindSlotEvents();
bindGlobalPaste();
