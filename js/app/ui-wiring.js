document.addEventListener('click', (event) => {
  var eventPath = (event && typeof event.composedPath === 'function') ? event.composedPath() : [];
  function eventPathContains(node) {
    if (!node) return false;
    if (eventPath && eventPath.length) {
      for (var i = 0; i < eventPath.length; i++) {
        if (eventPath[i] === node) return true;
      }
    }
    return !!(event.target && node.contains && node.contains(event.target));
  }

  function eventPathMatchesSelector(selector) {
    if (!selector || !eventPath || !eventPath.length) return false;
    for (var i = 0; i < eventPath.length; i++) {
      var entry = eventPath[i];
      if (entry && entry.nodeType === 1 && typeof entry.matches === 'function' && entry.matches(selector)) {
        return true;
      }
    }
    return false;
  }

  var clickedWithinAdvanced = eventPathContains(advancedPanel);
  var clickedAdvancedToggle = eventPathContains(gearBtn);
  var clickedWithinDiscovery = eventPathContains(discoveryPanel);
  var clickedDiscoveryToggle = eventPathContains(discoveryToggleBtn);
  var clickedThreadCard = eventPathMatchesSelector('.thread-card');
  var clickedCanvasArea = eventPathMatchesSelector('#myCanvas') || eventPathMatchesSelector('#canvas-container') || eventPathMatchesSelector('#canvas-stage');

  if (!kidThreadMenu.hasAttribute('hidden') && !kidThreadPicker.contains(event.target)) {
    kidThreadMenu.setAttribute('hidden', '');
    kidThreadToggle.setAttribute('aria-expanded', 'false');
  }
  if (!kidSongMenu.hasAttribute('hidden') && !kidSongPicker.contains(event.target)) {
    kidSongMenu.setAttribute('hidden', '');
    kidSongToggle.setAttribute('aria-expanded', 'false');
    kidSongToggle.classList.remove('is-active');
    syncSongPickerToggleButton();
  }
  if (!experienceInfoPanel.hasAttribute('hidden') && !experienceInfoPanel.contains(event.target) && !experienceInfoToggle.contains(event.target)) {
    syncExperienceInfoPanel(false);
  }
  if (advancedPanel.classList.contains('open') && clickedCanvasArea && !clickedWithinAdvanced && !clickedAdvancedToggle && !clickedThreadCard) {
    advancedPanel.classList.remove('open');
    syncAdvancedToggleButton();
  }
  if (discoveryPanel.classList.contains('open') && !clickedWithinDiscovery && !clickedDiscoveryToggle) {
    discoveryPanel.classList.remove('open');
    syncDiscoveryToggleButton();
  }
});

experienceInfoToggle.addEventListener('click', () => {
  var willOpen = experienceInfoToggle.getAttribute('aria-expanded') !== 'true';
  syncExperienceInfoPanel(willOpen);
  if (willOpen) {
    positionExperienceInfoPanel();
    experienceInfoClose.focus();
  }
});

experienceInfoClose.addEventListener('click', () => {
  syncExperienceInfoPanel(false);
  experienceInfoToggle.focus();
});

if (experienceInfoHtmlFrame) {
  experienceInfoHtmlFrame.addEventListener('load', () => {
    enforceExperienceInfoFrameAllowlist();
    attachExperienceInfoAcknowledgmentsBridge();
    if (typeof scheduleCurrentExperienceAboutNarrationPreparation === 'function') {
      scheduleCurrentExperienceAboutNarrationPreparation();
    }
  });
}

experienceNarrateToggle.addEventListener('click', () => {
  toggleExperienceNarration();
});

if (window.ResizeObserver) {
  canvasResizeObserver = new ResizeObserver(() => {
    scheduleFitCanvasToStage();
  });
  canvasResizeObserver.observe(canvasStage);
  if (canvasContainer) {
    canvasResizeObserver.observe(canvasContainer);
  }
}

window.addEventListener('resize', scheduleFitCanvasToStage);
window.addEventListener('resize', function() {
  renderExperienceTitleStatic();
  refreshExperienceInfoPanelPlacement();
});
window.addEventListener('orientationchange', scheduleFitCanvasToStage);
window.addEventListener('orientationchange', function() {
  renderExperienceTitleStatic();
  refreshExperienceInfoPanelPlacement();
});
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', scheduleFitCanvasToStage);
  window.visualViewport.addEventListener('resize', function() {
    renderExperienceTitleStatic();
    refreshExperienceInfoPanelPlacement();
  });
}

window.addEventListener('pageshow', () => {
  if (startupTailPreviewInProgress) {
    return;
  }

  if (!hasUrlStateParams()) {
    if (!hasAppliedParamlessStitchingRandomization) {
      applyRandomizedStitchingStateForParamlessLoad();
      applyDefaultTempo();
    }
    animationPlaybackState = 'idle';
    syncAnimateButtonLabel();
    renderThreadControls();
    syncKidControlsFromSelectedThread();
    redrawForPathChange();
  }
  applyExperienceOverlayPosition(EXPERIENCE_OVERLAY_POSITION_CLASS);
  renderExperienceTitleStatic();
  applyStateFromCurrentUrl({ forceUrlSync: false });
  syncKidControlsFromSelectedThread();
});

window.addEventListener('popstate', function() {
  applyStateFromCurrentUrl({ forceUrlSync: false });
});

var STITCHING_MAX_HOLES_STORAGE_KEY = 'stitchlab.maxHoles.v1';
var ALLOWED_MAX_HOLE_LIMITS = [DEFAULT_MAX_HOLES, EXTENDED_MAX_HOLES];

function canAddMoreThreads() {
  var cap = parseBoundedInt(MAX_THREADS_PER_FRAME, 1, 4096, 64);
  return threads.length < cap;
}

function alertThreadLimitReached() {
  var cap = parseBoundedInt(MAX_THREADS_PER_FRAME, 1, 4096, 64);
  alert('Thread limit reached. This frame supports up to ' + String(cap) + ' threads.');
}

function resolveConfiguredMaxHoles(rawValue) {
  var parsed = parseInt(rawValue, 10);
  if (!isFinite(parsed)) {
    return DEFAULT_MAX_HOLES;
  }
  for (var i = 0; i < ALLOWED_MAX_HOLE_LIMITS.length; i++) {
    if (parsed === ALLOWED_MAX_HOLE_LIMITS[i]) {
      return parsed;
    }
  }
  return DEFAULT_MAX_HOLES;
}

function applyConfiguredMaxHoles(rawValue, options) {
  options = options || {};
  var nextMax = resolveConfiguredMaxHoles(rawValue);
  MAX_HOLES = nextMax;

  if (holesSlider) {
    holesSlider.max = String(nextMax);
  }
  if (advancedHolesNumberInput) {
    advancedHolesNumberInput.max = String(nextMax);
  }
  if (advancedHolesMaxSelect) {
    advancedHolesMaxSelect.value = String(nextMax);
  }

  if (!options.silentStorage) {
    try {
      window.localStorage.setItem(STITCHING_MAX_HOLES_STORAGE_KEY, String(nextMax));
    } catch (error) {
      // Ignore storage write failures and continue with in-memory setting.
    }
  }

  var currentHoleCount = parseBoundedInt(holesSlider && holesSlider.value, 3, nextMax, DEFAULT_HOLES);
  if (holesSlider) {
    holesSlider.value = String(currentHoleCount);
  }
  if (advancedHolesNumberInput) {
    advancedHolesNumberInput.value = String(currentHoleCount);
  }
  syncJumpBoundsFromHoleCount();
}

function initializeConfiguredMaxHolesFromStorage() {
  var stored = '';
  try {
    stored = window.localStorage.getItem(STITCHING_MAX_HOLES_STORAGE_KEY) || '';
  } catch (error) {
    stored = '';
  }
  applyConfiguredMaxHoles(stored || DEFAULT_MAX_HOLES, { silentStorage: true });
}

addMagicThreadBtn.addEventListener('click', () => {
  if (!canAddMoreThreads()) {
    alertThreadLimitReached();
    return;
  }
  threads.push(buildMagicThread());
  // Keep basic controls focused on the newest magic thread.
  selectedThreadIndex = threads.length - 1;
  renderThreadControls();
  syncKidControlsFromSelectedThread();
  redrawForPathChange();
});

removeLastThreadBtn.addEventListener('click', () => {
  if (threads.length <= 1) return;
  var indexToRemove = getKidTargetThreadIndex();
  if (indexToRemove < 0 || indexToRemove >= threads.length) return;
  threads.splice(indexToRemove, 1);
  if (!threads.length) {
    threads.push(buildMagicThread());
    selectedThreadIndex = 0;
  } else {
    selectedThreadIndex = Math.min(indexToRemove, threads.length - 1);
  }
  renderThreadControls();
  syncKidControlsFromSelectedThread();
  redrawForPathChange();
});

holeNumbersToggleBtn.addEventListener('click', () => {
  showHoleNumbers = !showHoleNumbers;
  syncHoleNumberToggles();
  scheduleUrlStateSync(false);
  // Labels only; keep animation continuity.
  redrawAnimationInPlace();
});

musicToggleBtn.addEventListener('click', () => {
  isMusicMuted = !isMusicMuted;
  syncMusicToggleButton();
  updateMusicPlaybackState();
  scheduleUrlStateSync(false);
});

if (themeToggleBtn) {
  themeToggleBtn.addEventListener('click', () => {
    applyTheme(currentTheme === 'dark' ? 'light' : 'dark');
  });
}

/* ------------------------------
  STITCHING AND CONTROL EVENT LISTENERS
------------------------------ */
document.addEventListener('pointerdown', function(event) {
  var slider = event.target && event.target.closest ? event.target.closest('input[type="range"]') : null;
  if (!slider) return;
  markSliderAsMoving(slider);
  updateMusicPlaybackState();
});

document.addEventListener('input', function(event) {
  var slider = event.target && event.target.matches && event.target.matches('input[type="range"]') ? event.target : null;
  if (!slider) return;
  markSliderAsMoving(slider);
  updateMusicPlaybackState();
});

document.addEventListener('keyup', function(event) {
  var slider = event.target && event.target.matches && event.target.matches('input[type="range"]') ? event.target : null;
  if (!slider) return;
  settleSliderMotion(slider);
});

document.addEventListener('pointerup', settleAllSliderMotion);
document.addEventListener('mouseup', settleAllSliderMotion);
document.addEventListener('touchend', settleAllSliderMotion, { passive: true });
document.addEventListener('touchcancel', settleAllSliderMotion, { passive: true });
document.addEventListener('pointercancel', settleAllSliderMotion);
document.addEventListener('blur', function(event) {
  var slider = event.target && event.target.matches && event.target.matches('input[type="range"]') ? event.target : null;
  if (!slider) return;
  settleSliderMotion(slider);
}, true);

function handleHolesSliderChange() {
  syncJumpBoundsFromHoleCount();
  renderThreadControls();
  updateKidControlValues();
  // Hole count changes point geometry and stitch path.
  redrawForPathChange();
}

function handleAdvancedHolesNumberInput() {
  if (!advancedHolesNumberInput) return;
  if (advancedHolesNumberInput.value === '') return;
  var holeCount = parseInt(advancedHolesNumberInput.value, 10);
  if (!isFinite(holeCount)) return;
  if (holeCount < 3 || holeCount > MAX_HOLES) return;
  holesSlider.value = String(holeCount);
  handleHolesSliderChange();
}

function handleAdvancedHoleRotationInput(commitValue) {
  if (!advancedHoleRotationInput) return;
  var holeCount = getCurrentStitchHoleCount();
  var nextRotation = sanitizeHoleNumberRotation(advancedHoleRotationInput.value, holeCount, holeNumberRotation);
  holeNumberRotation = nextRotation;
  syncHoleNumberRotationControls();
  if (commitValue) {
    scheduleUrlStateSync(false);
  }
  redrawForPathChange();
}

function handleAdvancedHolesNumberCommit() {
  if (!advancedHolesNumberInput) return;
  if (advancedHolesNumberInput.value === '') {
    advancedHolesNumberInput.value = String(getCurrentStitchHoleCount());
    return;
  }
  var holeCount = parseBoundedInt(advancedHolesNumberInput.value, 3, MAX_HOLES, getCurrentStitchHoleCount());
  advancedHolesNumberInput.value = String(holeCount);
  holesSlider.value = String(holeCount);
  handleHolesSliderChange();
}

holesSlider.addEventListener('input', handleHolesSliderChange);
holesSlider.addEventListener('change', handleHolesSliderChange);
if (advancedHolesNumberInput) {
  advancedHolesNumberInput.addEventListener('input', handleAdvancedHolesNumberInput);
  advancedHolesNumberInput.addEventListener('change', handleAdvancedHolesNumberCommit);
  advancedHolesNumberInput.addEventListener('blur', handleAdvancedHolesNumberCommit);
}
if (advancedHolesMaxSelect) {
  advancedHolesMaxSelect.addEventListener('change', function() {
    applyConfiguredMaxHoles(advancedHolesMaxSelect.value);
    renderThreadControls();
    updateKidControlValues();
    redrawForPathChange();
  });
}
if (advancedHoleRotationInput) {
  advancedHoleRotationInput.addEventListener('input', function() {
    handleAdvancedHoleRotationInput(false);
  });
  advancedHoleRotationInput.addEventListener('change', function() {
    handleAdvancedHoleRotationInput(true);
  });
}
if (nestedFrameEnabledInput) {
  nestedFrameEnabledInput.addEventListener('change', function() {
    nestedFrameEnabled = !!nestedFrameEnabledInput.checked;
    syncNestedFrameControls();
    renderThreadControls();
    redrawForPathChange();
  });
}
if (nestedFrameRatioSelect) {
  nestedFrameRatioSelect.addEventListener('change', function() {
    nestedFrameRatio = sanitizeNestedFrameRatio(nestedFrameRatioSelect.value, nestedFrameRatio);
    syncNestedFrameControls();
    redrawForPathChange();
  });
}
advancedHoleNumbersToggle.addEventListener('change', () => {
  showHoleNumbers = advancedHoleNumbersToggle.checked;
  syncHoleNumberToggles();
  scheduleUrlStateSync(false);
  // Labels only; keep animation continuity.
  redrawAnimationInPlace();
});
advancedBorderEnabledInput.addEventListener('change', () => {
  borderEnabled = advancedBorderEnabledInput.checked;
  syncBorderControls();
  scheduleUrlStateSync(false);
  // Border is style-only and should not reset animation progress.
  redrawAnimationInPlace();
});
kidStitchBySelect.addEventListener('change', () => {
  var targetIndex = getKidTargetThreadIndex();
  if (targetIndex < 0 || !threads[targetIndex]) return;

  var thread = threads[targetIndex];
  var choice = kidStitchBySelect.value;

  if (choice === 'multiply') {
    thread.jumpMode = 'connect';
    thread.connectMultiplier = parseBoundedInt(thread.connectMultiplier, 1, 12, 2);
  } else if (choice === 'sequence') {
    thread.jumpMode = 'sequence';
    thread.jumpSequenceMode = sanitizeThreadSequenceMode(thread.jumpSequenceMode, 'holes');
    thread.jumpSequence = String(thread.jumpSequence || (thread.jumpSequenceMode === 'steps' ? '2,3,5,8' : '1,1,2,3,5,8'));
  } else if (choice === 'formula' && isExpressionStitchModeEnabled()) {
    thread.jumpMode = 'formula';
    thread.jumpFormula = sanitizeThreadFormulaExpression(thread.jumpFormula);
  } else if (choice === 'add') {
    if (thread.jumpMode === 'connect' || thread.jumpMode === 'sequence' || thread.jumpMode === 'formula') {
      thread.jumpMode = 'fixed';
    }
  }

  renderThreadControls();
  syncKidControlsFromSelectedThread();
  redrawForPathChange();
});

if (kidJumpSequenceInput) {
  kidJumpSequenceInput.addEventListener('input', () => {
    var targetIndex = getKidTargetThreadIndex();
    if (targetIndex < 0 || !threads[targetIndex]) return;
    var thread = threads[targetIndex];
    thread.jumpMode = 'sequence';
    thread.jumpSequenceMode = sanitizeThreadSequenceMode(thread.jumpSequenceMode, 'holes');
    thread.jumpSequence = kidJumpSequenceInput.value;
    kidStitchBySelect.value = 'sequence';
    syncBasicMathSliderVisibility();
    renderThreadControls();
    redrawForPathChange();
  });
}

if (kidSequenceModeSelect) {
  kidSequenceModeSelect.addEventListener('change', () => {
    var targetIndex = getKidTargetThreadIndex();
    if (targetIndex < 0 || !threads[targetIndex]) return;
    var thread = threads[targetIndex];
    thread.jumpMode = 'sequence';
    thread.jumpSequenceMode = sanitizeThreadSequenceMode(kidSequenceModeSelect.value, 'holes');
    if (kidJumpSequenceInput) {
      kidJumpSequenceInput.placeholder = thread.jumpSequenceMode === 'steps'
        ? 'e.g. 2,3,5,8'
        : 'e.g. 1,1,2,3,5,8';
    }
    kidStitchBySelect.value = 'sequence';
    syncBasicMathSliderVisibility();
    renderThreadControls();
    redrawForPathChange();
  });
}

if (kidJumpFormulaInput) {
  kidJumpFormulaInput.addEventListener('input', () => {
    if (!isExpressionStitchModeEnabled()) return;
    var targetIndex = getKidTargetThreadIndex();
    if (targetIndex < 0 || !threads[targetIndex]) return;
    var thread = threads[targetIndex];
    thread.jumpMode = 'formula';
    thread.jumpFormula = kidJumpFormulaInput.value;
    kidStitchBySelect.value = 'formula';
    var advancedFormulaInput = document.getElementById(`jump-formula-${targetIndex}`);
    if (advancedFormulaInput && advancedFormulaInput !== document.activeElement) {
      advancedFormulaInput.value = thread.jumpFormula;
    }
    scheduleFormulaValidationFeedback(thread, kidJumpFormulaInput, function(isValid) {
      var advancedFormulaInput = document.getElementById(`jump-formula-${targetIndex}`);
      if (advancedFormulaInput && advancedFormulaInput !== document.activeElement) {
        setFormulaInputValidityState(advancedFormulaInput, isValid);
      }
      setFormulaInputValidityState(kidJumpFormulaInput, isValid);
      if (isValid) {
        redrawForPathChange();
      }
    });
    syncBasicMathSliderVisibility();
  });

  var commitKidFormulaInput = () => {
    if (!isExpressionStitchModeEnabled()) return;
    var targetIndex = getKidTargetThreadIndex();
    if (targetIndex < 0 || !threads[targetIndex]) return;
    var thread = threads[targetIndex];
    thread.jumpMode = 'formula';
    var isValidFormula = commitThreadFormulaInput(thread, kidJumpFormulaInput);
    renderThreadControls();
    syncKidControlsFromSelectedThread();
    redrawForPathChange();
    setFormulaInputValidityState(kidJumpFormulaInput, isValidFormula);
    var refreshedAdvancedInput = document.getElementById(`jump-formula-${targetIndex}`);
    if (refreshedAdvancedInput) {
      setFormulaInputValidityState(refreshedAdvancedInput, isValidFormula);
    }
  };

  kidJumpFormulaInput.addEventListener('blur', commitKidFormulaInput);
}

function syncExpressionStitchModeOptionVisibility() {
  if (!kidStitchBySelect) return;

  var expressionOption = kidStitchBySelect.querySelector('option[value="formula"]');
  if (isExpressionStitchModeEnabled()) {
    if (!expressionOption) {
      expressionOption = document.createElement('option');
      expressionOption.value = 'formula';
      expressionOption.textContent = 'Formula';
      kidStitchBySelect.appendChild(expressionOption);
    }
    return;
  }

  if (expressionOption) {
    expressionOption.remove();
  }

  if (kidStitchBySelect.value === 'formula') {
    kidStitchBySelect.value = 'add';
  }
}

syncExpressionStitchModeOptionVisibility();
jumpSlider.addEventListener('input', () => {
  var targetIndex = getKidTargetThreadIndex();
  if (targetIndex < 0) return;
  if (threads[targetIndex].jumpMode === 'connect') return;
  var jumpLimit = getCurrentJumpLimit();
  updateKidControlValues();
  threads[targetIndex].jump = parseBoundedInt(jumpSlider.value, 1, jumpLimit, threads[targetIndex].jump || 1);
  jumpSlider.value = String(threads[targetIndex].jump);
  renderThreadControls();
  redrawForPathChange();
});

if (startHoleInput) {
  function handleStartHoleInputChange() {
    var targetIndex = getKidTargetThreadIndex();
    if (targetIndex < 0 || !threads[targetIndex]) return;
    if (startHoleInput.value === '') return;
    var holeCount = getCurrentStitchHoleCount();
    threads[targetIndex].startHole = parseBoundedInt(startHoleInput.value, 1, holeCount, threads[targetIndex].startHole || 1);
    startHoleInput.value = String(threads[targetIndex].startHole);
    updateKidControlValues();
    renderThreadControls();
    redrawForPathChange();
  }

  function settleStartHolePlaybackMotion() {
    settleSliderMotion(startHoleInput);
  }

  function beginStartHolePlaybackMotion() {
    markSliderAsMoving(startHoleInput);
    updateMusicPlaybackState();
  }

  startHoleInput.addEventListener('pointerdown', beginStartHolePlaybackMotion);
  startHoleInput.addEventListener('input', function() {
    beginStartHolePlaybackMotion();
    handleStartHoleInputChange();
  });
  startHoleInput.addEventListener('change', function() {
    beginStartHolePlaybackMotion();
    handleStartHoleInputChange();
    settleStartHolePlaybackMotion();
  });
  startHoleInput.addEventListener('blur', settleStartHolePlaybackMotion);
}
multiplySlider.addEventListener('input', () => {
  var targetIndex = getKidTargetThreadIndex();
  if (targetIndex < 0 || !threads[targetIndex]) return;
  ensureThreadConnectConfig(threads[targetIndex]);
  threads[targetIndex].jumpMode = 'connect';
  threads[targetIndex].connectMultiplier = parseInt(multiplySlider.value, 10);
  updateKidControlValues();
  renderThreadControls();
  syncKidControlsFromSelectedThread();
  redrawForPathChange();
});
widthSlider.addEventListener('input', () => {
  var targetIndex = getKidTargetThreadIndex();
  if (targetIndex < 0) return;
  updateKidControlValues();
  threads[targetIndex].width = parseInt(widthSlider.value, 10);
  renderThreadControls();
  // Stroke width is style-only for the already-determined route.
  redrawAnimationInPlace();
});

animateBtn.addEventListener('click', toggleAnimationPlayback);

discoveryToggleBtn.addEventListener('click', () => {
  discoveryPanel.classList.toggle('open');
  if (discoveryPanel.classList.contains('open')) {
    hasUnseenDiscoveries = false;
  }
  syncDiscoveryToggleButton();
});

closeDiscoveryBtn.addEventListener('click', () => {
  discoveryPanel.classList.remove('open');
  syncDiscoveryToggleButton();
});

if (discoveryPassphraseForm) {
  discoveryPassphraseForm.addEventListener('submit', function(event) {
    event.preventDefault();
    submitDiscoveryPassphraseEntry();
  });
}

gearBtn.addEventListener('click', () => {
  advancedPanel.classList.toggle('open');
  syncAdvancedToggleButton();
});

closeAdvancedBtn.addEventListener('click', () => {
  advancedPanel.classList.remove('open');
  syncAdvancedToggleButton();
});

if (backToStitchingBtn) {
  backToStitchingBtn.addEventListener('click', () => {
    var startPoint = getElementCenterPoint(backToStitchingBtn);
    var endPoint = getElementCenterPoint(experienceInline) || getElementCenterPoint(canvasStage);
    animateReturnToStitchingTrail(startPoint, endPoint);

    window.setTimeout(function() {
      setCurrentExperience('stitching');
      redrawForPathChange();
      discoveryPanel.classList.remove('open');
      syncDiscoveryToggleButton();
    }, 110);
  });
}

document.querySelectorAll('.color-dot').forEach((dot) => {
  dot.addEventListener('click', () => {
    if (!threads.length) return;
    if (dot.id === 'palette-custom-color-btn') return;
    applyExperiencePaletteColorChoice(dot.getAttribute('data-color') || '#1982c4');
    renderThreadControls();
    redrawAnimationInPlace();
  });
});

if (paletteCustomColorBtn && paletteCustomColorInput) {
  function syncPaletteCustomInputFromActiveColor() {
    if (!threads.length) return;
    var initialColor = getActiveTrailColor();
    if (initialColor && initialColor !== 'rainbow') {
      paletteCustomColorInput.value = sanitizeThreadSolidColor(initialColor, paletteCustomColorInput.value || '#1982c4');
    }
  }

  paletteCustomColorBtn.addEventListener('pointerdown', syncPaletteCustomInputFromActiveColor);
  paletteCustomColorBtn.addEventListener('touchstart', syncPaletteCustomInputFromActiveColor, { passive: true });
  paletteCustomColorBtn.addEventListener('mousedown', syncPaletteCustomInputFromActiveColor);

  paletteCustomColorInput.addEventListener('input', (event) => {
    if (!threads.length) return;
    var chosenColor = sanitizeThreadSolidColor(event.target.value, '#1982c4');
    applyExperiencePaletteColorChoice(chosenColor);
    renderThreadControls();
    redrawAnimationInPlace();
  });
}

document.querySelectorAll('.shape-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    setCurrentShape(btn.getAttribute('data-shape') || 'circle');
  });
});

advancedShapeSelect.addEventListener('change', () => {
  setCurrentShape(advancedShapeSelect.value || 'circle');
});

advancedTempoInput.addEventListener('change', () => {
  applyTempoValue(advancedTempoInput.value);
});

kidTempoSlowBtn.addEventListener('click', () => {
  var presets = getKidTempoPresetsForSong(currentSongId);
  applyTempoValue(presets.slow);
});

kidTempoNormalBtn.addEventListener('click', () => {
  var presets = getKidTempoPresetsForSong(currentSongId);
  applyTempoValue(presets.normal);
});

kidTempoFastBtn.addEventListener('click', () => {
  var presets = getKidTempoPresetsForSong(currentSongId);
  applyTempoValue(presets.fast);
});

exportSvgBtn.addEventListener('click', () => {
  openExportOptionsModal();
});

exportConfirmBtn.addEventListener('click', () => {
  runExportFromModalSelection();
});

exportCancelBtn.addEventListener('click', () => {
  closeExportOptionsModal();
});

exportOptionsModal.addEventListener('click', (event) => {
  if (event.target === exportOptionsModal) {
    closeExportOptionsModal();
  }
});

function setPatternSaveFeedback(message, status) {
  if (!patternSaveFeedback) return;
  patternSaveFeedback.textContent = message || '';
  patternSaveFeedback.classList.remove('is-success');
  patternSaveFeedback.classList.remove('is-error');
  if (status === 'success') {
    patternSaveFeedback.classList.add('is-success');
  } else if (status === 'error') {
    patternSaveFeedback.classList.add('is-error');
  }
}

function getPatternPreviewViewportSize() {
  var canvas = document.getElementById('myCanvas');
  if (!canvas || !canvas.getBoundingClientRect) {
    return {
      width: 600,
      height: 600
    };
  }
  var bounds = canvas.getBoundingClientRect();
  var width = Math.max(220, Math.round(Number(bounds.width) || 0));
  var height = Math.max(220, Math.round(Number(bounds.height) || 0));
  return {
    width: width,
    height: height
  };
}

function applyPatternPreviewFrameSizing(frameElement) {
  if (!frameElement || !frameElement.style) return;
  var size = getPatternPreviewViewportSize();
  frameElement.style.setProperty('--pattern-preview-max-width', String(size.width) + 'px');
  frameElement.style.setProperty('--pattern-preview-max-height', String(size.height) + 'px');

  var svg = frameElement.querySelector('svg');
  if (!svg || !svg.style) return;
  svg.style.width = '100%';
  svg.style.height = '100%';
  svg.style.maxWidth = '100%';
  svg.style.maxHeight = '100%';
  svg.style.display = 'block';
}

function openPatternSaveModal() {
  if (!patternSaveModal) return;
  if (currentExperienceId !== 'stitching') {
    alert('Saving user patterns is available only in Stitching.');
    return;
  }
  var previewSvg = (typeof buildCurrentDesignSvgString === 'function')
    ? buildCurrentDesignSvgString({
      includeThreads: true,
      includeGuide: false,
      includePreview: false
    })
    : '';
  if (patternSavePreview) {
    patternSavePreview.innerHTML = previewSvg || '<p>Preview unavailable.</p>';
    applyPatternPreviewFrameSizing(patternSavePreview);
  }
  if (patternSaveNameInput) {
    patternSaveNameInput.value = '';
  }
  if (patternSaveDescriptionInput) {
    patternSaveDescriptionInput.value = '';
  }
  setPatternSaveFeedback('', '');
  patternSaveModal.classList.add('open');
  if (patternSaveNameInput) {
    patternSaveNameInput.focus();
  }
}

function closePatternSaveModal() {
  if (!patternSaveModal) return;
  patternSaveModal.classList.remove('open');
}

function closePatternDetailModal() {
  if (!patternDetailModal) return;
  patternDetailModal.classList.remove('open');
  patternDetailModal.classList.remove('stacked-behind-export');
  if (typeof setPatternLibraryDetailPatternId === 'function') {
    setPatternLibraryDetailPatternId('');
  }
}

function setPatternEditFeedback(message, status) {
  if (!patternEditFeedback) return;
  patternEditFeedback.textContent = message || '';
  patternEditFeedback.classList.remove('is-success');
  patternEditFeedback.classList.remove('is-error');
  if (status === 'success') {
    patternEditFeedback.classList.add('is-success');
  } else if (status === 'error') {
    patternEditFeedback.classList.add('is-error');
  }
}

function openPatternEditModal(record) {
  if (!patternEditModal || !record) return;
  if (patternEditNameInput) {
    patternEditNameInput.value = String(record.patternName || '');
  }
  if (patternEditDescriptionInput) {
    patternEditDescriptionInput.value = String(record.patternDescription || '');
  }
  setPatternEditFeedback('', '');
  patternEditModal.classList.add('open');
  if (patternEditNameInput) {
    patternEditNameInput.focus();
    patternEditNameInput.select();
  }
}

function closePatternEditModal() {
  if (!patternEditModal) return;
  patternEditModal.classList.remove('open');
}

function renderPatternDetailModal(record) {
  if (!record || !patternDetailModal) return;

  var isDiscovery = record.kind === 'discovery';
  var isUnlocked = !isDiscovery || !!(record.isDiscovered || (record.discoveryKey && discoveredShapeKeys[record.discoveryKey]));
  var canLoad = !!(isUnlocked && record.patternUrl && typeof ensurePatternUrlForStitching === 'function' && ensurePatternUrlForStitching(record.patternUrl));
  var canExport = !!(isUnlocked && record.patternUrl);

  if (patternDetailTitle) {
    patternDetailTitle.textContent = String(record.patternName || 'Pattern');
  }

  if (patternDetailStatus) {
    if (isDiscovery && !isUnlocked) {
      patternDetailStatus.textContent = 'Locked discovery. Stitch the recipe to unlock this pattern and travel path.';
    } else if (isDiscovery) {
      patternDetailStatus.textContent = 'Discovery unlocked.';
    } else {
      patternDetailStatus.textContent = 'Saved user pattern.';
    }
  }

  if (patternDetailDescription) {
    patternDetailDescription.textContent = String(record.patternDescription || 'No description.');
  }

  if (patternDetailPreview) {
    if (isUnlocked && record.patternPreviewFull) {
      patternDetailPreview.innerHTML = String(record.patternPreviewFull);
    } else if (record.patternPreviewSmall) {
      patternDetailPreview.innerHTML = String(record.patternPreviewSmall);
    } else {
      patternDetailPreview.innerHTML = '<p>Preview unavailable until discovery.</p>';
    }
    applyPatternPreviewFrameSizing(patternDetailPreview);
  }

  if (patternDetailLoadBtn) {
    patternDetailLoadBtn.disabled = !canLoad;
    patternDetailLoadBtn.setAttribute('aria-disabled', canLoad ? 'false' : 'true');
  }

  if (patternDetailExportJsonBtn) {
    patternDetailExportJsonBtn.disabled = !canExport;
    patternDetailExportJsonBtn.setAttribute('aria-disabled', canExport ? 'false' : 'true');
  }

  if (patternDetailViewExportBtn) {
    patternDetailViewExportBtn.disabled = !canExport;
    patternDetailViewExportBtn.setAttribute('aria-disabled', canExport ? 'false' : 'true');
  }

  if (patternDetailTravelBtn) {
    if (isDiscovery) {
      var travelTarget = String(record.experienceName || 'Experience');
      patternDetailTravelBtn.textContent = isUnlocked ? ('Travel to ' + travelTarget) : ('Locked: ' + travelTarget);
      patternDetailTravelBtn.disabled = !isUnlocked;
      patternDetailTravelBtn.setAttribute('aria-disabled', isUnlocked ? 'false' : 'true');
      patternDetailTravelBtn.style.display = '';
    } else {
      patternDetailTravelBtn.style.display = 'none';
    }
  }

  var allowEdit = !record.isProtected && record.kind === 'user';
  if (patternDetailRenameBtn) {
    patternDetailRenameBtn.textContent = 'Edit Details';
    patternDetailRenameBtn.style.display = allowEdit ? '' : 'none';
  }
  if (patternDetailDeleteBtn) {
    patternDetailDeleteBtn.style.display = allowEdit ? '' : 'none';
  }
}

function openPatternDetailModalById(recordId) {
  if (typeof getPatternRecordById !== 'function' || !patternDetailModal) return;
  var record = getPatternRecordById(recordId);
  if (!record) {
    alert('Pattern not found.');
    return;
  }
  if (typeof setPatternLibraryDetailPatternId === 'function') {
    setPatternLibraryDetailPatternId(record.id);
  }
  renderPatternDetailModal(record);
  patternDetailModal.classList.add('open');
}

window.openPatternDetailModalById = openPatternDetailModalById;

if (kidSaveToggleBtn) {
  kidSaveToggleBtn.addEventListener('click', () => {
    if (patternSaveModal && patternSaveModal.classList.contains('open')) {
      closePatternSaveModal();
      return;
    }
    openPatternSaveModal();
  });
}

if (patternSaveCancelBtn) {
  patternSaveCancelBtn.addEventListener('click', () => {
    closePatternSaveModal();
  });
}

if (patternSaveConfirmBtn) {
  patternSaveConfirmBtn.addEventListener('click', async () => {
    if (typeof saveUserPatternFromCurrentState !== 'function') {
      alert('Pattern library is not available.');
      return;
    }
    var requestedName = patternSaveNameInput ? patternSaveNameInput.value : '';
    var requestedDescription = patternSaveDescriptionInput ? patternSaveDescriptionInput.value : '';
    try {
      await saveUserPatternFromCurrentState(requestedName, requestedDescription);
      setPatternSaveFeedback('Pattern saved.', 'success');
      renderDiscoveryLibrary();
      window.setTimeout(function() {
        closePatternSaveModal();
      }, 180);
    } catch (error) {
      setPatternSaveFeedback((error && error.message) ? error.message : 'Save failed.', 'error');
    }
  });
}

if (patternSaveModal) {
  patternSaveModal.addEventListener('click', (event) => {
    if (event.target === patternSaveModal) {
      closePatternSaveModal();
    }
  });
}

if (kidSaveCancelBtn) {
  kidSaveCancelBtn.addEventListener('click', () => {
    closeKidSaveModal();
  });
}

if (kidSaveImageOptionBtn) {
  kidSaveImageOptionBtn.addEventListener('click', () => {
    var patternId = (typeof getPatternLibraryPendingExportPatternId === 'function')
      ? getPatternLibraryPendingExportPatternId()
      : '';
    if (patternId && typeof getPatternRecordById === 'function') {
      var pattern = getPatternRecordById(patternId);
      if (pattern && pattern.patternUrl) {
        runKidFriendlySaveSelection('image', {
          patternUrl: pattern.patternUrl,
          patternDescription: String(pattern.patternDescription || ''),
          patternName: String(pattern.patternName || '')
        });
        return;
      }
    }
    runKidFriendlySaveSelection('image');
  });
}

if (kidSaveMakeOptionBtn) {
  kidSaveMakeOptionBtn.addEventListener('click', () => {
    var patternId = (typeof getPatternLibraryPendingExportPatternId === 'function')
      ? getPatternLibraryPendingExportPatternId()
      : '';
    if (patternId && typeof getPatternRecordById === 'function') {
      var pattern = getPatternRecordById(patternId);
      if (pattern && pattern.patternUrl) {
        runKidFriendlySaveSelection('make', {
          patternUrl: pattern.patternUrl,
          patternDescription: String(pattern.patternDescription || ''),
          patternName: String(pattern.patternName || '')
        });
        return;
      }
    }
    runKidFriendlySaveSelection('make');
  });
}

if (kidSaveModal) {
  kidSaveModal.addEventListener('click', (event) => {
    if (event.target === kidSaveModal) {
      if (typeof setPatternLibraryPendingExportPatternId === 'function') {
        setPatternLibraryPendingExportPatternId('');
      }
      closeKidSaveModal();
    }
  });
}

if (patternDetailCloseBtn) {
  patternDetailCloseBtn.addEventListener('click', () => {
    closePatternDetailModal();
  });
}

if (patternDetailModal) {
  patternDetailModal.addEventListener('click', (event) => {
    if (event.target === patternDetailModal) {
      closePatternDetailModal();
    }
  });
}

if (patternDetailLoadBtn) {
  function parseExplicitBooleanParam(params, key) {
    if (!params || !key || !params.has(key)) return null;
    var raw = String(params.get(key) || '').trim().toLowerCase();
    if (raw === '1' || raw === 'true' || raw === 'yes' || raw === 'on') return true;
    if (raw === '0' || raw === 'false' || raw === 'no' || raw === 'off') return false;
    return null;
  }

  function getStitchingShowHoleNumbersKey() {
    if (typeof URL_STATE_PARAM_KEYS === 'object' && URL_STATE_PARAM_KEYS && URL_STATE_PARAM_KEYS.stitchingShowHoleNumbers) {
      return String(URL_STATE_PARAM_KEYS.stitchingShowHoleNumbers);
    }
    return 'stitchingShowHoleNumbers';
  }

  function getPatternLoadTargetUrl(record) {
    var baseUrl = String(record && record.patternUrl || '').trim();
    if (!baseUrl) return '';

    // Discovery cards keep their authored playback context; user patterns keep current playback.
    if (record && record.kind === 'discovery') {
      return baseUrl;
    }

    try {
      var parsed = new URL(baseUrl, window.location.href);
      var params = new URLSearchParams(parsed.search || '');
      params.set('song', String(currentSongId || 'bach'));
      params.set('bpm', String(currentAnimationBpm || DEFAULT_ANIMATION_BPM));
      params.set('musicMuted', isMusicMuted ? '1' : '0');
      parsed.search = params.toString();
      return parsed.toString();
    } catch (error) {
      return baseUrl;
    }
  }

  function applyPatternLoadInPlace(loadTargetUrl) {
    try {
      var parsed = new URL(loadTargetUrl, window.location.href);
      var params = new URLSearchParams(parsed.search || '');
      var explicitShowHoleNumbers = parseExplicitBooleanParam(params, getStitchingShowHoleNumbersKey());
      var nextUrl = parsed.pathname + (parsed.search || '');
      if ((window.location.pathname + window.location.search) !== nextUrl) {
        history.replaceState({ appStateVersion: APP_STATE_URL_VERSION }, '', nextUrl);
      }
      applyStateFromCurrentUrl({ forceUrlSync: false });

      // Preserve explicit saved stitching toggle intent for in-place user-pattern loads.
      if (explicitShowHoleNumbers !== null) {
        showHoleNumbers = explicitShowHoleNumbers;
        if (typeof syncHoleNumberToggles === 'function') {
          syncHoleNumberToggles();
        }
        if (typeof redrawForPathChange === 'function') {
          redrawForPathChange();
        }
      }
      return true;
    } catch (error) {
      return false;
    }
  }

  patternDetailLoadBtn.addEventListener('click', () => {
    if (typeof getPatternLibraryDetailPatternId !== 'function' || typeof getPatternRecordById !== 'function') return;
    var patternId = getPatternLibraryDetailPatternId();
    var record = getPatternRecordById(patternId);
    if (!record || !record.patternUrl) return;
    if (typeof ensurePatternUrlForStitching === 'function' && !ensurePatternUrlForStitching(record.patternUrl)) {
      alert('Saved pattern URL is invalid for Stitching load.');
      return;
    }
    var loadTargetUrl = getPatternLoadTargetUrl(record);
    if (!loadTargetUrl) return;

    // Keep discovery behavior as hard navigation; load user patterns in-place to preserve music position.
    if (record.kind !== 'discovery' && applyPatternLoadInPlace(loadTargetUrl)) {
      closePatternDetailModal();
      return;
    }

    window.location.href = loadTargetUrl;
  });
}

if (patternDetailViewExportBtn) {
  patternDetailViewExportBtn.addEventListener('click', () => {
    if (typeof getPatternLibraryDetailPatternId !== 'function' || typeof getPatternRecordById !== 'function') return;
    var patternId = getPatternLibraryDetailPatternId();
    var record = getPatternRecordById(patternId);
    if (!record || !record.patternUrl) return;
    if (typeof setPatternLibraryPendingExportPatternId === 'function') {
      setPatternLibraryPendingExportPatternId(record.id);
    }
    openKidSaveModal();
  });
}

function recordUiRuntimeError(eventName, details) {
  if (typeof window.recordPackagedRuntimeError !== 'function') return;
  try {
    window.recordPackagedRuntimeError(eventName, details || {});
  } catch (error) {
    // Keep UI flows resilient when diagnostics logging fails.
  }
}

if (patternDetailExportJsonBtn) {
  patternDetailExportJsonBtn.addEventListener('click', async () => {
    if (typeof getPatternLibraryDetailPatternId !== 'function' || typeof getPatternRecordById !== 'function' || typeof exportSinglePatternToJsonFile !== 'function') return;
    var patternId = getPatternLibraryDetailPatternId();
    var record = getPatternRecordById(patternId);
    if (!record || !record.patternUrl) return;
    try {
      await exportSinglePatternToJsonFile(record.id);
    } catch (error) {
      recordUiRuntimeError('pattern-library.export.single.failed', {
        patternId: record.id,
        error: error && error.message ? String(error.message) : 'Pattern export failed.'
      });
      alert((error && error.message) ? error.message : 'Pattern export failed.');
    }
  });
}

if (patternDetailTravelBtn) {
  patternDetailTravelBtn.addEventListener('click', () => {
    if (typeof getPatternLibraryDetailPatternId !== 'function' || typeof getPatternRecordById !== 'function') return;
    var patternId = getPatternLibraryDetailPatternId();
    var record = getPatternRecordById(patternId);
    if (!record || record.kind !== 'discovery') return;
    var unlocked = !!(record.isDiscovered || (record.discoveryKey && discoveredShapeKeys[record.discoveryKey]));
    if (!unlocked) return;
    var experienceId = resolveExperienceId(record.experienceName);
    if (!experienceId) {
      alert(record.experienceName + ' experience is not available yet, but this travel path is now reserved in the discovery library.');
      return;
    }
    if (!isExperienceAccessible(experienceId)) {
      alert(record.experienceName + ' is currently gated while nested-frame rosette support is under development.');
      return;
    }
    if ((record.discoveryKey === 'rosette8' || record.discoveryKey === 'rosette12') && experienceId === 'mashrabiya') {
      mashrabiyaFold = (record.discoveryKey === 'rosette8') ? 8 : 12;
      persistMashrabiyaStateCache();
    }
    setCurrentExperience(experienceId);
    redrawForPathChange();
    closePatternDetailModal();
    discoveryPanel.classList.remove('open');
    syncDiscoveryToggleButton();
  });
}

if (patternDetailRenameBtn) {
  patternDetailRenameBtn.addEventListener('click', async () => {
    if (typeof getPatternLibraryDetailPatternId !== 'function' || typeof getPatternRecordById !== 'function') return;
    var patternId = getPatternLibraryDetailPatternId();
    var record = getPatternRecordById(patternId);
    if (!record || record.kind !== 'user' || record.isProtected) return;
    openPatternEditModal(record);
  });
}

if (patternEditCancelBtn) {
  patternEditCancelBtn.addEventListener('click', () => {
    closePatternEditModal();
  });
}

if (patternEditModal) {
  patternEditModal.addEventListener('click', (event) => {
    if (event.target === patternEditModal) {
      closePatternEditModal();
    }
  });
}

if (patternEditConfirmBtn) {
  patternEditConfirmBtn.addEventListener('click', async () => {
    if (typeof getPatternLibraryDetailPatternId !== 'function' || typeof getPatternRecordById !== 'function' || typeof renameUserPattern !== 'function' || typeof updateUserPatternDescription !== 'function') return;
    var patternId = getPatternLibraryDetailPatternId();
    var record = getPatternRecordById(patternId);
    if (!record || record.kind !== 'user' || record.isProtected) return;

    var nextName = patternEditNameInput ? patternEditNameInput.value : String(record.patternName || '');
    var nextDescription = patternEditDescriptionInput ? patternEditDescriptionInput.value : String(record.patternDescription || '');
    var currentDescription = String(record.patternDescription || '');

    try {
      var updated = record;
      if (String(nextName) !== String(record.patternName || '')) {
        updated = await renameUserPattern(record.id, nextName);
      }
      if (String(nextDescription) !== currentDescription) {
        updated = await updateUserPatternDescription(record.id, nextDescription);
      }
      renderPatternDetailModal(updated);
      renderDiscoveryLibrary();
      closePatternEditModal();
    } catch (error) {
      setPatternEditFeedback((error && error.message) ? error.message : 'Pattern update failed.', 'error');
    }
  });
}

if (patternDetailDeleteBtn) {
  patternDetailDeleteBtn.addEventListener('click', async () => {
    if (typeof getPatternLibraryDetailPatternId !== 'function' || typeof getPatternRecordById !== 'function' || typeof deleteUserPattern !== 'function') return;
    var patternId = getPatternLibraryDetailPatternId();
    var record = getPatternRecordById(patternId);
    if (!record || record.kind !== 'user' || record.isProtected) return;
    var confirmed = window.confirm('Delete this saved pattern?');
    if (!confirmed) return;
    try {
      await deleteUserPattern(record.id);
      closePatternDetailModal();
      renderDiscoveryLibrary();
    } catch (error) {
      alert((error && error.message) ? error.message : 'Delete failed.');
    }
  });
}

if (patternLibraryExportBtn) {
  patternLibraryExportBtn.addEventListener('click', async () => {
    if (typeof exportPatternLibraryToJsonFile !== 'function') return;
    try {
      await exportPatternLibraryToJsonFile();
    } catch (error) {
      recordUiRuntimeError('pattern-library.export.library.failed', {
        error: error && error.message ? String(error.message) : 'Library export failed.'
      });
      alert((error && error.message) ? error.message : 'Library export failed.');
    }
  });
}

if (patternLibraryImportBtn || patternLibraryImportPatternBtn) {
  function decodeImportedJsonText(importResult) {
    if (!importResult) return '';
    if (typeof importResult.text === 'string' && importResult.text) {
      return importResult.text;
    }
    if (importResult.bytes && importResult.bytes.length && typeof TextDecoder !== 'undefined') {
      try {
        return new TextDecoder('utf-8').decode(importResult.bytes);
      } catch (error) {
        return '';
      }
    }
    return '';
  }

  function requestImportJsonViaFallbackInput() {
    return new Promise(function(resolve, reject) {
      if (!patternLibraryImportInput) {
        reject(new Error('Pattern library import is unavailable.'));
        return;
      }

      function cleanup() {
        patternLibraryImportInput.removeEventListener('change', handleChange);
        patternLibraryImportInput.removeEventListener('cancel', handleCancel);
      }

      async function handleChange() {
        try {
          var file = patternLibraryImportInput.files && patternLibraryImportInput.files[0];
          if (!file) {
            cleanup();
            resolve(null);
            return;
          }
          var text = await file.text();
          cleanup();
          resolve(text);
        } catch (error) {
          cleanup();
          reject(error);
        } finally {
          patternLibraryImportInput.value = '';
        }
      }

      function handleCancel() {
        cleanup();
        resolve(null);
      }

      patternLibraryImportInput.addEventListener('change', handleChange);
      patternLibraryImportInput.addEventListener('cancel', handleCancel);
      patternLibraryImportInput.click();
    });
  }

  async function requestImportJsonText(importMode) {
    if (window.platformServices && typeof window.platformServices.openFile === 'function') {
      var openResult = await window.platformServices.openFile({
        mimeTypes: ['application/json'],
        inputElement: patternLibraryImportInput || null
      });
      if (!openResult || openResult.status === 'cancel') {
        return null;
      }
      if (openResult.status !== 'success') {
        throw new Error(openResult.error || 'Pattern library import failed.');
      }
      var jsonText = decodeImportedJsonText(openResult);
      if (!jsonText) {
        throw new Error('Unable to read import file.');
      }
      return jsonText;
    }
    return requestImportJsonViaFallbackInput(importMode);
  }

  async function runPatternLibraryImportFromFile(importMode) {
    var mode = importMode === 'single' ? 'single' : 'any';
    try {
      var text = await requestImportJsonText(mode);
      if (text === null) {
        return;
      }
      if (typeof importPatternLibraryFromJsonText !== 'function') {
        throw new Error('Pattern library import is unavailable.');
      }
      var result = await importPatternLibraryFromJsonText(text, { allowedMode: mode });
      renderDiscoveryLibrary();
      var label = (result && result.importMode === 'single') ? 'Pattern import complete.' : 'Library import complete.';
      var summary = label + ' Added: ' + String(result && result.importedCount || 0) + ', updated: ' + String(result && result.updatedCount || 0) + ', skipped: ' + String(result && result.skippedCount || 0) + '.';
      alert(summary);
    } catch (error) {
      recordUiRuntimeError('pattern-library.import.failed', {
        mode: mode,
        error: error && error.message ? String(error.message) : 'Library import failed.'
      });
      var fallbackLabel = mode === 'single' ? 'Pattern import failed.' : 'Library import failed.';
      alert((error && error.message) ? error.message : fallbackLabel);
    }
  }

  if (patternLibraryImportBtn) {
    patternLibraryImportBtn.addEventListener('click', () => {
      runPatternLibraryImportFromFile('any');
    });
  }

  if (patternLibraryImportPatternBtn) {
    patternLibraryImportPatternBtn.addEventListener('click', () => {
      runPatternLibraryImportFromFile('single');
    });
  }
}

if (experienceAcknowledgmentsToggle) {
  experienceAcknowledgmentsToggle.addEventListener('click', () => {
    triggerAcknowledgmentsViewerOpen();
  });
}

if (experienceSewingCardsToggle) {
  experienceSewingCardsToggle.addEventListener('click', () => {
    if (typeof triggerSewingCardsViewerOpen === 'function') {
      triggerSewingCardsViewerOpen();
    }
  });
}

if (sewingCardsCloseBtn) {
  sewingCardsCloseBtn.addEventListener('click', () => {
    if (typeof closeSewingCardsViewer === 'function') {
      closeSewingCardsViewer();
    }
    if (experienceSewingCardsToggle) {
      experienceSewingCardsToggle.focus();
    }
  });
}

if (sewingCardsModal) {
  sewingCardsModal.addEventListener('click', (event) => {
    if (event.target === sewingCardsModal && typeof closeSewingCardsViewer === 'function') {
      closeSewingCardsViewer();
    }
  });
}

if (acknowledgmentsCloseBtn) {
  acknowledgmentsCloseBtn.addEventListener('click', () => {
    closeAcknowledgmentsViewer();
    if (experienceAcknowledgmentsToggle) {
      experienceAcknowledgmentsToggle.focus();
    }
  });
}

if (acknowledgmentsModal) {
  acknowledgmentsModal.addEventListener('click', (event) => {
    if (event.target === acknowledgmentsModal) {
      closeAcknowledgmentsViewer();
    }
  });
}

if (acknowledgmentsPrevBtn) {
  acknowledgmentsPrevBtn.addEventListener('click', () => {
    var lines = acknowledgmentsLinesCache && acknowledgmentsLinesCache.length
      ? acknowledgmentsLinesCache
      : ACKNOWLEDGMENTS_FALLBACK_LINES;
    if (!lines.length) return;
    acknowledgmentsViewerState.lineIndex = Math.max(0, acknowledgmentsViewerState.lineIndex - 1);
    renderAcknowledgmentsLine(lines);
    if (acknowledgmentsViewerState.autoPlay) {
      scheduleAcknowledgmentsAutoplayTick(lines);
    }
  });
}

if (acknowledgmentsNextBtn) {
  acknowledgmentsNextBtn.addEventListener('click', () => {
    var lines = acknowledgmentsLinesCache && acknowledgmentsLinesCache.length
      ? acknowledgmentsLinesCache
      : ACKNOWLEDGMENTS_FALLBACK_LINES;
    if (!lines.length) return;
    acknowledgmentsViewerState.lineIndex = Math.min(lines.length - 1, acknowledgmentsViewerState.lineIndex + 1);
    renderAcknowledgmentsLine(lines);
    if (acknowledgmentsViewerState.autoPlay) {
      scheduleAcknowledgmentsAutoplayTick(lines);
    }
  });
}

if (acknowledgmentsRestartBtn) {
  acknowledgmentsRestartBtn.addEventListener('click', () => {
    var lines = acknowledgmentsLinesCache && acknowledgmentsLinesCache.length
      ? acknowledgmentsLinesCache
      : ACKNOWLEDGMENTS_FALLBACK_LINES;
    acknowledgmentsViewerState.lineIndex = 0;
    renderAcknowledgmentsLine(lines);
    if (acknowledgmentsViewerState.autoPlay) {
      scheduleAcknowledgmentsAutoplayTick(lines);
    }
  });
}

if (acknowledgmentsAutoplayBtn) {
  acknowledgmentsAutoplayBtn.addEventListener('click', () => {
    var lines = acknowledgmentsLinesCache && acknowledgmentsLinesCache.length
      ? acknowledgmentsLinesCache
      : ACKNOWLEDGMENTS_FALLBACK_LINES;
    acknowledgmentsViewerState.autoPlay = !acknowledgmentsViewerState.autoPlay;
    syncAcknowledgmentsControls(lines.length);
    scheduleAcknowledgmentsAutoplayTick(lines);
  });
}

window.addEventListener('message', function(event) {
  if (!event || !event.data) return;
  if (event.source && experienceInfoHtmlFrame && event.source !== experienceInfoHtmlFrame.contentWindow) {
    return;
  }
  var data = event.data;
  if (typeof data === 'string') {
    if (data === 'stitchlab-open-acknowledgments') {
      triggerAcknowledgmentsViewerOpen();
    } else if (data === 'stitchlab-open-sewing-cards' && typeof triggerSewingCardsViewerOpen === 'function') {
      triggerSewingCardsViewerOpen();
    }
    return;
  }
  if (typeof data !== 'object' || data === null) return;

  if (data.type === 'stitchlab-about-narration-text' || data.type === 'stitchlab-about-narration-response') {
    var bridgedText = cacheAboutNarrationBridgeText(data.path || '', data.text || '');
    if (data.type === 'stitchlab-about-narration-response') {
      var requestId = typeof data.requestId === 'string' ? data.requestId : '';
      var pending = requestId ? aboutNarrationBridgePendingByRequestId[requestId] : null;
      if (pending) {
        delete aboutNarrationBridgePendingByRequestId[requestId];
        var expectedPath = pending.expectedPath || '';
        var responsePath = normalizeLoadedAboutDocPath(data.path || '');
        if (!bridgedText) {
          pending.reject(new Error('Narration bridge response had no text'));
        } else if (expectedPath && responsePath && expectedPath !== responsePath) {
          pending.reject(new Error('Narration bridge response path mismatch'));
        } else {
          pending.resolve(bridgedText);
        }
      }
    }
    return;
  }

  if (data.type === 'stitchlab-open-acknowledgments') {
    triggerAcknowledgmentsViewerOpen(!!data.autoPlay);
    return;
  }

  if (data.type === 'stitchlab-open-sewing-cards' && typeof triggerSewingCardsViewerOpen === 'function') {
    triggerSewingCardsViewerOpen();
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (patternDetailModal && patternDetailModal.classList.contains('open')) {
    closePatternDetailModal();
    return;
  }
  if (patternSaveModal && patternSaveModal.classList.contains('open')) {
    closePatternSaveModal();
    return;
  }
  if (acknowledgmentsModal && acknowledgmentsModal.classList.contains('open')) {
    closeAcknowledgmentsViewer();
    return;
  }
  if (sewingCardsModal && sewingCardsModal.classList.contains('open')) {
    if (typeof closeSewingCardsViewer === 'function') {
      closeSewingCardsViewer();
    }
    if (experienceSewingCardsToggle) {
      experienceSewingCardsToggle.focus();
    }
    return;
  }
  if (kidSaveModal.classList.contains('open')) {
    closeKidSaveModal();
    return;
  }
  if (exportOptionsModal.classList.contains('open')) {
    closeExportOptionsModal();
    return;
  }
  if (!experienceInfoPanel.hasAttribute('hidden')) {
    syncExperienceInfoPanel(false);
    experienceInfoToggle.focus();
    return;
  }
  if (advancedPanel.classList.contains('open')) {
    advancedPanel.classList.remove('open');
    syncAdvancedToggleButton();
    return;
  }
  if (discoveryPanel.classList.contains('open')) {
    discoveryPanel.classList.remove('open');
    syncDiscoveryToggleButton();
    return;
  }
});

if (addThreadBtn) {
  addThreadBtn.addEventListener('click', () => {
    if (!canAddMoreThreads()) {
      alertThreadLimitReached();
      return;
    }
    threads.push(buildMagicThread());
    selectedThreadIndex = threads.length - 1;
    renderThreadControls();
    syncKidControlsFromSelectedThread();
    redrawForPathChange();
  });
}

if (triangulaColorScopeSelect) {
  triangulaColorScopeSelect.addEventListener('change', () => {
    triangulaColorMode = triangulaColorScopeSelect.value || 'all';
    if (currentExperienceId === 'triangula' && triangulaConstructionMode === 'shrink-duplicate') {
      var activeColor = normalizeTriangulaFillColor(
        triangulaSourceColor,
        triangulaBandColors.band1
      );
      if (triangulaColorMode === 'band-1') {
        triangulaBandColors.band1 = activeColor;
      } else if (triangulaColorMode === 'band-2') {
        triangulaBandColors.band2 = activeColor;
      } else if (triangulaColorMode === 'band-4') {
        triangulaBandColors.band4 = activeColor;
      }
    }
    persistTriangulaStateCache();
    syncTriangulaControls();
    redrawAnimationInPlace();
  });
}

if (triangulaConstructionModeSelect) {
  triangulaConstructionModeSelect.addEventListener('change', () => {
    triangulaConstructionMode = triangulaConstructionModeSelect.value || 'shrink-duplicate';
    persistTriangulaStateCache();
    syncTriangulaControls();
    redrawForPathChange();
  });
}

if (triangulaStartSlider) {
  triangulaStartSlider.addEventListener('input', () => {
    var startCountFromSlider = getTriangulaCountFromSliderIndex(triangulaStartSlider.value, 'start', triangulaStartCount);
    applyTriangulaCountUpdate(startCountFromSlider, triangulaTargetCount, true);
  });
  triangulaStartSlider.addEventListener('change', () => {
    var startCountFromSlider = getTriangulaCountFromSliderIndex(triangulaStartSlider.value, 'start', triangulaStartCount);
    applyTriangulaCountUpdate(startCountFromSlider, triangulaTargetCount, false);
    settleSliderMotion(triangulaStartSlider);
  });
}

if (triangulaTargetSlider) {
  triangulaTargetSlider.addEventListener('input', () => {
    var targetCountFromSlider = getTriangulaCountFromSliderIndex(triangulaTargetSlider.value, 'target', triangulaTargetCount);
    applyTriangulaCountUpdate(triangulaStartCount, targetCountFromSlider, true);
  });
  triangulaTargetSlider.addEventListener('change', () => {
    var targetCountFromSlider = getTriangulaCountFromSliderIndex(triangulaTargetSlider.value, 'target', triangulaTargetCount);
    applyTriangulaCountUpdate(triangulaStartCount, targetCountFromSlider, false);
    settleSliderMotion(triangulaTargetSlider);
  });
}

if (triangulaFitModeSelect) {
  triangulaFitModeSelect.addEventListener('change', () => {
    triangulaFitMode = triangulaFitModeSelect.value || 'dynamic';
    syncTriangulaControls();
    redrawAnimationInPlace();
  });
}

if (triangulaFractalModeSelect) {
  triangulaFractalModeSelect.addEventListener('change', () => {
    triangulaFractalMode = triangulaFractalModeSelect.value === 'parallel' ? 'parallel' : 'series';
    syncTriangulaControls();
    redrawForPathChange();
  });
}

if (squarusOrderSelect) {
  squarusOrderSelect.addEventListener('change', () => {
    squarusOrder = parseBoundedInt(squarusOrderSelect.value, 1, 6, squarusOrder);
    var maxPieces = getSquarusTotalPiecesForOrder(squarusOrder);
    squarusPieceCount = normalizeSquarusPieceCount(maxPieces, maxPieces, squarusOrder);
    syncSquarusControls();
    redrawForPathChange();
  });
}

if (squarusOrderInlineSelect) {
  squarusOrderInlineSelect.addEventListener('change', () => {
    squarusOrder = parseBoundedInt(squarusOrderInlineSelect.value, 1, 6, squarusOrder);
    var maxPieces = getSquarusTotalPiecesForOrder(squarusOrder);
    squarusPieceCount = normalizeSquarusPieceCount(maxPieces, maxPieces, squarusOrder);
    syncSquarusControls();
    redrawForPathChange();
  });
}

if (squarusLayoutSelect) {
  squarusLayoutSelect.addEventListener('change', () => {
    squarusLayout = squarusLayoutSelect.value || 'grid-packing';
    syncSquarusControls();
    redrawForPathChange();
  });
}

if (squarusLayoutInlineSelect) {
  squarusLayoutInlineSelect.addEventListener('change', () => {
    squarusLayout = squarusLayoutInlineSelect.value || 'grid-packing';
    syncSquarusControls();
    redrawForPathChange();
  });
}

if (squarusContactModeInlineSelect) {
  squarusContactModeInlineSelect.addEventListener('change', () => {
    squarusContactMode = sanitizeSquarusContactMode(squarusContactModeInlineSelect.value, squarusContactMode);
    syncSquarusControls();
    redrawForPathChange();
  });
}

if (squarusAnimationModeSelect) {
  squarusAnimationModeSelect.addEventListener('change', () => {
    squarusAnimationMode = sanitizeSquarusAnimationMode(squarusAnimationModeSelect.value, squarusAnimationMode);
    syncSquarusControls();
    redrawForPathChange();
  });
}

if (squarusContactModeSelect) {
  squarusContactModeSelect.addEventListener('change', () => {
    squarusContactMode = sanitizeSquarusContactMode(squarusContactModeSelect.value, squarusContactMode);
    syncSquarusControls();
    redrawForPathChange();
  });
}

if (squarusPieceCountSlider) {
  squarusPieceCountSlider.addEventListener('input', () => {
    squarusPieceCount = normalizeSquarusPieceCount(squarusPieceCountSlider.value, squarusPieceCount, squarusOrder);
    syncSquarusControls();
    redrawForPathChange();
  });
  squarusPieceCountSlider.addEventListener('change', () => {
    squarusPieceCount = normalizeSquarusPieceCount(squarusPieceCountSlider.value, squarusPieceCount, squarusOrder);
    syncSquarusControls();
    settleSliderMotion(squarusPieceCountSlider);
  });
}

function randomizeSquarusSequenceSeed() {
  var maxIndex = getSquarusSequenceMaxIndex(squarusOrder);
  if (maxIndex <= 0) {
    squarusSequenceSeed = 0;
  } else if (parseBoundedInt(squarusOrder, 1, 6, squarusOrder) <= 4) {
    squarusSequenceSeed = Math.floor(Math.random() * (maxIndex + 1));
  } else {
    squarusSequenceSeed = Math.floor(Math.random() * maxIndex) + 1;
  }
  syncSquarusControls();
  redrawForPathChange();
}

if (squarusSequenceSlider) {
  squarusSequenceSlider.addEventListener('input', () => {
    squarusSequenceSeed = normalizeSquarusSequenceSeed(squarusSequenceSlider.value, squarusSequenceSeed, squarusOrder);
    syncSquarusControls();
    redrawForPathChange();
  });
  squarusSequenceSlider.addEventListener('change', () => {
    squarusSequenceSeed = normalizeSquarusSequenceSeed(squarusSequenceSlider.value, squarusSequenceSeed, squarusOrder);
    syncSquarusControls();
    settleSliderMotion(squarusSequenceSlider);
  });
}

if (squarusSequenceNumberInput) {
  squarusSequenceNumberInput.addEventListener('input', () => {
    squarusSequenceSeed = normalizeSquarusSequenceSeed(squarusSequenceNumberInput.value, squarusSequenceSeed, squarusOrder);
    syncSquarusControls();
    redrawForPathChange();
  });
}

if (squarusSequenceRandomizeBtn) {
  squarusSequenceRandomizeBtn.addEventListener('click', () => {
    randomizeSquarusSequenceSeed();
  });
}

if (squarusSequenceRandomizeAdvancedBtn) {
  squarusSequenceRandomizeAdvancedBtn.addEventListener('click', () => {
    randomizeSquarusSequenceSeed();
  });
}

if (mashrabiyaFoldSelect) {
  mashrabiyaFoldSelect.addEventListener('change', () => {
    mashrabiyaFold = sanitizeMashrabiyaFold(mashrabiyaFoldSelect.value, mashrabiyaFold);
    syncMashrabiyaControls();
    redrawForPathChange();
  });
}

if (mashrabiyaFillBorderSlider) {
  mashrabiyaFillBorderSlider.addEventListener('input', () => {
    mashrabiyaFillBorderWidth = sanitizeMashrabiyaFillBorderWidth(mashrabiyaFillBorderSlider.value, mashrabiyaFillBorderWidth);
    syncMashrabiyaControls();
    redrawAnimationInPlace();
  });
}

if (mashrabiyaKeepConstructionLinesInput) {
  mashrabiyaKeepConstructionLinesInput.addEventListener('change', () => {
    mashrabiyaKeepConstructionLines = !!mashrabiyaKeepConstructionLinesInput.checked;
    syncMashrabiyaControls();
    redrawAnimationInPlace();
  });
}

if (advancedMashrabiyaFillBorderInput) {
  advancedMashrabiyaFillBorderInput.addEventListener('input', () => {
    if (advancedMashrabiyaFillBorderInput.value === '') return;
    mashrabiyaFillBorderWidth = sanitizeMashrabiyaFillBorderWidth(advancedMashrabiyaFillBorderInput.value, mashrabiyaFillBorderWidth);
    syncMashrabiyaControls();
    redrawAnimationInPlace();
  });
  advancedMashrabiyaFillBorderInput.addEventListener('change', () => {
    mashrabiyaFillBorderWidth = sanitizeMashrabiyaFillBorderWidth(advancedMashrabiyaFillBorderInput.value, mashrabiyaFillBorderWidth);
    syncMashrabiyaControls();
    redrawAnimationInPlace();
  });
}

if (mashrabiyaStarColorInput) {
  mashrabiyaStarColorInput.addEventListener('input', () => {
    mashrabiyaStarColor = sanitizeHexColor(mashrabiyaStarColorInput.value, mashrabiyaStarColor);
    syncMashrabiyaControls();
    redrawAnimationInPlace();
  });
}

if (mashrabiyaPetalColorInput) {
  mashrabiyaPetalColorInput.addEventListener('input', () => {
    mashrabiyaPetalColor = sanitizeHexColor(mashrabiyaPetalColorInput.value, mashrabiyaPetalColor);
    syncMashrabiyaControls();
    redrawAnimationInPlace();
  });
}

if (mashrabiyaPointColorInput) {
  mashrabiyaPointColorInput.addEventListener('input', () => {
    mashrabiyaPointColor = sanitizeHexColor(mashrabiyaPointColorInput.value, mashrabiyaPointColor);
    syncMashrabiyaControls();
    redrawAnimationInPlace();
  });
}

kidThreadToggle.addEventListener('click', () => {
  var isOpen = !kidThreadMenu.hasAttribute('hidden');
  if (isOpen) {
    kidThreadMenu.setAttribute('hidden', '');
    kidThreadToggle.setAttribute('aria-expanded', 'false');
  } else {
    kidThreadMenu.removeAttribute('hidden');
    kidThreadToggle.setAttribute('aria-expanded', 'true');
  }
});

kidSongToggle.addEventListener('click', () => {
  if (kidSongToggle.disabled) return;
  if (hasUnseenSongUnlock) {
    hasUnseenSongUnlock = false;
  }
  var isOpen = !kidSongMenu.hasAttribute('hidden');
  if (isOpen) {
    kidSongMenu.setAttribute('hidden', '');
    kidSongToggle.setAttribute('aria-expanded', 'false');
    kidSongToggle.classList.remove('is-active');
  } else {
    kidSongMenu.removeAttribute('hidden');
    kidSongToggle.setAttribute('aria-expanded', 'true');
    kidSongToggle.classList.add('is-active');
  }
  syncSongPickerToggleButton();
});

kidThreadMenu.addEventListener('click', (event) => {
  var option = event.target.closest('.kid-thread-option');
  if (!option) return;
  var nextIndex = parseInt(option.dataset.index, 10);
  if (!isFinite(nextIndex) || nextIndex < 0 || nextIndex >= threads.length) return;
  selectedThreadIndex = nextIndex;
  kidThreadMenu.setAttribute('hidden', '');
  kidThreadToggle.setAttribute('aria-expanded', 'false');
  renderThreadControls();
  syncKidControlsFromSelectedThread();
});

kidSongMenu.addEventListener('click', (event) => {
  var option = event.target.closest('.kid-song-option');
  if (!option) return;
  var songId = option.dataset.songId;
  if (!songId) return;
  kidSongMenu.setAttribute('hidden', '');
  kidSongToggle.setAttribute('aria-expanded', 'false');
  kidSongToggle.classList.remove('is-active');
  syncSongPickerToggleButton();
  setCurrentSong(songId);
});


if (onboardingHelpBtn) {
  onboardingHelpBtn.addEventListener('click', function() {
    if (onboardingTour && !onboardingTour.hidden) {
      handleOnboardingTourSkip();
      return;
    }
    startOnboardingTour();
  });
}

if (onboardingDismissBtn) {
  onboardingDismissBtn.addEventListener('click', function() {
    dismissOnboardingQuickStart();
    dismissOnboardingHints();
  });
}

if (onboardingStartTourBtn) {
  onboardingStartTourBtn.addEventListener('click', function() {
    setOnboardingStatePatch({ quickStartDismissed: true });
    startOnboardingTour();
  });
}

if (onboardingTourNextBtn) {
  onboardingTourNextBtn.addEventListener('click', handleOnboardingTourNext);
}

if (onboardingTourPrevBtn) {
  onboardingTourPrevBtn.addEventListener('click', handleOnboardingTourPrev);
}

if (onboardingTourSkipBtn) {
  onboardingTourSkipBtn.addEventListener('click', handleOnboardingTourSkip);
}

if (onboardingTourOptOutInput) {
  onboardingTourOptOutInput.addEventListener('change', function() {
    setOnboardingTutorialOptOutPreference(!!onboardingTourOptOutInput.checked);
  });
}

if (onboardingTourHearBtn) {
  onboardingTourHearBtn.addEventListener('click', function(event) {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    toggleOnboardingTourNarration();
  });
}

if (onboardingTourHearAllBtn) {
  onboardingTourHearAllBtn.addEventListener('click', function(event) {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    toggleOnboardingTourHearAll();
  });
}

if (onboardingHintShapeHearBtn) {
  onboardingHintShapeHearBtn.addEventListener('click', function(event) {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    toggleOnboardingHintNarration(onboardingHintShape, onboardingHintShapeHearBtn);
  });
}

if (onboardingHintHolesHearBtn) {
  onboardingHintHolesHearBtn.addEventListener('click', function(event) {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    toggleOnboardingHintNarration(onboardingHintHoles, onboardingHintHolesHearBtn);
  });
}

if (onboardingHintPlayHearBtn) {
  onboardingHintPlayHearBtn.addEventListener('click', function(event) {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    toggleOnboardingHintNarration(onboardingHintPlay, onboardingHintPlayHearBtn);
  });
}

if (onboardingHintsLayer) {
  onboardingHintsLayer.addEventListener('click', function(event) {
    if (!event || !event.target || !event.target.closest) return;
    var nextButton = event.target.closest('.onboarding-hint-next-btn');
    if (nextButton) {
      event.preventDefault();
      event.stopPropagation();
      advanceOnboardingHintStep();
      return;
    }

    var startTourButton = event.target.closest('.onboarding-hint-start-tour-btn');
    if (startTourButton) {
      event.preventDefault();
      event.stopPropagation();
      setOnboardingStatePatch({ quickStartDismissed: true });
      startOnboardingTour();
      return;
    }

    var button = event.target.closest('.onboarding-hint-hear-btn');
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    if (button.id === 'onboarding-hint-shape-hear') {
      toggleOnboardingHintNarration(onboardingHintShape, button);
      return;
    }
    if (button.id === 'onboarding-hint-holes-hear') {
      toggleOnboardingHintNarration(onboardingHintHoles, button);
      return;
    }
    if (button.id === 'onboarding-hint-play-hear') {
      toggleOnboardingHintNarration(onboardingHintPlay, button);
    }
  });
}

window.addEventListener('resize', refreshOnboardingOverlayPositions);

window.addEventListener('orientationchange', function() {
  window.setTimeout(refreshOnboardingOverlayPositions, 120);
});

document.addEventListener('pointerdown', markOnboardingInteractionFromEvent, true);
document.addEventListener('touchstart', markOnboardingInteractionFromEvent, true);
document.addEventListener('mousedown', markOnboardingInteractionFromEvent, true);
document.addEventListener('click', markOnboardingInteractionFromEvent, true);
document.addEventListener('input', markOnboardingInteractionFromEvent, true);
document.addEventListener('change', markOnboardingInteractionFromEvent, true);
document.addEventListener('keydown', function(event) {
  if (!event) return;
  if (event.key === 'Tab' || event.key === 'Shift' || event.key === 'Control' || event.key === 'Alt' || event.key === 'Meta') {
    return;
  }
  markOnboardingInteractionFromEvent(event);
}, true);

shapeButtons.forEach(function(btn) {
  btn.addEventListener('click', markOnboardingInteraction);
});

if (holesSlider) {
  holesSlider.addEventListener('input', markOnboardingInteraction);
}

if (jumpSlider) {
  jumpSlider.addEventListener('input', markOnboardingInteraction);
}

if (animateBtn) {
  animateBtn.addEventListener('click', markOnboardingInteraction);
}

var STARTUP_SPLASH_POLICY_STORAGE_KEY = 'stitchlab.startupSplashPolicy.v1';

function getDefaultStartupSplashPolicy() {
  return {
    splashMode: 'always',
    lastOpenedPatternRef: null,
    lastOpenedAt: ''
  };
}

function normalizeStartupSplashMode(modeValue) {
  var mode = String(modeValue || '').trim().toLowerCase();
  return mode === 'disabled' ? 'disabled' : 'always';
}

function readStartupSplashPolicy() {
  var fallback = getDefaultStartupSplashPolicy();
  if (!appStateStorage || typeof appStateStorage.getItem !== 'function') {
    return fallback;
  }
  var raw = appStateStorage.getItem(STARTUP_SPLASH_POLICY_STORAGE_KEY);
  if (!raw) return fallback;
  try {
    var parsed = JSON.parse(String(raw));
    var policy = getDefaultStartupSplashPolicy();
    policy.splashMode = normalizeStartupSplashMode(parsed && parsed.splashMode);
    if (parsed && parsed.lastOpenedPatternRef && typeof parsed.lastOpenedPatternRef === 'object') {
      var serializedPattern = String(parsed.lastOpenedPatternRef.serializedPattern || '').trim();
      if (serializedPattern) {
        policy.lastOpenedPatternRef = {
          id: String(parsed.lastOpenedPatternRef.id || ''),
          kind: String(parsed.lastOpenedPatternRef.kind || 'url-state'),
          serializedPattern: serializedPattern
        };
      }
    }
    policy.lastOpenedAt = String(parsed && parsed.lastOpenedAt || '');
    return policy;
  } catch (error) {
    return fallback;
  }
}

function writeStartupSplashPolicy(policy) {
  if (!appStateStorage || typeof appStateStorage.setItem !== 'function') return;
  var safePolicy = getDefaultStartupSplashPolicy();
  safePolicy.splashMode = normalizeStartupSplashMode(policy && policy.splashMode);
  if (policy && policy.lastOpenedPatternRef && typeof policy.lastOpenedPatternRef === 'object') {
    var serializedPattern = String(policy.lastOpenedPatternRef.serializedPattern || '').trim();
    if (serializedPattern) {
      safePolicy.lastOpenedPatternRef = {
        id: String(policy.lastOpenedPatternRef.id || ''),
        kind: String(policy.lastOpenedPatternRef.kind || 'url-state'),
        serializedPattern: serializedPattern
      };
    }
  }
  safePolicy.lastOpenedAt = String(policy && policy.lastOpenedAt || '');
  appStateStorage.setItem(STARTUP_SPLASH_POLICY_STORAGE_KEY, JSON.stringify(safePolicy));
}

function persistStartupSplashMode(modeValue) {
  var currentPolicy = readStartupSplashPolicy();
  currentPolicy.splashMode = normalizeStartupSplashMode(modeValue);
  writeStartupSplashPolicy(currentPolicy);
}

function persistLastOpenedPatternRef(serializedPattern, metadata) {
  var safeSerializedPattern = String(serializedPattern || '').trim();
  if (!safeSerializedPattern) return;
  var currentPolicy = readStartupSplashPolicy();
  currentPolicy.lastOpenedPatternRef = {
    id: String(metadata && metadata.id || ''),
    kind: String(metadata && metadata.kind || 'url-state'),
    serializedPattern: safeSerializedPattern
  };
  currentPolicy.lastOpenedAt = new Date().toISOString();
  writeStartupSplashPolicy(currentPolicy);
}

function maybePersistCurrentPatternAsLastOpened() {
  if (!hasUrlStateParams()) return;
  var serializedPattern = window.location.pathname + (window.location.search || '');
  persistLastOpenedPatternRef(serializedPattern, { kind: 'url-state' });
}

function resolveLastPatternUrlForStartup(policy) {
  var ref = policy && policy.lastOpenedPatternRef;
  var serialized = String(ref && ref.serializedPattern || '').trim();
  if (!serialized) return '';
  try {
    var parsed = new URL(serialized, window.location.href);
    if (parsed.origin !== window.location.origin) return '';
    return parsed.pathname + (parsed.search || '');
  } catch (error) {
    return '';
  }
}

/* ------------------------------
   INITIALIZE
------------------------------ */
initializeThemeFromStorage();
initializeConfiguredMaxHolesFromStorage();
renderThreadControls();
syncExperienceInfoPanel(false);
applyExperienceOverlayPosition(EXPERIENCE_OVERLAY_POSITION_CLASS);
clearSessionScopedCachesOnLoad();
var startupRequestedExperienceId = null;
if (hasUrlStateParams()) {
  var initialParams = new URLSearchParams(window.location.search || '');
  startupRequestedExperienceId = resolveExperienceId(getUrlStateParam(initialParams, 'experienceId'));
  var initialExperience = startupRequestedExperienceId || 'stitching';
  setCurrentExperience(initialExperience, { suppressUrlSync: true });
  if (initialExperience === 'stitching') {
    var initialUrlStitchingShape = sanitizeShape(getUrlStateParam(initialParams, 'stitchingShape'), '');
    setCurrentShape(
      initialUrlStitchingShape || sanitizeShape(stitchingFrameShape, currentShape || 'circle'),
      false
    );
  }
} else {
  setCurrentExperience('stitching');
  applyRandomizedStitchingStateForParamlessLoad();
  applyDefaultTempo();
}
advancedPanel.classList.remove('open');
discoveryPanel.classList.remove('open');
renderAdvancedTempoOptions();
syncAnimateButtonLabel();
syncHoleNumberToggles();
syncBorderControls();
syncMusicToggleButton();
syncKidControlsFromSelectedThread();
if (typeof restoreAcknowledgmentsSongUnlockFromStorage === 'function') {
  restoreAcknowledgmentsSongUnlockFromStorage();
}
renderDiscoveryLibrary();
var shouldDelayInitialUrlSyncForMashrabiya = hasUrlStateParams() && startupRequestedExperienceId === 'mashrabiya';
if (typeof initializePatternLibrary === 'function') {
  initializePatternLibrary()
    .then(function() {
      renderDiscoveryLibrary();
      if (shouldDelayInitialUrlSyncForMashrabiya && currentExperienceId !== 'mashrabiya') {
        applyStateFromCurrentUrl({ forceUrlSync: false, initialLoad: true });
      }
      if (shouldDelayInitialUrlSyncForMashrabiya) {
        scheduleUrlStateSync(true);
      }
    })
    .catch(function(error) {
      console.warn('Pattern library init failed:', error);
      if (shouldDelayInitialUrlSyncForMashrabiya) {
        scheduleUrlStateSync(true);
      }
    });
}
syncAdvancedToggleButton();
syncDiscoveryToggleButton();
fitCanvasToStage();
if (hasUrlStateParams()) {
  applyStateFromCurrentUrl({ forceUrlSync: false, initialLoad: true });
} else {
  redrawForPathChange();
}
scheduleDiscoveryEvaluation();
syncExportUiCopy();

function finalizeStartupOnboardingSequence() {
  initializeOnboarding();
  if (shouldDelayInitialUrlSyncForMashrabiya && currentExperienceId !== 'mashrabiya') {
    return;
  }
  scheduleUrlStateSync(true);
}

function finalizeStartupOnboardingSequenceAfterPreviewDelay() {
  var STARTUP_PREVIEW_HANDOFF_BEATS = 1;
  var delayMs = Math.max(220, Math.round(getAnimationSecondsPerSegment() * STARTUP_PREVIEW_HANDOFF_BEATS * 1000));
  window.setTimeout(function() {
    if (hasUrlStateParams()) {
      history.replaceState({ appStateVersion: APP_STATE_URL_VERSION }, '', window.location.pathname);
    }
    finalizeStartupOnboardingSequence();
  }, delayMs);
}

function beginParamlessStartupSequence(initialParamlessLoad) {
  runParamlessStartupTailPreview(finalizeStartupOnboardingSequenceAfterPreviewDelay, {
    ignoreUrlParamCheck: !!initialParamlessLoad
  });
}

function showParamlessStartupSplash(onContinue, initialParamlessLoad, startupPolicy) {
  if (window.navigator && window.navigator.webdriver && !window.__STITCHLAB_FORCE_SPLASH_FOR_TESTS__) {
    onContinue(!!initialParamlessLoad);
    return;
  }

  var startupSplash = document.getElementById('startup-splash');
  var hearBtn = document.getElementById('startup-splash-hear');
  var whatsNewBtn = document.getElementById('startup-splash-whats-new');
  var tipPreview = document.getElementById('startup-splash-tip-preview');
  var tipPreviewText = document.getElementById('startup-splash-tip-preview-text');
  var tipPreviewViewAllBtn = document.getElementById('startup-splash-tip-view-all');
  var loadLastPatternBtn = document.getElementById('startup-splash-load-last-pattern');
  var disableFutureSplashInput = document.getElementById('startup-splash-disable-future');
  var continueBtn = document.getElementById('startup-splash-continue');
  var whatsNewModal = document.getElementById('startup-whats-new-modal');
  var whatsNewCloseBtn = document.getElementById('startup-whats-new-close');
  var whatsNewPrevBtn = document.getElementById('startup-whats-new-prev');
  var whatsNewNextBtn = document.getElementById('startup-whats-new-next');
  var whatsNewStatus = document.getElementById('startup-whats-new-status');
  var whatsNewStage = document.getElementById('startup-whats-new-stage');
  var whatsNewTitle = document.getElementById('startup-whats-new-title');
  var whatsNewGif = document.getElementById('startup-whats-new-gif');
  var whatsNewNote = document.getElementById('startup-whats-new-note');
  var whatsNewProgress = document.getElementById('startup-whats-new-progress');
  var tipsModal = document.getElementById('startup-tips-modal');
  var tipsCloseBtn = document.getElementById('startup-tips-close');
  var tipsPrevBtn = document.getElementById('startup-tips-prev');
  var tipsNextBtn = document.getElementById('startup-tips-next');
  var tipsStatus = document.getElementById('startup-tips-status');
  var tipsStage = document.getElementById('startup-tips-stage');
  var tipsText = document.getElementById('startup-tips-text');
  var tipsProgress = document.getElementById('startup-tips-progress');
  if (!startupSplash || !continueBtn) {
    onContinue(!!initialParamlessLoad);
    return;
  }

  var splashNarrationUtterance = null;
  var startupWhatsNewItems = [];
  var startupWhatsNewIndex = 0;
  var startupWhatsNewLoaded = false;
  var startupWhatsNewLoading = false;
  var startupTipsItems = [];
  var startupTipsIndex = 0;
  var startupTipsLoaded = false;
  var startupTipsLoading = false;
  var STARTUP_TIPS_FALLBACK_ITEMS = [
    'You can add an inner stitch frame to make even more complex patterns! Just open the advanced controls pane and toggle "enabled" in the inner frame section!',
    'You can make animations run even faster than the rabbit speed setting. Choose the fourth or fifth value from the "BPM" dropdown in the "Stitch Tempo" section of advanced controls.',
    'When you choose "List" as the "Stitch by" mode for a thread, you can specify whether the numbers in the list are treated as hole numbers or as amounts to add for each next connection point.',
    'Inner frame threads can be woven into their outer frame. Try "Inner -> Outer (Bridge)" or "Inner -> Outer (Projected)" in a thread card frame dropdown within Advanced Controls.',
    'You can take your StitchLab pattern library from one device to another by exporting and then importing from the Pattern Library pane.',
    'Advanced Controls are not just for Stitching. Other experiences have unique settings too, like Triangula "Parallel" Fractal Mode.',
    'It is possible to blend colors where threads overlap. A thinner thread sharing a stitch path over a thicker thread will blend colors.',
    'Need a fresh idea for a thread? Try reopening the app with the base URL to generate a new paramless setup.',
    'You can view original sewing cards from Mary Everest Boole by opening the experience "?" panel and selecting "Sewing cards".',
    'Find the acknowledgments, then view them all. There is a new song waiting for you there.'
  ];
  var SPLASH_HEAR_LABEL = '🔊 Hear this';
  var SPLASH_STOP_LABEL = '⏹ Stop narration';
  var effectiveStartupPolicy = startupPolicy || readStartupSplashPolicy();
  var lastPatternUrl = resolveLastPatternUrlForStartup(effectiveStartupPolicy);

  function stopSplashNarration() {
    if (window.stitchlabTts && typeof window.stitchlabTts.cancel === 'function') {
      window.stitchlabTts.cancel();
    }
    splashNarrationUtterance = null;
    if (hearBtn) {
      hearBtn.setAttribute('aria-pressed', 'false');
      hearBtn.textContent = SPLASH_HEAR_LABEL;
    }
  }

  function startSplashNarration() {
    if (!window.stitchlabTts || !window.stitchlabTts.supportsNarration() || !hearBtn) return;
    stopSplashNarration();
    var splashText = (document.getElementById('startup-splash-text') || {}).textContent || '';
    var narrationText = String(splashText || '').trim();
    if (!narrationText) return;
    var utterance = window.stitchlabTts.speak({
      text: narrationText,
      rate: 1,
      pitch: 1,
      volume: 1,
      onend: function() {
        if (splashNarrationUtterance !== utterance) return;
        splashNarrationUtterance = null;
        hearBtn.setAttribute('aria-pressed', 'false');
        hearBtn.textContent = SPLASH_HEAR_LABEL;
      },
      onerror: function() {
        if (splashNarrationUtterance !== utterance) return;
        splashNarrationUtterance = null;
        hearBtn.setAttribute('aria-pressed', 'false');
        hearBtn.textContent = SPLASH_HEAR_LABEL;
      }
    });
    if (!utterance) return;

    splashNarrationUtterance = utterance;
    hearBtn.setAttribute('aria-pressed', 'true');
    hearBtn.textContent = SPLASH_STOP_LABEL;
  }

  function closeStartupWhatsNewModal() {
    if (!whatsNewModal) return;
    whatsNewModal.classList.remove('open');
    whatsNewModal.hidden = true;
  }

  function closeStartupTipsModal() {
    if (!tipsModal) return;
    tipsModal.classList.remove('open');
    tipsModal.hidden = true;
  }

  function setStartupWhatsNewStatus(message) {
    if (!whatsNewStatus) return;
    whatsNewStatus.textContent = String(message || '');
  }

  function setStartupTipsStatus(message) {
    if (!tipsStatus) return;
    tipsStatus.textContent = String(message || '');
  }

  function syncStartupWhatsNewNavButtons() {
    var count = startupWhatsNewItems.length;
    var atStart = startupWhatsNewIndex <= 0;
    var atEnd = startupWhatsNewIndex >= (count - 1);
    if (whatsNewPrevBtn) {
      whatsNewPrevBtn.disabled = !count || atStart;
    }
    if (whatsNewNextBtn) {
      whatsNewNextBtn.disabled = !count || atEnd;
    }
  }

  function syncStartupTipsNavButtons() {
    var count = startupTipsItems.length;
    var atStart = startupTipsIndex <= 0;
    var atEnd = startupTipsIndex >= (count - 1);
    if (tipsPrevBtn) {
      tipsPrevBtn.disabled = !count || atStart;
    }
    if (tipsNextBtn) {
      tipsNextBtn.disabled = !count || atEnd;
    }
  }

  function renderStartupWhatsNewSlide(index) {
    if (!whatsNewStage || !whatsNewTitle || !whatsNewGif || !whatsNewNote || !whatsNewProgress) return;
    if (!startupWhatsNewItems.length) return;

    var safeIndex = Math.max(0, Math.min(index, startupWhatsNewItems.length - 1));
    startupWhatsNewIndex = safeIndex;
    var item = startupWhatsNewItems[safeIndex];
    if (!item) return;

    whatsNewTitle.textContent = String(item.title || 'Update');
    whatsNewNote.textContent = String(item.note || '');
    whatsNewGif.src = String(item.gif || '');
    whatsNewProgress.textContent = String(safeIndex + 1) + ' / ' + String(startupWhatsNewItems.length);
    whatsNewStage.hidden = false;
    setStartupWhatsNewStatus('');
    syncStartupWhatsNewNavButtons();
  }

  function renderStartupTipsSlide(index) {
    if (!tipsStage || !tipsText || !tipsProgress) return;
    if (!startupTipsItems.length) return;

    var safeIndex = Math.max(0, Math.min(index, startupTipsItems.length - 1));
    startupTipsIndex = safeIndex;
    var item = String(startupTipsItems[safeIndex] || '').trim();
    if (!item) return;

    tipsText.textContent = item;
    tipsProgress.textContent = String(safeIndex + 1) + ' / ' + String(startupTipsItems.length);
    tipsStage.hidden = false;
    setStartupTipsStatus('');
    syncStartupTipsNavButtons();
  }

  function normalizeStartupTipsItems(rawText) {
    if (typeof rawText !== 'string') return [];
    return rawText
      .split(/\r?\n\s*\r?\n/)
      .map(function(block) {
        return String(block || '').replace(/\s+/g, ' ').trim();
      })
      .filter(function(entry) {
        return !!entry;
      });
  }

  function loadStartupTipsItems() {
    if (startupTipsLoaded) return Promise.resolve(startupTipsItems);
    if (startupTipsLoading) return Promise.resolve(startupTipsItems);

    startupTipsLoading = true;
    setStartupTipsStatus('Loading tips...');

    var tipsUrlCandidates = [
      'docs/tips.txt',
      './docs/tips.txt',
      '/docs/tips.txt'
    ];

    function fetchTipsByIndex(index) {
      if (index >= tipsUrlCandidates.length) {
        return Promise.reject(new Error('No tips URL candidates succeeded.'));
      }
      var url = tipsUrlCandidates[index];
      return fetch(url, { cache: 'no-store' }).then(function(response) {
        if (!response.ok) {
          return fetchTipsByIndex(index + 1);
        }
        return response.text();
      }).catch(function() {
        return fetchTipsByIndex(index + 1);
      });
    }

    return fetchTipsByIndex(0)
      .then(function(text) {
        startupTipsItems = normalizeStartupTipsItems(text);
        if (!startupTipsItems.length) {
          startupTipsItems = STARTUP_TIPS_FALLBACK_ITEMS.slice();
        }
        startupTipsLoaded = startupTipsItems.length > 0;
        return startupTipsItems;
      })
      .catch(function() {
        startupTipsItems = STARTUP_TIPS_FALLBACK_ITEMS.slice();
        startupTipsLoaded = startupTipsItems.length > 0;
        return startupTipsItems;
      })
      .finally(function() {
        startupTipsLoading = false;
      });
  }

  function refreshStartupTipPreview() {
    if (!tipPreview || !tipPreviewText) return;
    tipPreview.hidden = true;
    tipPreviewText.textContent = '';

    loadStartupTipsItems().then(function(items) {
      if (!Array.isArray(items) || !items.length) return;
      var randomIndex = Math.floor(Math.random() * items.length);
      if (!isFinite(randomIndex) || randomIndex < 0 || randomIndex >= items.length) {
        randomIndex = 0;
      }
      startupTipsIndex = randomIndex;
      tipPreviewText.textContent = String(items[randomIndex] || '');
      tipPreview.hidden = false;
    });
  }

  function normalizeStartupWhatsNewItems(manifest) {
    var items = manifest && Array.isArray(manifest.items) ? manifest.items : [];

    function resolveGifPath(rawPath) {
      var value = String(rawPath || '').trim();
      if (!value) return '';
      if (/^(https?:|data:|blob:|\/)/i.test(value)) {
        return value;
      }
      if (value.indexOf('docs/whats-new/') === 0) {
        return value;
      }
      value = value.replace(/^\.\//, '');
      return 'docs/whats-new/' + value;
    }

    return items
      .map(function(item) {
        if (!item || typeof item !== 'object') return null;
        var title = String(item.title || item.id || 'Update').trim();
        var note = String(item.note || '').trim();
        var gif = resolveGifPath(item.gif);
        if (!gif) return null;
        return {
          title: title,
          note: note,
          gif: gif
        };
      })
      .filter(function(item) {
        return !!item;
      });
  }

  function loadStartupWhatsNewItems() {
    if (startupWhatsNewLoaded) return Promise.resolve(startupWhatsNewItems);
    if (startupWhatsNewLoading) return Promise.resolve(startupWhatsNewItems);

    startupWhatsNewLoading = true;
    setStartupWhatsNewStatus('Loading updates...');

    var globalManifest = window.stitchlabWhatsNewManifest;
    if (globalManifest && typeof globalManifest === 'object') {
      startupWhatsNewItems = normalizeStartupWhatsNewItems(globalManifest);
      startupWhatsNewLoaded = startupWhatsNewItems.length > 0;
      startupWhatsNewLoading = false;
      return Promise.resolve(startupWhatsNewItems);
    }

    var manifestUrlCandidates = [
      'docs/whats-new/manifest.json',
      './docs/whats-new/manifest.json',
      '/docs/whats-new/manifest.json'
    ];

    function fetchManifestByIndex(index) {
      if (index >= manifestUrlCandidates.length) {
        return Promise.reject(new Error('No manifest URL candidates succeeded.'));
      }
      var url = manifestUrlCandidates[index];
      return fetch(url, { cache: 'no-store' }).then(function(response) {
        if (!response.ok) {
          return fetchManifestByIndex(index + 1);
        }
        return response.json();
      }).catch(function() {
        return fetchManifestByIndex(index + 1);
      });
    }

    return fetchManifestByIndex(0)
      .then(function(manifest) {
        startupWhatsNewItems = normalizeStartupWhatsNewItems(manifest);
        startupWhatsNewLoaded = startupWhatsNewItems.length > 0;
        return startupWhatsNewItems;
      })
      .catch(function() {
        startupWhatsNewItems = [];
        startupWhatsNewLoaded = false;
        return [];
      })
      .finally(function() {
        startupWhatsNewLoading = false;
      });
  }

  function openStartupWhatsNewModal() {
    if (!whatsNewModal) {
      window.open('docs/whats-new/index.html', '_blank', 'noopener,noreferrer');
      return;
    }

    stopSplashNarration();
    closeStartupTipsModal();
    whatsNewModal.hidden = false;
    whatsNewModal.classList.add('open');
    if (whatsNewStage) {
      whatsNewStage.hidden = true;
    }
    setStartupWhatsNewStatus('Loading updates...');

    loadStartupWhatsNewItems().then(function(items) {
      if (!items.length) {
        setStartupWhatsNewStatus('No updates are available yet. If this is unexpected, run npm run whats-new:build and refresh.');
        syncStartupWhatsNewNavButtons();
        return;
      }
      renderStartupWhatsNewSlide(0);
    });
  }

  function openStartupTipsModal(indexToRender) {
    if (!tipsModal) {
      window.open('docs/tips.txt', '_blank', 'noopener,noreferrer');
      return;
    }

    stopSplashNarration();
    closeStartupWhatsNewModal();
    tipsModal.hidden = false;
    tipsModal.classList.add('open');
    if (tipsStage) {
      tipsStage.hidden = true;
    }
    setStartupTipsStatus('Loading tips...');

    loadStartupTipsItems().then(function(items) {
      if (!items.length) {
        setStartupTipsStatus('No tips are available yet.');
        syncStartupTipsNavButtons();
        return;
      }
      var initialIndex = parseBoundedInt(indexToRender, 0, items.length - 1, 0);
      renderStartupTipsSlide(initialIndex);
    });
  }

  startupSplash.hidden = false;
  if (disableFutureSplashInput) {
    disableFutureSplashInput.checked = normalizeStartupSplashMode(effectiveStartupPolicy.splashMode) === 'disabled';
  }
  if (loadLastPatternBtn) {
    loadLastPatternBtn.disabled = !lastPatternUrl;
  }
  continueBtn.focus();
  refreshStartupTipPreview();

  if (hearBtn) {
    hearBtn.setAttribute('aria-pressed', 'false');
    hearBtn.textContent = SPLASH_HEAR_LABEL;
    hearBtn.addEventListener('click', function handleSplashHearClick() {
      if (splashNarrationUtterance) {
        stopSplashNarration();
        return;
      }
      startSplashNarration();
    });
  }

  if (whatsNewBtn) {
    whatsNewBtn.addEventListener('click', function() {
      openStartupWhatsNewModal();
    });
  }

  if (tipPreviewViewAllBtn) {
    tipPreviewViewAllBtn.addEventListener('click', function() {
      openStartupTipsModal(startupTipsIndex);
    });
  }

  if (loadLastPatternBtn) {
    loadLastPatternBtn.addEventListener('click', function() {
      if (!lastPatternUrl) return;
      if (disableFutureSplashInput && disableFutureSplashInput.checked) {
        persistStartupSplashMode('disabled');
      } else {
        persistStartupSplashMode('always');
      }
      closeStartupTipsModal();
      closeStartupWhatsNewModal();
      stopSplashNarration();
      startupSplash.hidden = true;
      history.replaceState({ appStateVersion: APP_STATE_URL_VERSION }, '', lastPatternUrl);
      applyStateFromCurrentUrl({ forceUrlSync: false, initialLoad: true });
      maybePersistCurrentPatternAsLastOpened();
      finalizeStartupOnboardingSequence();
    });
  }

  if (whatsNewCloseBtn) {
    whatsNewCloseBtn.addEventListener('click', function() {
      closeStartupWhatsNewModal();
    });
  }

  if (tipsCloseBtn) {
    tipsCloseBtn.addEventListener('click', function() {
      closeStartupTipsModal();
    });
  }

  if (whatsNewPrevBtn) {
    whatsNewPrevBtn.addEventListener('click', function() {
      if (!startupWhatsNewItems.length) return;
      renderStartupWhatsNewSlide(startupWhatsNewIndex - 1);
    });
  }

  if (whatsNewNextBtn) {
    whatsNewNextBtn.addEventListener('click', function() {
      if (!startupWhatsNewItems.length) return;
      renderStartupWhatsNewSlide(startupWhatsNewIndex + 1);
    });
  }

  if (tipsPrevBtn) {
    tipsPrevBtn.addEventListener('click', function() {
      if (!startupTipsItems.length) return;
      renderStartupTipsSlide(startupTipsIndex - 1);
    });
  }

  if (tipsNextBtn) {
    tipsNextBtn.addEventListener('click', function() {
      if (!startupTipsItems.length) return;
      renderStartupTipsSlide(startupTipsIndex + 1);
    });
  }

  if (whatsNewModal) {
    whatsNewModal.addEventListener('click', function(event) {
      if (event.target === whatsNewModal) {
        closeStartupWhatsNewModal();
      }
    });
  }

  if (tipsModal) {
    tipsModal.addEventListener('click', function(event) {
      if (event.target === tipsModal) {
        closeStartupTipsModal();
      }
    });
  }

  document.addEventListener('keydown', function(event) {
    if (!event || event.key !== 'Escape') return;
    if (tipsModal && !tipsModal.hidden && tipsModal.classList.contains('open')) {
      closeStartupTipsModal();
      return;
    }
    if (!whatsNewModal || whatsNewModal.hidden || !whatsNewModal.classList.contains('open')) return;
    closeStartupWhatsNewModal();
  });

  continueBtn.addEventListener('click', function handleStartupSplashContinue() {
    continueBtn.removeEventListener('click', handleStartupSplashContinue);
    if (disableFutureSplashInput && disableFutureSplashInput.checked) {
      persistStartupSplashMode('disabled');
    } else {
      persistStartupSplashMode('always');
    }
    if (typeof prewarmOnboardingNarrationSpeech === 'function') {
      prewarmOnboardingNarrationSpeech();
    }
    closeStartupTipsModal();
    closeStartupWhatsNewModal();
    stopSplashNarration();
    startupSplash.hidden = true;
    onContinue(!!initialParamlessLoad);
  });
}

var initialParamlessLoad = !hasUrlStateParams();
var startupSplashPolicy = readStartupSplashPolicy();
var shouldShowStartupSplash = normalizeStartupSplashMode(startupSplashPolicy.splashMode) !== 'disabled';

if (shouldShowStartupSplash) {
  showParamlessStartupSplash(function() {
    if (initialParamlessLoad) {
      beginParamlessStartupSequence(true);
      return;
    }
    finalizeStartupOnboardingSequence();
  }, initialParamlessLoad, startupSplashPolicy);
} else if (!initialParamlessLoad) {
  finalizeStartupOnboardingSequence();
} else {
  beginParamlessStartupSequence(true);
}

maybePersistCurrentPatternAsLastOpened();
window.addEventListener('pagehide', maybePersistCurrentPatternAsLastOpened);

window.maybePersistCurrentPatternAsLastOpened = maybePersistCurrentPatternAsLastOpened;
window.setCurrentExperience = setCurrentExperience;
