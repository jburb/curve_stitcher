const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function normalizeNarrationText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function decodeEscapedString(source) {
  return String(source || '')
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\\\/g, '\\')
    .replace(/\\'/g, "'")
    .replace(/\\\"/g, '"');
}

function decodeHtmlEntities(value) {
  return String(value || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

function stripHtmlTags(value) {
  return String(value || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
}

function collectExpectedNarrationEntries(workspaceRoot) {
  const collected = [];

  const splashHtmlPath = path.join(workspaceRoot, 'stitchlab.html');
  const splashHtml = fs.readFileSync(splashHtmlPath, 'utf8');
  const splashMatch = splashHtml.match(/<p\s+id="startup-splash-text"[^>]*>([\s\S]*?)<\/p>/i);
  if (splashMatch) {
    const splashText = normalizeNarrationText(decodeHtmlEntities(stripHtmlTags(splashMatch[1] || '')));
    if (splashText) {
      collected.push({
        source: 'stitchlab.html#startup-splash-text',
        text: splashText,
      });
    }
  }

  const onboardingPath = path.join(workspaceRoot, 'js/app/onboarding.js');
  const onboardingSource = fs.readFileSync(onboardingPath, 'utf8');
  const onboardingRegex = /(quickStartText|text)\s*:\s*'((?:\\'|[^'])*)'/g;
  const onboardingConcatRegex = /text\s*:\s*'((?:\\'|[^'])*)'\s*\+\s*experienceLabel\s*\+\s*'((?:\\'|[^'])*)'/g;
  const onboardingExperienceLabels = ['stitching', 'triangula', 'squarus', 'mashrabiya'];
  var onboardingMatch = onboardingRegex.exec(onboardingSource);
  while (onboardingMatch) {
    const rawText = decodeEscapedString(onboardingMatch[2] || '');
    const normalizedText = normalizeNarrationText(rawText);
    if (normalizedText) {
      collected.push({
        source: 'js/app/onboarding.js',
        text: normalizedText,
      });
    }
    onboardingMatch = onboardingRegex.exec(onboardingSource);
  }

  var onboardingConcatMatch = onboardingConcatRegex.exec(onboardingSource);
  while (onboardingConcatMatch) {
    const prefix = decodeEscapedString(onboardingConcatMatch[1] || '');
    const suffix = decodeEscapedString(onboardingConcatMatch[2] || '');
    for (const experienceLabel of onboardingExperienceLabels) {
      const rawText = prefix + experienceLabel + suffix;
      const normalizedText = normalizeNarrationText(rawText);
      if (normalizedText) {
        collected.push({
          source: 'js/app/onboarding.js',
          text: normalizedText,
        });
      }
    }
    onboardingConcatMatch = onboardingConcatRegex.exec(onboardingSource);
  }

  const libraryPath = path.join(workspaceRoot, 'js/app/experience-library.js');
  const librarySource = fs.readFileSync(libraryPath, 'utf8');
  const aboutMatches = Array.from(librarySource.matchAll(/aboutHtmlPath\s*:\s*'([^']+)'/g));
  const aboutPaths = Array.from(new Set(aboutMatches.map((m) => String(m[1] || '').trim()).filter(Boolean)));

  for (const aboutRelPath of aboutPaths) {
    const aboutAbsPath = path.join(workspaceRoot, aboutRelPath);
    if (!fs.existsSync(aboutAbsPath)) continue;
    const html = fs.readFileSync(aboutAbsPath, 'utf8');
    const paragraphMatches = Array.from(html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi));
    const parts = paragraphMatches
      .map((m) => normalizeNarrationText(decodeHtmlEntities(stripHtmlTags(m[1] || ''))))
      .filter(Boolean);
    const joined = normalizeNarrationText(parts.join('\n\n'));
    if (joined) {
      collected.push({
        source: aboutRelPath,
        text: joined,
      });
    }
  }

  const dedupByHash = new Map();
  for (const entry of collected) {
    const normalizedText = normalizeNarrationText(entry.text);
    if (!normalizedText) continue;
    const hash = sha256Hex(normalizedText);
    if (!dedupByHash.has(hash)) {
      dedupByHash.set(hash, {
        source: entry.source,
        text: normalizedText,
        textHash: hash,
      });
    }
  }

  return Array.from(dedupByHash.values());
}

async function suppressStartupOnboarding(page) {
  await page.addInitScript((stateKey, autoplayKey) => {
    window.localStorage.setItem(stateKey, JSON.stringify({
      quickStartDismissed: true,
      tourCompleted: true,
      startupTutorialOptOut: true
    }));
    window.localStorage.setItem(autoplayKey, '1');
  }, 'stitchlab.onboarding.v1', 'stitchlab.onboarding.startupTutorialOptOut.v1');
}

async function unlockMashrabiyaExperienceForTest(page, fold) {
  const targetFold = Number(fold) === 8 ? 8 : 12;
  const targetKey = targetFold === 8 ? 'rosette8' : 'rosette12';
  await page.evaluate(async ({ discoveryKey, foldValue }) => {
    if (typeof window.unlockDiscovery === 'function') {
      var maybePersistence = window.unlockDiscovery(discoveryKey);
      if (maybePersistence && typeof maybePersistence.then === 'function') {
        await maybePersistence;
      }
    } else {
      window.discoveredShapeKeys = window.discoveredShapeKeys || Object.create(null);
      window.discoveredShapeKeys[discoveryKey] = true;
    }
    if (typeof window.setCurrentExperience === 'function') {
      window.setCurrentExperience('mashrabiya', { suppressUrlSync: true });
    }
    window.mashrabiyaFold = foldValue;
    if (typeof window.syncMashrabiyaControls === 'function') {
      window.syncMashrabiyaControls();
    }
    if (typeof window.redrawForPathChange === 'function') {
      window.redrawForPathChange();
    }
  }, { discoveryKey: targetKey, foldValue: targetFold });

  await expect.poll(() => page.evaluate((discoveryKey) => {
    var list = (window.getPatternLibrarySnapshot && window.getPatternLibrarySnapshot()) || [];
    for (var i = 0; i < list.length; i++) {
      var rec = list[i];
      if (rec && rec.kind === 'discovery' && rec.discoveryKey === discoveryKey && rec.isDiscovered) {
        return true;
      }
    }
    return false;
  }, targetKey)).toBe(true);

  await expect.poll(() => new URL(page.url()).searchParams.get('experience')).toBe('mashrabiya');
}

async function dragThreadCardFromTo(page, fromIndex, toIndex, options) {
  options = options || {};
  await page.evaluate(({ from, to, dropMode }) => {
    const cards = Array.from(document.querySelectorAll('#thread-controls .thread-card'));
    const source = cards[from];
    const target = cards[to];
    const sourceHandle = source ? source.querySelector('.thread-card-reorder-handle') : null;
    if (!source || !target) {
      throw new Error('Thread card(s) missing for drag operation');
    }
    if (!sourceHandle) {
      throw new Error('Thread card reorder handle missing for drag operation');
    }

    const sourceRect = sourceHandle.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const startX = sourceRect.left + sourceRect.width / 2;
    const startY = sourceRect.top + sourceRect.height / 2;
    const endX = targetRect.left + targetRect.width / 2;
    const endY = dropMode === 'after'
      ? (targetRect.top + targetRect.height - 4)
      : (targetRect.top + 2);
    const steps = 8;

    sourceHandle.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      clientX: startX,
      clientY: startY
    }));

    for (let i = 1; i <= steps; i += 1) {
      const progress = i / steps;
      const x = startX + (endX - startX) * progress;
      const y = startY + (endY - startY) * progress;
      document.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        pointerType: 'mouse',
        button: 0,
        clientX: x,
        clientY: y
      }));
    }

    document.dispatchEvent(new PointerEvent('pointerup', {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      clientX: endX,
      clientY: endY
    }));
  }, { from: fromIndex, to: toIndex, dropMode: options.drop === 'after' ? 'after' : 'before' });
}

test.describe('StitchLab regressions', () => {
  test('stitching shape selection persists to URL and survives refresh', async ({ page }) => {
    await page.goto('/stitchlab.html');

    await page.locator('.shape-btn[data-shape="triangle"]').click();

    await expect.poll(() => new URL(page.url()).searchParams.get('stitchingShape')).toBe('triangle');

    await page.reload();

    await expect(page.locator('.shape-btn[data-shape="triangle"]')).toHaveClass(/active/);
    await expect.poll(() => new URL(page.url()).searchParams.get('stitchingShape')).toBe('triangle');
  });

  test('export flow completes without export failure alert', async ({ page }) => {
    const dialogMessages = [];

    page.on('dialog', async (dialog) => {
      dialogMessages.push(dialog.message());
      await dialog.dismiss();
    });

    await page.goto('/stitchlab.html');

    await page.locator('#gear').click();
    await page.locator('#advanced-export-svg').click();

    const exportModal = page.locator('#export-options-modal');
    await expect(exportModal).toHaveClass(/open/);

    await page.locator('#export-confirm-btn').click();

    await expect(exportModal).not.toHaveClass(/open/);
    await page.waitForTimeout(500);
    await expect(dialogMessages, 'Unexpected export alert dialog(s)').toEqual([]);
  });

  test('squarus squares selection snaps pieces placed to max for that polyomino set', async ({ page }) => {
    await page.goto('/stitchlab.html?version=2&experience=squarus');

    const pieceCountSlider = page.locator('#squarus-piece-count');
    await expect(pieceCountSlider).toBeVisible();

    await page.evaluate(() => {
      const slider = document.getElementById('squarus-piece-count');
      if (!slider) return;
      slider.value = '1';
      const inputEvt = document.createEvent('Event');
      inputEvt.initEvent('input', true, true);
      slider.dispatchEvent(inputEvt);
      const changeEvt = document.createEvent('Event');
      changeEvt.initEvent('change', true, true);
      slider.dispatchEvent(changeEvt);
    });

    await page.selectOption('#squarus-order-inline', '4');

    await expect.poll(() => {
      return page.evaluate(() => {
        const slider = document.getElementById('squarus-piece-count');
        if (!slider) return false;
        return slider.value === slider.max;
      });
    }).toBe(true);
  });

  test('experience switching updates visible control groups correctly', async ({ page }) => {
    await page.goto('/stitchlab.html');

    await expect(page.locator('#triangula-start-block')).toBeHidden();
    await expect(page.locator('#squarus-order-block')).toBeHidden();

    await page.evaluate(() => window.setCurrentExperience('triangula'));
    await expect(page.locator('#triangula-start-block')).toBeVisible();
    await expect(page.locator('#squarus-order-block')).toBeHidden();
    await expect(page.locator('.shape-btn[data-shape="triangle"]')).toHaveClass(/active/);

    await page.evaluate(() => window.setCurrentExperience('squarus'));
    await expect(page.locator('#squarus-order-block')).toBeVisible();
    await expect(page.locator('#triangula-start-block')).toBeHidden();
    await expect(page.locator('.shape-btn[data-shape="square"]')).toHaveClass(/active/);

    await page.evaluate(() => window.setCurrentExperience('stitching'));
    await expect(page.locator('#squarus-order-block')).toBeHidden();
    await expect(page.locator('#triangula-start-block')).toBeHidden();
  });

  test('onboarding tour uses stitching-only intro and startup opt-out control', async ({ page }) => {
    await page.goto('/stitchlab.html');

    const onboardingProbe = await page.evaluate(() => {
      const readTourState = () => ({
        title: (document.getElementById('onboarding-tour-title') || {}).textContent || '',
        optOutHidden: !!((document.querySelector('label[for="onboarding-tour-optout"]') || {}).hidden),
        optOutDisabled: !!((document.getElementById('onboarding-tour-optout') || {}).disabled),
        prevHidden: !!((document.getElementById('onboarding-tour-prev') || {}).hidden),
        prevDisabled: !!((document.getElementById('onboarding-tour-prev') || {}).disabled),
        nextHidden: !!((document.getElementById('onboarding-tour-next') || {}).hidden),
        nextDisabled: !!((document.getElementById('onboarding-tour-next') || {}).disabled),
        hearHidden: !!((document.getElementById('onboarding-tour-hear') || {}).hidden),
        hearPressed: ((document.getElementById('onboarding-tour-hear') || {}).getAttribute || function() { return null; }).call(document.getElementById('onboarding-tour-hear'), 'aria-pressed'),
        hearLabel: (document.getElementById('onboarding-tour-hear') || {}).textContent || '',
        hearAllHidden: !!((document.getElementById('onboarding-tour-hear-all') || {}).hidden),
        hearAllPressed: ((document.getElementById('onboarding-tour-hear-all') || {}).getAttribute || function() { return null; }).call(document.getElementById('onboarding-tour-hear-all'), 'aria-pressed'),
        hearAllLabel: (document.getElementById('onboarding-tour-hear-all') || {}).textContent || ''
      });

      if (typeof window.setCurrentExperience !== 'function' || typeof window.startOnboardingTour !== 'function') {
        return { missingHooks: true };
      }

      window.setCurrentExperience('triangula', { suppressUrlSync: true });
      window.startOnboardingTour();
      const triangula = readTourState();
      var triangulaNext = document.getElementById('onboarding-tour-next');
      if (triangulaNext) triangulaNext.click();
      const triangulaAfterNext = readTourState();

      window.setCurrentExperience('stitching', { suppressUrlSync: true });
      window.startOnboardingTour();
      const stitching = readTourState();

      var hearBtn = document.getElementById('onboarding-tour-hear');
      var hearAllBtn = document.getElementById('onboarding-tour-hear-all');

      if (hearBtn) hearBtn.click();
      const stitchingHearSingleActive = readTourState();

      if (hearBtn) hearBtn.click();
      const stitchingHearSingleStopped = readTourState();

      if (hearAllBtn) hearAllBtn.click();
      const stitchingHearAllActive = readTourState();

      if (hearBtn) hearBtn.click();
      const stitchingAfterStopCurrent = readTourState();

      if (hearAllBtn) hearAllBtn.click();
      const stitchingHearAllStopped = readTourState();

      var stitchingNext = document.getElementById('onboarding-tour-next');
      if (stitchingNext) stitchingNext.click();
      const stitchingAfterNext = readTourState();

      window.startOnboardingTour({ autoplay: true });
      const stitchingAutoplay = readTourState();

      return {
        missingHooks: false,
        triangula,
        triangulaAfterNext,
        stitching,
        stitchingHearSingleActive,
        stitchingHearSingleStopped,
        stitchingHearAllActive,
        stitchingAfterStopCurrent,
        stitchingHearAllStopped,
        stitchingAfterNext,
        stitchingAutoplay
      };
    });

    expect(onboardingProbe.missingHooks).toBe(false);
    expect(onboardingProbe.triangula.title).toBe('Play Animation');
    expect(onboardingProbe.triangula.optOutHidden).toBe(true);
    expect(onboardingProbe.triangula.optOutDisabled).toBe(true);
    expect(onboardingProbe.triangula.prevHidden).toBe(true);
    expect(onboardingProbe.triangula.prevDisabled).toBe(true);
    expect(onboardingProbe.triangula.nextHidden).toBe(false);
    expect(onboardingProbe.triangula.nextDisabled).toBe(false);
    expect(onboardingProbe.triangulaAfterNext.prevHidden).toBe(false);
    expect(onboardingProbe.triangulaAfterNext.prevDisabled).toBe(false);

    expect(onboardingProbe.stitching.title).toBe('Welcome!');
    expect(onboardingProbe.stitching.optOutHidden).toBe(false);
    expect(onboardingProbe.stitching.optOutDisabled).toBe(false);
    expect(onboardingProbe.stitching.prevHidden).toBe(true);
    expect(onboardingProbe.stitching.prevDisabled).toBe(true);
    expect(onboardingProbe.stitching.nextHidden).toBe(false);
    expect(onboardingProbe.stitching.nextDisabled).toBe(false);
    expect(onboardingProbe.stitching.hearPressed).toBe('false');
    expect(onboardingProbe.stitching.hearLabel).toContain('Hear this');
    expect(onboardingProbe.stitching.hearHidden).toBe(false);
    expect(onboardingProbe.stitching.hearAllPressed).toBe('false');
    expect(onboardingProbe.stitching.hearAllLabel).toContain('Hear all');
    expect(onboardingProbe.stitching.hearAllHidden).toBe(false);

    expect(onboardingProbe.stitchingHearSingleActive.hearPressed).toBe('true');
    expect(onboardingProbe.stitchingHearSingleActive.hearLabel).toContain('Stop');
    expect(onboardingProbe.stitchingHearSingleActive.hearHidden).toBe(false);
    expect(onboardingProbe.stitchingHearSingleActive.hearAllHidden).toBe(true);

    expect(onboardingProbe.stitchingHearSingleStopped.hearPressed).toBe('false');
    expect(onboardingProbe.stitchingHearSingleStopped.hearLabel).toContain('Hear this');
    expect(onboardingProbe.stitchingHearSingleStopped.hearHidden).toBe(false);
    expect(onboardingProbe.stitchingHearSingleStopped.hearAllHidden).toBe(false);

    expect(onboardingProbe.stitchingHearAllActive.hearAllPressed).toBe('true');
    expect(onboardingProbe.stitchingHearAllActive.hearAllLabel).toContain('Stop');
    expect(onboardingProbe.stitchingHearAllActive.hearHidden).toBe(true);
    expect(onboardingProbe.stitchingHearAllActive.hearAllHidden).toBe(false);
    expect(onboardingProbe.stitchingHearAllActive.nextHidden).toBe(true);
    expect(onboardingProbe.stitchingHearAllActive.nextDisabled).toBe(true);
    expect(onboardingProbe.stitchingHearAllActive.prevHidden).toBe(true);

    expect(onboardingProbe.stitchingAfterStopCurrent.hearAllPressed).toBe('true');

    expect(onboardingProbe.stitchingHearAllStopped.hearAllPressed).toBe('false');
    expect(onboardingProbe.stitchingHearAllStopped.hearAllLabel).toContain('Hear all');
    expect(onboardingProbe.stitchingHearAllStopped.prevHidden).toBe(true);
    expect(onboardingProbe.stitchingHearAllStopped.nextHidden).toBe(false);
    expect(onboardingProbe.stitchingHearAllStopped.nextDisabled).toBe(false);

    expect(onboardingProbe.stitchingAfterNext.prevHidden).toBe(false);
    expect(onboardingProbe.stitchingAfterNext.prevDisabled).toBe(false);

    expect(onboardingProbe.stitchingAutoplay.prevHidden).toBe(true);
    expect(onboardingProbe.stitchingAutoplay.prevDisabled).toBe(true);
    expect(onboardingProbe.stitchingAutoplay.nextHidden).toBe(true);
    expect(onboardingProbe.stitchingAutoplay.nextDisabled).toBe(true);
    expect(onboardingProbe.stitchingAutoplay.hearHidden).toBe(true);
    expect(onboardingProbe.stitchingAutoplay.hearAllPressed).toBe('true');
    expect(onboardingProbe.stitchingAutoplay.hearAllLabel).toContain('Stop');
  });

  test('onboarding autoplay preference and hear-all stop-all flow work across reloads', async ({ page }) => {
    const ONBOARDING_STATE_KEY = 'stitchlab.onboarding.v1';

    await page.goto('/stitchlab.html');
    await page.evaluate((key) => {
      window.localStorage.removeItem(key);
    }, ONBOARDING_STATE_KEY);

    await page.goto('/stitchlab.html');

    const tour = page.locator('#onboarding-tour');
    const quickStart = page.locator('#onboarding-quickstart');
    const hearAll = page.locator('#onboarding-tour-hear-all');
    const nextBtn = page.locator('#onboarding-tour-next');
    const optOut = page.locator('#onboarding-tour-optout');
    const endBtn = page.locator('#onboarding-tour-skip');

    await expect(tour).toBeVisible({ timeout: 12000 });
    await expect(hearAll).toHaveAttribute('aria-pressed', 'true');
    await expect(hearAll).toContainText('Stop');

    await hearAll.click();
    await expect(hearAll).toHaveAttribute('aria-pressed', 'false');
    await expect(hearAll).toContainText('Hear all');
    await expect(nextBtn).toBeVisible();

    await page.evaluate((key) => {
      window.localStorage.setItem(key, JSON.stringify({
        quickStartDismissed: false,
        tourCompleted: false,
        startupTutorialOptOut: true
      }));
    }, ONBOARDING_STATE_KEY);

    await page.goto('/stitchlab.html');
    await expect(tour).toBeHidden();
    await expect(quickStart).toBeVisible();

    await page.evaluate((key) => {
      window.localStorage.setItem(key, JSON.stringify({
        quickStartDismissed: false,
        tourCompleted: false,
        startupTutorialOptOut: false
      }));
    }, ONBOARDING_STATE_KEY);

    await page.goto('/stitchlab.html');
    await expect(tour).toBeVisible();
    await expect(hearAll).toHaveAttribute('aria-pressed', 'true');
    await expect(hearAll).toContainText('Stop');

    await hearAll.click();
    await expect(hearAll).toHaveAttribute('aria-pressed', 'false');

    await optOut.check();
    await endBtn.click();
    await page.goto('/stitchlab.html');
    await expect(tour).toBeHidden();
    await expect(quickStart).toBeHidden();
  });

  test('paramless splash continue routes onboarding autoplay narration through Piper bridge', async ({ page }) => {
    await page.addInitScript(() => {
      window.__STITCHLAB_FORCE_SPLASH_FOR_TESTS__ = true;
    });

    await page.goto('/stitchlab.html');
    await expect(page.locator('#startup-splash')).toBeVisible();

    await page.evaluate(() => {
      const synth = window.speechSynthesis;
      const piperBridge = window.stitchlabPiperTts;

      let piperSpeakCount = 0;
      let piperPrewarmCount = 0;
      const originalPiperSpeak = piperBridge && typeof piperBridge.speak === 'function' ? piperBridge.speak.bind(piperBridge) : null;
      const originalPiperPrewarm = piperBridge && typeof piperBridge.prewarm === 'function' ? piperBridge.prewarm.bind(piperBridge) : null;

      if (piperBridge && originalPiperSpeak) {
        piperBridge.speak = function(payload) {
          piperSpeakCount += 1;
          return originalPiperSpeak(payload);
        };
      }

      if (piperBridge && originalPiperPrewarm) {
        piperBridge.prewarm = function(payload) {
          piperPrewarmCount += 1;
          return originalPiperPrewarm(payload);
        };
      }

      if (!synth || typeof synth.speak !== 'function') {
        window.__stitchlabSpeechProbe = {
          unsupported: true,
          getState: () => ({
            piperSpeakCount,
            piperPrewarmCount,
          }),
          restore: () => {
            if (piperBridge && originalPiperSpeak) piperBridge.speak = originalPiperSpeak;
            if (piperBridge && originalPiperPrewarm) piperBridge.prewarm = originalPiperPrewarm;
          }
        };
        return;
      }

      let primed = false;
      let audibleSpeakCount = 0;
      const speakCalls = [];

      const originalSpeak = synth.speak.bind(synth);
      const originalCancel = typeof synth.cancel === 'function' ? synth.cancel.bind(synth) : () => {};

      synth.cancel = function() {};
      synth.speak = function(utterance) {
        const text = String((utterance && utterance.text) || '');
        const volume = Number(utterance && utterance.volume);
        const isSilentPrime = text.trim().length === 0 || volume === 0;
        speakCalls.push({ text, volume, silent: isSilentPrime });

        if (isSilentPrime) {
          primed = true;
          if (utterance && typeof utterance.onend === 'function') {
            window.setTimeout(() => utterance.onend(), 0);
          }
          return;
        }

        if (!primed) {
          if (utterance && typeof utterance.onerror === 'function') {
            window.setTimeout(() => utterance.onerror({ error: 'not-allowed' }), 0);
          }
          return;
        }

        audibleSpeakCount += 1;
        if (utterance && typeof utterance.onend === 'function') {
          window.setTimeout(() => utterance.onend(), 220);
        }
      };

      window.__stitchlabSpeechProbe = {
        unsupported: false,
        getState: () => ({
          primed,
          audibleSpeakCount,
          speakCalls: speakCalls.slice(),
          piperSpeakCount,
          piperPrewarmCount,
        }),
        restore: () => {
          synth.speak = originalSpeak;
          synth.cancel = originalCancel;
          if (piperBridge && originalPiperSpeak) piperBridge.speak = originalPiperSpeak;
          if (piperBridge && originalPiperPrewarm) piperBridge.prewarm = originalPiperPrewarm;
        }
      };
    });

    await page.locator('#startup-splash-continue').click();
    await expect(page.locator('#onboarding-tour')).toBeVisible({ timeout: 12000 });

    await expect.poll(() => {
      return page.evaluate(() => {
        const probe = window.__stitchlabSpeechProbe;
        if (!probe || typeof probe.getState !== 'function') return 0;
        return probe.getState().piperSpeakCount || 0;
      });
    }).toBeGreaterThan(0);

    await page.evaluate(() => {
      const probe = window.__stitchlabSpeechProbe;
      if (probe && typeof probe.restore === 'function') {
        probe.restore();
      }
    });
  });

  test('paramless splash shows random tip preview and opens startup tips modal from preview link', async ({ page }) => {
    await page.addInitScript(() => {
      window.__STITCHLAB_FORCE_SPLASH_FOR_TESTS__ = true;
    });

    await page.goto('/stitchlab.html');
    await expect(page.locator('#startup-splash')).toBeVisible();

    await expect.poll(() => {
      return page.evaluate(() => {
        var preview = document.getElementById('startup-splash-tip-preview');
        var textNode = document.getElementById('startup-splash-tip-preview-text');
        return {
          hidden: !!(preview && preview.hidden),
          text: String((textNode && textNode.textContent) || '').trim()
        };
      });
    }).toEqual(expect.objectContaining({ hidden: false }));

    await expect(page.locator('#startup-splash-tip-preview-text')).not.toHaveText(/^\s*$/);

    await page.locator('#startup-splash-tip-view-all').click();
    await expect(page.locator('#startup-tips-modal')).toHaveClass(/open/);
    await expect(page.locator('#startup-tips-text')).not.toHaveText(/^\s*$/);
    await expect(page.locator('#startup-tips-progress')).toContainText('/');

    await page.locator('#startup-tips-close').click();
    await expect(page.locator('#startup-tips-modal')).not.toHaveClass(/open/);
  });

  test('paramless splash continue still starts onboarding after opening startup tips modal', async ({ page }) => {
    await page.addInitScript(() => {
      window.__STITCHLAB_FORCE_SPLASH_FOR_TESTS__ = true;
    });

    await page.goto('/stitchlab.html');
    await expect(page.locator('#startup-splash')).toBeVisible();

    await page.locator('#startup-splash-tip-view-all').click();
    await expect(page.locator('#startup-tips-modal')).toHaveClass(/open/);

    await page.locator('#startup-tips-close').click();
    await expect(page.locator('#startup-tips-modal')).not.toHaveClass(/open/);

    await page.locator('#startup-splash-continue').click();

    await expect(page.locator('#startup-splash')).toBeHidden({ timeout: 10000 });
    await expect(page.locator('#onboarding-tour')).toBeVisible({ timeout: 12000 });
  });

  test('startup splash disable option persists and skips future startup splash', async ({ page }) => {
    await page.addInitScript(() => {
      window.__STITCHLAB_FORCE_SPLASH_FOR_TESTS__ = true;
      if (!window.sessionStorage.getItem('stitchlab.splashPolicyTest.seeded')) {
        window.localStorage.removeItem('stitchlab.startupSplashPolicy.v1');
        window.sessionStorage.setItem('stitchlab.splashPolicyTest.seeded', '1');
      }
    });

    await page.goto('/stitchlab.html');
    await expect(page.locator('#startup-splash')).toBeVisible();

    await page.locator('#startup-splash-disable-future').check();
    await page.locator('#startup-splash-continue').click();
    await expect(page.locator('#startup-splash')).toBeHidden({ timeout: 10000 });

    await page.reload();
    await expect(page.locator('#startup-splash')).toBeHidden();

    const policy = await page.evaluate(() => {
      try {
        return JSON.parse(window.localStorage.getItem('stitchlab.startupSplashPolicy.v1') || '{}');
      } catch (error) {
        return null;
      }
    });
    expect(policy && policy.splashMode).toBe('disabled');
  });

  test('startup splash can load last opened pattern state', async ({ page }) => {
    await page.addInitScript(() => {
      window.__STITCHLAB_FORCE_SPLASH_FOR_TESTS__ = true;
      window.localStorage.setItem('stitchlab.startupSplashPolicy.v1', JSON.stringify({
        splashMode: 'always',
        lastOpenedPatternRef: {
          kind: 'url-state',
          serializedPattern: '/stitchlab.html?version=2&experience=squarus&squarusOrder=5&squarusPieceCount=8'
        },
        lastOpenedAt: new Date().toISOString()
      }));
    });

    await page.goto('/stitchlab.html');
    await expect(page.locator('#startup-splash')).toBeVisible();
    await expect(page.locator('#startup-splash-load-last-pattern')).toBeEnabled();

    await page.locator('#startup-splash-load-last-pattern').click();
    await expect(page.locator('#startup-splash')).toBeHidden({ timeout: 10000 });
    await expect.poll(() => new URL(page.url()).searchParams.get('experience')).toBe('squarus');
    await expect(page.locator('#squarus-piece-count')).toBeVisible();
  });

  test('prebuilt narration playback succeeds when clip is available', async ({ page }) => {
    await page.addInitScript(() => {
      const originalPlay = HTMLMediaElement.prototype.play;
      const originalPause = HTMLMediaElement.prototype.pause;
      const synth = window.speechSynthesis;
      const originalSynthSpeak = synth && typeof synth.speak === 'function' ? synth.speak.bind(synth) : null;

      let mediaPlayCount = 0;
      let mediaSrcValues = [];
      let synthSpeakCount = 0;

      HTMLMediaElement.prototype.play = function() {
        mediaPlayCount += 1;
        mediaSrcValues.push(String(this && this.src ? this.src : ''));
        if (typeof this.onended === 'function') {
          window.setTimeout(() => this.onended(), 0);
        }
        return Promise.resolve();
      };
      HTMLMediaElement.prototype.pause = function() {};

      if (synth && originalSynthSpeak) {
        synth.speak = function(utterance) {
          synthSpeakCount += 1;
          if (utterance && typeof utterance.onend === 'function') {
            window.setTimeout(() => utterance.onend(), 0);
          }
        };
      }

      window.__stitchlabNarrationPlaybackProbe = {
        getState: () => ({
          mediaPlayCount,
          mediaSrcValues: mediaSrcValues.slice(),
          synthSpeakCount,
        }),
        restore: () => {
          HTMLMediaElement.prototype.play = originalPlay;
          HTMLMediaElement.prototype.pause = originalPause;
          if (synth && originalSynthSpeak) {
            synth.speak = originalSynthSpeak;
          }
        },
      };
    });

    await page.goto('/stitchlab.html');

    const playbackResult = await page.evaluate(() => {
      return new Promise((resolve) => {
        const startupText = String((document.getElementById('startup-splash-text') || {}).textContent || '').trim();
        const utterance = window.stitchlabTts.speak({
          text: startupText,
          onend: function() {
            resolve({ success: true, engine: utterance && utterance.engine ? utterance.engine : '' });
          },
          onerror: function(error) {
            resolve({ success: false, error: String((error && error.message) || error || 'unknown') });
          }
        });

        if (!utterance) {
          resolve({ success: false, error: 'no-utterance' });
        }
      });
    });

    expect(playbackResult.success).toBe(true);
    expect(playbackResult.engine).toBe('prebuiltAudio');

    const probe = await page.evaluate(() => {
      const p = window.__stitchlabNarrationPlaybackProbe;
      return p && typeof p.getState === 'function' ? p.getState() : null;
    });

    expect(probe).not.toBeNull();
    expect(probe.mediaPlayCount).toBeGreaterThan(0);
    expect(probe.mediaSrcValues.some((src) => src.indexOf('/assets/audio/narration/clips/') !== -1)).toBe(true);
    expect(probe.synthSpeakCount).toBe(0);

    await page.evaluate(() => {
      const p = window.__stitchlabNarrationPlaybackProbe;
      if (p && typeof p.restore === 'function') p.restore();
    });
  });

  test('prebuilt narration manifest covers all splash onboarding and about narration texts', async () => {
    const workspaceRoot = path.resolve(__dirname, '../..');
    const manifestPath = path.join(workspaceRoot, 'assets/audio/narration/manifest.json');
    expect(fs.existsSync(manifestPath)).toBe(true);

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const clips = Array.isArray(manifest && manifest.clips) ? manifest.clips : [];
    const manifestHashes = new Set();
    const manifestEntriesByHash = new Map();
    for (const clip of clips) {
      const hash = String((clip && clip.textHash) || '').trim().toLowerCase();
      if (!hash) continue;
      manifestHashes.add(hash);
      manifestEntriesByHash.set(hash, clip);
    }

    const expectedEntries = collectExpectedNarrationEntries(workspaceRoot);
    expect(expectedEntries.length).toBeGreaterThan(0);
    const expectedHashes = new Set(expectedEntries.map((entry) => entry.textHash));

    const missingFromManifest = [];
    for (const entry of expectedEntries) {
      if (!manifestHashes.has(entry.textHash)) {
        missingFromManifest.push({
          source: entry.source,
          hash: entry.textHash,
          preview: entry.text.slice(0, 80),
        });
      }
    }

    const extraInManifest = [];
    for (const hash of manifestHashes) {
      if (!expectedHashes.has(hash)) {
        const clip = manifestEntriesByHash.get(hash) || {};
        extraInManifest.push({
          source: String(clip.source || ''),
          hash,
          preview: String(clip.preview || ''),
        });
      }
    }

    // Detect drift where hash/file remains in manifest but no matching source text exists anymore.
    expect(missingFromManifest, 'Missing narration hashes in manifest').toEqual([]);
    expect(extraInManifest, 'Stale or drifted narration hashes found in manifest').toEqual([]);

    const expectedHashesBySource = new Map();
    for (const entry of expectedEntries) {
      if (!expectedHashesBySource.has(entry.source)) {
        expectedHashesBySource.set(entry.source, new Set());
      }
      expectedHashesBySource.get(entry.source).add(entry.textHash);
    }

    const sourceDrift = [];
    for (const clip of clips) {
      const hash = String((clip && clip.textHash) || '').trim().toLowerCase();
      const source = String((clip && clip.source) || '').trim();
      if (!hash || !source) continue;

      const validHashesForSource = expectedHashesBySource.get(source);
      if (!validHashesForSource) {
        sourceDrift.push({
          source,
          hash,
          reason: 'source-not-found-in-current-narration-inputs',
        });
        continue;
      }

      if (!validHashesForSource.has(hash)) {
        sourceDrift.push({
          source,
          hash,
          reason: 'hash-does-not-match-current-source-text',
        });
      }
    }

    expect(sourceDrift, 'Narration source/hash drift detected in manifest').toEqual([]);
  });

  test('basic and advanced shared controls stay in sync', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');
    await page.locator('#gear').click();

    const tempoPresets = await page.evaluate(() => {
      if (typeof window.getKidTempoPresetsForSong !== 'function') {
        return { slow: 84, fast: 252 };
      }
      const presets = window.getKidTempoPresetsForSong(window.currentSongId || 'bach') || {};
      return {
        slow: Number(presets.slow || 84),
        fast: Number(presets.fast || 252)
      };
    });

    await page.evaluate(() => {
      const slider = document.getElementById('holes');
      if (!slider) return;
      slider.value = '42';
      const inputEvt = document.createEvent('Event');
      inputEvt.initEvent('input', true, true);
      slider.dispatchEvent(inputEvt);
      const changeEvt = document.createEvent('Event');
      changeEvt.initEvent('change', true, true);
      slider.dispatchEvent(changeEvt);
    });
    await expect(page.locator('#advanced-holes-number')).toHaveValue('42');

    await page.locator('#advanced-holes-number').fill('36');
    await page.locator('#advanced-holes-number').press('Tab');
    await expect(page.locator('#holes')).toHaveValue('36');

    await page.selectOption('#advanced-tempo', String(tempoPresets.fast));
    await expect(page.locator('#kid-tempo-fast')).toHaveClass(/is-active/);

    await page.selectOption('#advanced-tempo', String(tempoPresets.slow));
    await expect(page.locator('#kid-tempo-slow')).toHaveClass(/is-active/);

    await page.locator('#nested-frame-enabled').check();
    await page.locator('#add-magic-thread').click();

    const activeThreadIndex = await page.evaluate(() => {
      const idx = Number(window.selectedThreadIndex);
      return Number.isFinite(idx) && idx >= 0 ? idx : 0;
    });

    await page.selectOption(`#frame-mode-${activeThreadIndex}`, 'bridge-reverse');
    await expect(page.locator('#kid-thread-active-label')).toContainText('I->O (Bridged)');

    await page.selectOption(`#frame-mode-${activeThreadIndex}`, 'bridge-reverse-project');
    await expect(page.locator('#kid-thread-active-label')).toContainText('I->O (Projected)');
  });

  test('advanced hole limit selector supports 144 and 1024 with clamping', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');
    await page.locator('#gear').click();

    await page.selectOption('#advanced-holes-max', '1024');
    await page.locator('#advanced-holes-number').fill('999');
    await page.locator('#advanced-holes-number').press('Tab');
    await expect(page.locator('#holes')).toHaveValue('999');

    await page.selectOption('#advanced-holes-max', '144');
    await expect(page.locator('#holes')).toHaveValue('144');
    await expect(page.locator('#advanced-holes-number')).toHaveValue('144');
  });

  test('advanced stitch-by help is collapsed by default and expandable', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');
    await page.locator('#gear').click();

    const helpDisclosure = page.locator('#thread-controls .thread-card details.jump-help-collapsible').first();
    await expect(helpDisclosure).toBeVisible();
    await expect(helpDisclosure).not.toHaveAttribute('open', '');

    await helpDisclosure.locator('summary').click();
    await expect(helpDisclosure).toHaveAttribute('open', '');
  });

  test('thread add controls stop at max thread cap', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');
    await page.locator('#gear').click();

    await page.evaluate(() => {
      var cap = Number(window.MAX_THREADS_PER_FRAME || 64);
      var list = [];
      for (var i = 0; i < Math.max(1, cap - 1); i++) {
        list.push(window.sanitizeThreadDescriptor({
          jumpMode: 'fixed',
          jump: (i % 11) + 2,
          width: 2,
          color: '#1982c4'
        }, null));
      }
      window.threads = list;
      window.selectedThreadIndex = list.length - 1;
      window.renderThreadControls();
      window.syncKidControlsFromSelectedThread();
    });

    await page.locator('#add-magic-thread').click();

    await expect.poll(() => page.evaluate(() => {
      return {
        count: window.threads.length,
        addMagicDisabled: !!(window.addMagicThreadBtn && window.addMagicThreadBtn.disabled),
        addAdvancedDisabled: !!(window.addThreadBtn && window.addThreadBtn.disabled)
      };
    })).toEqual({
      count: 64,
      addMagicDisabled: true,
      addAdvancedDisabled: true
    });
  });

  test('advanced formula input syncs immediately to basic formula input', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');
    await page.locator('#gear').click();

    await page.selectOption('#jump-mode-0', 'formula');
    await expect(page.locator('#formula-input-block')).toBeVisible();

    const nextFormula = 'currentHole + (index mod 4)';
    await page.locator('#jump-formula-0').fill(nextFormula);

    await expect(page.locator('#kid-jump-formula')).toHaveValue(nextFormula);
  });

  test('stitching active-connection overlay shows displayed pair and persists on pause', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');

    const connectionOverlay = page.locator('#active-connection-overlay');
    const connectionOverlayLabel = page.locator('#active-connection-overlay-label');

    await page.evaluate(() => {
      stopAnimationIfActive();

      if (holesSlider) {
        holesSlider.value = '96';
      }
      if (advancedHolesNumberInput) {
        advancedHolesNumberInput.value = '96';
      }

      holeNumberRotation = 4;
      if (typeof syncHoleNumberRotationControls === 'function') {
        syncHoleNumberRotationControls();
      }
      if (typeof syncJumpBoundsFromHoleCount === 'function') {
        syncJumpBoundsFromHoleCount();
      }

      nestedFrameEnabled = false;
      if (nestedFrameEnabledInput) nestedFrameEnabledInput.checked = false;
      if (nestedFrameRatioSelect) nestedFrameRatioSelect.disabled = true;

      threads = [sanitizeThreadDescriptor({
        jumpMode: 'fixed',
        jump: 5,
        frameMode: 'outer',
        startHole: 1,
        width: 2,
        color: '#1982c4'
      }, null)];
      selectedThreadIndex = 0;
      renderThreadControls();
      syncKidControlsFromSelectedThread();
      redrawForPathChange();
    });

    await page.locator('#animate').click();
    await expect(connectionOverlay).toBeVisible();
    await expect(connectionOverlayLabel).toContainText(/\d+\s*→\s*\d+/);
    const pairBeforePause = (await connectionOverlayLabel.textContent() || '').trim();

    const overlayPlacement = await page.evaluate(() => {
      var title = document.getElementById('experience-inline');
      var overlay = document.getElementById('active-connection-overlay');
      if (!title || !overlay) return { valid: false };

      var titleRect = title.getBoundingClientRect();
      var overlayRect = overlay.getBoundingClientRect();
      var overlapPx = Math.max(0, titleRect.bottom - overlayRect.top);
      return {
        valid: true,
        // Allow a small overlap to avoid brittle cross-platform font-metric variance.
        overlayBelowTitle: overlayRect.top >= titleRect.top,
        overlapPx: overlapPx,
        centerDelta: Math.abs((overlayRect.left + overlayRect.width / 2) - (titleRect.left + titleRect.width / 2))
      };
    });

    expect(overlayPlacement.valid).toBe(true);
    expect(overlayPlacement.overlayBelowTitle).toBe(true);
    expect(overlayPlacement.overlapPx).toBeLessThan(12);
    expect(overlayPlacement.centerDelta).toBeLessThan(12);

    await page.locator('#animate').click();
    await expect(connectionOverlay).toBeVisible();
    await expect(connectionOverlayLabel).toContainText(/\d+\s*→\s*\d+/);
    const pairAfterPause = (await connectionOverlayLabel.textContent() || '').trim();
    await page.waitForTimeout(250);
    await expect(connectionOverlayLabel).toHaveText(pairAfterPause);
    expect(pairAfterPause).toBeTruthy();
  });

  test('stitching active-thread overlay shows non-styling playback values', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');

    const overlay = page.locator('#active-thread-overlay');
    const overlayLabel = page.locator('#active-thread-overlay-label');

    await page.evaluate(() => {
      nestedFrameEnabled = false;
      if (nestedFrameEnabledInput) nestedFrameEnabledInput.checked = false;
      if (nestedFrameRatioSelect) nestedFrameRatioSelect.disabled = true;

      threads = [sanitizeThreadDescriptor({
        jumpMode: 'connect',
        connectMultiplier: 3,
        frameMode: 'outer',
        startHole: 1,
        width: 2,
        color: '#1982c4'
      }, null)];
      selectedThreadIndex = 0;
      renderThreadControls();
      syncKidControlsFromSelectedThread();
      redrawForPathChange();
    });

    await page.locator('#animate').click();
    await expect(overlay).toBeHidden();

    await page.evaluate(() => {
      stopAnimationIfActive();
      threads = [
        sanitizeThreadDescriptor({
          jumpMode: 'connect',
          connectMultiplier: 3,
          frameMode: 'outer',
          startHole: 1,
          width: 2,
          color: '#1982c4'
        }, null),
        sanitizeThreadDescriptor({
          jumpMode: 'fixed',
          jump: 11,
          frameMode: 'outer',
          startHole: 1,
          width: 2,
          color: '#8ac926'
        }, null)
      ];
      selectedThreadIndex = 0;
      renderThreadControls();
      syncKidControlsFromSelectedThread();
      redrawForPathChange();
    });

    await page.locator('#animate').click();
    await expect(overlay).toBeVisible();
    await expect(overlayLabel).toContainText('Thread: 1, Stitch by: Multiplying, Multiply by: 3');
    await expect(overlayLabel).not.toContainText('Frame:');

    await page.evaluate(() => {
      stopAnimationIfActive();
      nestedFrameEnabled = true;
      if (nestedFrameEnabledInput) nestedFrameEnabledInput.checked = true;
      if (nestedFrameRatioSelect) {
        nestedFrameRatioSelect.disabled = false;
        nestedFrameRatioSelect.value = '0.5';
      }
      nestedFrameRatio = 0.5;

      if (holesSlider) {
        holesSlider.value = '42';
      }
      if (advancedHolesNumberInput) {
        advancedHolesNumberInput.value = '42';
      }
      if (typeof syncJumpBoundsFromHoleCount === 'function') {
        syncJumpBoundsFromHoleCount();
      }

      threads = [
        sanitizeThreadDescriptor({
          jumpMode: 'fixed',
          jump: 20,
          frameMode: 'inner',
          startHole: 1,
          width: 2,
          color: '#1982c4'
        }, null),
        sanitizeThreadDescriptor({
          jumpMode: 'fixed',
          jump: 7,
          frameMode: 'outer',
          startHole: 1,
          width: 2,
          color: '#ffca3a'
        }, null)
      ];
      selectedThreadIndex = 0;
      renderThreadControls();
      syncKidControlsFromSelectedThread();
      redrawForPathChange();
    });

    await page.locator('#animate').click();
    await expect(overlay).toBeVisible();
    await expect(overlayLabel).toContainText('Thread: 1, Frame: Inner, Stitch by: Adding, Add by: 20, Start hole: 1');
  });

  test('basic palette custom dropper applies selected thread color', async ({ page }) => {
    await page.goto('/stitchlab.html');

    await page.evaluate(() => {
      const input = document.getElementById('palette-custom-color-input');
      if (!input) return;
      input.value = '#123abc';
      const inputEvt = document.createEvent('Event');
      inputEvt.initEvent('input', true, true);
      input.dispatchEvent(inputEvt);
    });

    await expect.poll(() => {
      return page.evaluate(() => {
        const index = (typeof window.selectedThreadIndex === 'number' && window.selectedThreadIndex >= 0)
          ? window.selectedThreadIndex
          : 0;
        const thread = window.threads && window.threads[index];
        return thread ? String(thread.color || '').toLowerCase() : null;
      });
    }).toBe('#123abc');
  });

  test('acknowledgments viewer opens from about controls and cycles styles by line', async ({ page }) => {
    await page.goto('/stitchlab.html');

    await page.locator('#experience-info-toggle').click();
    await page.locator('#experience-acknowledgments-toggle').click();

    const modal = page.locator('#acknowledgments-modal');
    await expect(modal).toHaveClass(/open/);

    await expect(page.locator('#acknowledgments-progress')).toContainText('1 /');
    await expect(page.locator('#acknowledgments-style-chip')).toHaveCount(0);

    await page.locator('#acknowledgments-next-btn').click();
    await expect(page.locator('#acknowledgments-progress')).toContainText('2 /');

    await page.locator('#acknowledgments-next-btn').click();
    await expect(page.locator('#acknowledgments-progress')).toContainText('3 /');

    await page.locator('#acknowledgments-next-btn').click();
    await expect(page.locator('#acknowledgments-progress')).toContainText('4 /');
  });

  test('acknowledgments viewer opens from About actions', async ({ page }) => {
    await page.goto('/stitchlab.html');

    await page.locator('#experience-info-toggle').click();
    const aboutFrame = page.frameLocator('#experience-info-html');
    const documentAction = aboutFrame.locator('[data-open-acknowledgments]');
    const panelAction = page.locator('#experience-acknowledgments-toggle');

    if (await documentAction.count()) {
      await expect(documentAction.first()).toBeVisible();
      await documentAction.first().click();
    } else {
      await expect(panelAction).toBeVisible();
      await panelAction.click();
    }

    await expect(page.locator('#acknowledgments-modal')).toHaveClass(/open/);
    await expect(page.locator('#acknowledgments-progress')).toContainText('1 /');
  });

  test('viewing all acknowledgments unlocks acknowledgments song in picker', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');

    await page.locator('#experience-info-toggle').click();
    await page.locator('#experience-acknowledgments-toggle').click();

    const modal = page.locator('#acknowledgments-modal');
    await expect(modal).toHaveClass(/open/);

    await expect.poll(async () => {
      const progressText = await page.locator('#acknowledgments-progress').textContent();
      const match = String(progressText || '').match(/\d+\s*\/\s*(\d+)/);
      return match ? Number(match[1]) : null;
    }).toBeGreaterThan(1);

    const lineCount = await page.evaluate(() => {
      var progressNode = document.getElementById('acknowledgments-progress');
      var progressText = String(progressNode && progressNode.textContent ? progressNode.textContent : '');
      var match = progressText.match(/\d+\s*\/\s*(\d+)/);
      return match ? Number(match[1]) : 0;
    });
    for (let i = 1; i < lineCount; i++) {
      await page.locator('#acknowledgments-next-btn').click();
    }
    await expect(page.locator('#acknowledgments-progress')).toContainText(String(lineCount) + ' / ' + String(lineCount));

    const isUnlocked = await page.evaluate(() => {
      return Array.isArray(window.unlockedSongIds) && window.unlockedSongIds.indexOf('acknowledgments') !== -1;
    });
    expect(isUnlocked).toBe(true);

    await page.locator('#acknowledgments-close-btn').click();
    await expect(modal).not.toHaveClass(/open/);

    await page.evaluate(() => {
      window.hasUnseenSongUnlock = false;
      if (typeof window.syncSongPickerToggleButton === 'function') {
        window.syncSongPickerToggleButton();
      }
    });

    const songToggle = page.locator('#kid-song-toggle');
    await expect(songToggle).toBeEnabled();
    await songToggle.click();

    const acknowledgmentOption = page.locator('#kid-song-menu .kid-song-option[data-song-id="acknowledgments"]');
    await expect(acknowledgmentOption).toBeVisible();
    await expect(acknowledgmentOption).toContainText('[/\\]');
  });

  test('sewing cards viewer opens from About actions and defaults to series 1 card 0 page 34', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');

    await page.locator('#experience-info-toggle').click();

    const panelActions = await page.evaluate(() => {
      const actions = document.querySelector('.experience-info-actions');
      if (!actions) return [];
      return Array.from(actions.querySelectorAll('button')).map((btn) => btn.id);
    });

    expect(panelActions).toContain('experience-narrate-toggle');
    expect(panelActions).toContain('experience-sewing-cards-toggle');
    expect(panelActions).toContain('experience-acknowledgments-toggle');
    expect(panelActions.indexOf('experience-sewing-cards-toggle')).toBeGreaterThan(panelActions.indexOf('experience-narrate-toggle'));
    expect(panelActions.indexOf('experience-sewing-cards-toggle')).toBeLessThan(panelActions.indexOf('experience-acknowledgments-toggle'));

    await page.locator('#experience-sewing-cards-toggle').click();

    const modal = page.locator('#sewing-cards-modal');
    await expect(modal).toHaveClass(/open/);
    await expect(page.locator('#sewing-cards-series-select')).toHaveValue('1');
    await expect(page.locator('#sewing-cards-card-caption')).toContainText('Series 1');
    await expect(page.locator('#sewing-cards-card-caption')).toContainText('Card 0');
    await expect(page.locator('#sewing-pdf-page-label')).toContainText('Page 34');

    const firstThumb = page.locator('#sewing-cards-thumbnails .sewing-cards-thumb').first();
    await expect(firstThumb).toHaveAttribute('aria-selected', 'true');

    await expect.poll(() => {
      return page.evaluate(() => {
        return window.sewingCardsViewerState ? Number(window.sewingCardsViewerState.pdfPage) : null;
      });
    }).toBe(34);
  });

  test('sewing cards image navigation is independent from PDF page navigation', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');

    await page.locator('#experience-info-toggle').click();
    await page.locator('#experience-sewing-cards-toggle').click();

    await expect(page.locator('#sewing-cards-modal')).toHaveClass(/open/);
    await expect(page.locator('#sewing-pdf-page-label')).toContainText('Page 34');

    await page.locator('#sewing-cards-next-btn').click();
    await expect(page.locator('#sewing-cards-card-caption')).toContainText('Card 1');
    await expect(page.locator('#sewing-pdf-page-label')).toContainText('Page 34');

    await expect(page.locator('#sewing-pdf-next-btn')).toBeEnabled();
    await page.locator('#sewing-pdf-next-btn').click();
    await expect(page.locator('#sewing-pdf-page-label')).toContainText('Page 35');
    await expect.poll(() => {
      return page.evaluate(() => {
        return window.sewingCardsViewerState ? Number(window.sewingCardsViewerState.pdfPage) : null;
      });
    }).toBe(35);

    await page.locator('#sewing-cards-next-btn').click();
    await expect(page.locator('#sewing-cards-card-caption')).toContainText('Card 2');
    await expect.poll(() => {
      return page.evaluate(() => {
        return window.sewingCardsViewerState ? Number(window.sewingCardsViewerState.pdfPage) : null;
      });
    }).toBe(35);
    await expect(page.locator('#sewing-pdf-page-label')).toContainText('Page 35');

    await expect(page.locator('#sewing-pdf-prev-btn')).toBeEnabled();
    await page.locator('#sewing-pdf-prev-btn').click();
    await expect.poll(() => {
      return page.evaluate(() => {
        return window.sewingCardsViewerState ? Number(window.sewingCardsViewerState.pdfPage) : null;
      });
    }).toBe(34);
    await expect(page.locator('#sewing-pdf-page-label')).toContainText('Page 34');
  });

  test('sewing cards PDF diagnostics include resolved runtime and first render timing', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');

    await page.locator('#experience-info-toggle').click();
    await page.locator('#experience-sewing-cards-toggle').click();
    await expect(page.locator('#sewing-cards-modal')).toHaveClass(/open/);
    await expect(page.locator('#sewing-pdf-page-label')).toContainText('Page 34');

    await expect.poll(() => {
      return page.evaluate(() => {
        if (typeof window.getSewingPdfDiagnosticsSnapshot !== 'function') return null;
        var snapshot = window.getSewingPdfDiagnosticsSnapshot();
        if (!snapshot) return null;
        if (!snapshot.renderedPage) return null;
        return {
          renderedPage: Number(snapshot.renderedPage || 0),
          totalPages: Number(snapshot.totalPages || 0),
          runtimeKind: String(snapshot.runtimeKind || ''),
          resolvedDocumentPath: String(snapshot.resolvedDocumentPath || ''),
          resolvedWorkerSrc: String(snapshot.resolvedWorkerSrc || ''),
          firstRenderMs: Number(snapshot.firstRenderMs || 0),
          loadAttemptCount: Array.isArray(snapshot.loadAttempts) ? snapshot.loadAttempts.length : 0,
          lastError: String(snapshot.lastError || '')
        };
      });
    }, { timeout: 15000 }).toMatchObject({
      renderedPage: 34,
      runtimeKind: 'web',
      lastError: ''
    });

    const snapshot = await page.evaluate(() => window.getSewingPdfDiagnosticsSnapshot());
    expect(snapshot.totalPages).toBeGreaterThan(0);
    expect(snapshot.resolvedDocumentPath).not.toBe('');
    expect(snapshot.resolvedWorkerSrc).not.toBe('');
    expect(snapshot.firstRenderMs).toBeGreaterThan(0);
    expect(snapshot.loadAttempts.length).toBeGreaterThan(0);
    expect(snapshot.loadAttempts.some((attempt) => attempt && attempt.result === 'success')).toBe(true);
  });

  test('advanced pane stays open during thread-card interactions', async ({ page }) => {
    await page.goto('/stitchlab.html');
    await page.locator('#gear').click();

    const advancedPanel = page.locator('#advanced-panel');
    await expect(advancedPanel).toHaveClass(/open/);

    await page.locator('#thread-controls .thread-card strong').first().click();
    await expect(advancedPanel).toHaveClass(/open/);

    await page.selectOption('#jump-mode-0', 'fixed');
    await expect(page.locator('#start-hole-number-0')).toBeVisible();
    await page.locator('#start-hole-number-0').fill('2');
    await page.locator('#start-hole-number-0').press('Tab');
    await expect(advancedPanel).toHaveClass(/open/);

    await page.selectOption('#jump-mode-0', 'sequence');
    await expect(advancedPanel).toHaveClass(/open/);

    await page.locator('#jump-sequence-0').fill('2,3,5,8');
    await expect(advancedPanel).toHaveClass(/open/);
  });

  test('advanced thread-card drag reorders stack, keeps picker order synced, and persists via URL', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');
    await page.locator('#gear').click();

    await page.evaluate(() => {
      window.threads = [
        window.sanitizeThreadDescriptor({ color: '#ff595e', solidColor: '#ff595e', jump: 3, jumpMode: 'fixed', width: 2 }, null),
        window.sanitizeThreadDescriptor({ color: '#8ac926', solidColor: '#8ac926', jump: 7, jumpMode: 'fixed', width: 2 }, null),
        window.sanitizeThreadDescriptor({ color: '#1982c4', solidColor: '#1982c4', jump: 11, jumpMode: 'fixed', width: 2 }, null)
      ];
      window.selectedThreadIndex = 1;
      window.renderThreadControls();
      window.syncKidControlsFromSelectedThread();
      window.redrawForPathChange();
    });

    await expect(page.locator('#thread-controls .thread-card')).toHaveCount(3);
    await dragThreadCardFromTo(page, 2, 0);

    await expect.poll(() => {
      return page.evaluate(() => window.threads.map((thread) => String(thread.color || '').toLowerCase()));
    }).toEqual(['#1982c4', '#ff595e', '#8ac926']);

    await expect.poll(() => {
      return page.evaluate(() => {
        const options = Array.from(document.querySelectorAll('#kid-thread-menu .kid-thread-option'));
        return options.map((option) => {
          const swatch = option.querySelector('.thread-swatch');
          return (swatch && swatch.style && swatch.style.background) ? String(swatch.style.background).toLowerCase() : '';
        });
      });
    }).toEqual(['rgb(25, 130, 196)', 'rgb(255, 89, 94)', 'rgb(138, 201, 38)']);

    await expect.poll(() => {
      return page.evaluate(() => {
        const encoded = new URL(window.location.href).searchParams.get('stitchingThreadState');
        if (!encoded) return [];
        const parsed = JSON.parse(decodeURIComponent(encoded));
        return Array.isArray(parsed) ? parsed.map((entry) => String(entry.c || '').toLowerCase()) : [];
      });
    }).toEqual(['#1982c4', '#ff595e', '#8ac926']);

    await page.reload();
    await expect.poll(() => {
      return page.evaluate(() => window.threads.map((thread) => String(thread.color || '').toLowerCase()));
    }).toEqual(['#1982c4', '#ff595e', '#8ac926']);
  });

  test('first thread card can be dragged downward to reorder', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');
    await page.locator('#gear').click();

    await page.evaluate(() => {
      window.threads = [
        window.sanitizeThreadDescriptor({ color: '#ff595e', solidColor: '#ff595e', jump: 3, jumpMode: 'fixed', width: 2 }, null),
        window.sanitizeThreadDescriptor({ color: '#8ac926', solidColor: '#8ac926', jump: 7, jumpMode: 'fixed', width: 2 }, null),
        window.sanitizeThreadDescriptor({ color: '#1982c4', solidColor: '#1982c4', jump: 11, jumpMode: 'fixed', width: 2 }, null)
      ];
      window.selectedThreadIndex = 0;
      window.renderThreadControls();
      window.syncKidControlsFromSelectedThread();
      window.redrawForPathChange();
    });

    await dragThreadCardFromTo(page, 0, 1, { drop: 'after' });

    await expect.poll(() => {
      return page.evaluate(() => window.threads.map((thread) => String(thread.color || '').toLowerCase()));
    }).toEqual(['#8ac926', '#ff595e', '#1982c4']);
  });

  test('thread-card reorder is disabled when only one thread exists', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');
    await page.locator('#gear').click();

    await page.evaluate(() => {
      window.threads = [
        window.sanitizeThreadDescriptor({ color: '#ff595e', solidColor: '#ff595e', jump: 3, jumpMode: 'fixed', width: 2 }, null)
      ];
      window.selectedThreadIndex = 0;
      window.renderThreadControls();
      window.syncKidControlsFromSelectedThread();
      window.redrawForPathChange();
    });

    await expect(page.locator('#thread-controls .thread-card')).toHaveCount(1);
    await expect(page.locator('#thread-controls .thread-card').first()).not.toHaveClass(/reorder-enabled/);

    const singleCard = page.locator('#thread-controls .thread-card').first();
    const cardBox = await singleCard.boundingBox();
    if (!cardBox) {
      throw new Error('Single thread card bounds unavailable');
    }
    await page.mouse.move(cardBox.x + cardBox.width / 2, cardBox.y + 12);
    await page.mouse.down();
    await page.mouse.move(cardBox.x + cardBox.width / 2, cardBox.y + cardBox.height - 6, { steps: 6 });
    await page.mouse.up();

    await expect.poll(() => {
      return page.evaluate(() => window.threads.map((thread) => String(thread.color || '').toLowerCase()));
    }).toEqual(['#ff595e']);
  });

  test('kid thread picker selection does not reorder thread stack', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');

    await page.evaluate(() => {
      window.threads = [
        window.sanitizeThreadDescriptor({ color: '#ff595e', solidColor: '#ff595e', jump: 3, jumpMode: 'fixed', width: 2 }, null),
        window.sanitizeThreadDescriptor({ color: '#8ac926', solidColor: '#8ac926', jump: 7, jumpMode: 'fixed', width: 2 }, null),
        window.sanitizeThreadDescriptor({ color: '#1982c4', solidColor: '#1982c4', jump: 11, jumpMode: 'fixed', width: 2 }, null)
      ];
      window.selectedThreadIndex = 0;
      window.renderThreadControls();
      window.syncKidControlsFromSelectedThread();
      window.redrawForPathChange();
    });

    await page.locator('#kid-thread-toggle').click();
    await page.locator('#kid-thread-menu .kid-thread-option').nth(2).click();

    await expect.poll(() => {
      return page.evaluate(() => ({
        selectedThreadIndex: window.selectedThreadIndex,
        order: window.threads.map((thread) => String(thread.color || '').toLowerCase())
      }));
    }).toEqual({
      selectedThreadIndex: 2,
      order: ['#ff595e', '#8ac926', '#1982c4']
    });
  });

  test('advanced pane stays open for top and lower control bars, closes on canvas click', async ({ page }) => {
    await page.goto('/stitchlab.html');
    await page.locator('#gear').click();

    const advancedPanel = page.locator('#advanced-panel');
    await expect(advancedPanel).toHaveClass(/open/);

    await page.locator('.shape-btn[data-shape="square"]').click();
    await expect(advancedPanel).toHaveClass(/open/);

    await page.locator('#holes').click();
    await expect(advancedPanel).toHaveClass(/open/);

    await page.selectOption('#kid-stitch-by', 'add');
    await expect(page.locator('#jump')).toBeVisible();
    await page.locator('#jump').click();
    await expect(advancedPanel).toHaveClass(/open/);

    await page.locator('#canvas-container').click();
    await expect(advancedPanel).not.toHaveClass(/open/);
  });

  test('squarus basic and advanced squares controls stay synchronized', async ({ page }) => {
    await page.goto('/stitchlab.html?version=2&experience=squarus');
    await page.locator('#gear').click();

    await page.selectOption('#squarus-order-inline', '3');
    await expect(page.locator('#squarus-order')).toHaveValue('3');

    await page.selectOption('#squarus-order', '5');
    await expect(page.locator('#squarus-order-inline')).toHaveValue('5');
  });

  test('slider touchmove events are not canceled by global handlers', async ({ page }) => {
    await page.goto('/stitchlab.html');

    const touchMoveProbe = await page.evaluate(() => {
      const slider = document.getElementById('holes');
      if (!slider) {
        return { missingSlider: true };
      }

      const event = document.createEvent('Event');
      event.initEvent('touchmove', true, true);
      const dispatchResult = slider.dispatchEvent(event);

      return {
        missingSlider: false,
        defaultPrevented: event.defaultPrevented,
        dispatchResult
      };
    });

    expect(touchMoveProbe.missingSlider).toBe(false);
    expect(touchMoveProbe.defaultPrevented).toBe(false);
    expect(touchMoveProbe.dispatchResult).toBe(true);
  });

  test('playback remains operable after orientation-style viewport changes', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/stitchlab.html');

    const animateBtn = page.locator('#animate');

    await expect.poll(() => {
      return page.evaluate(() => window.animationPlaybackState);
    }).toBe('idle');

    await animateBtn.click();
    await expect.poll(() => {
      return page.evaluate(() => window.animationPlaybackState);
    }).toBe('playing');

    await page.setViewportSize({ width: 844, height: 390 });
    await expect.poll(() => {
      return page.evaluate(() => window.animationPlaybackState);
    }).toBe('idle');
    await expect(animateBtn).toContainText('Play');

    await animateBtn.click();
    await expect.poll(() => {
      return page.evaluate(() => window.animationPlaybackState);
    }).toBe('playing');

    await animateBtn.click();
    await expect.poll(() => {
      return page.evaluate(() => window.animationPlaybackState);
    }).toBe('paused');
    await expect(animateBtn).toContainText('Resume');

    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(() => {
      return page.evaluate(() => window.animationPlaybackState);
    }).toBe('idle');
    await expect(animateBtn).toContainText('Play');

    await animateBtn.click();
    await expect.poll(() => {
      return page.evaluate(() => window.animationPlaybackState);
    }).toBe('playing');
  });

  test('mobile layout baseline remains usable at phone viewport', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/stitchlab.html');

    // Keep a deterministic control stack height for viewport assertions.
    await page.selectOption('#kid-stitch-by', 'add');

    await expect(page.locator('#shape-bar')).toBeVisible();
    await expect(page.locator('#canvas-container')).toBeVisible();
    await expect(page.locator('#sliders')).toBeVisible();

    const layoutProbe = await page.evaluate(() => {
      const shapeBar = document.getElementById('shape-bar');
      const canvas = document.getElementById('canvas-container');
      const sliders = document.getElementById('sliders');
      if (!shapeBar || !canvas || !sliders) {
        return { ok: false, reason: 'missing-elements' };
      }

      const shapeRect = shapeBar.getBoundingClientRect();
      const canvasRect = canvas.getBoundingClientRect();
      const slidersRect = sliders.getBoundingClientRect();
      const viewportHeight = window.innerHeight;
      const viewportWidth = window.innerWidth;
      const body = document.body;
      const root = document.documentElement;
      const maxScrollWidth = Math.max(body.scrollWidth, root.scrollWidth);

      return {
        ok: true,
        shapeTop: shapeRect.top,
        canvasHeight: canvasRect.height,
        slidersBottom: slidersRect.bottom,
        viewportHeight,
        viewportWidth,
        maxScrollWidth
      };
    });

    expect(layoutProbe.ok).toBe(true);
    expect(layoutProbe.shapeTop).toBeGreaterThanOrEqual(0);
    expect(layoutProbe.canvasHeight).toBeGreaterThanOrEqual(119);
    expect(layoutProbe.slidersBottom).toBeLessThanOrEqual(layoutProbe.viewportHeight + 2);
    expect(layoutProbe.maxScrollWidth).toBeLessThanOrEqual(layoutProbe.viewportWidth + 2);
  });

  test('mashrabiya debug SVG export closes sequence stitch paths', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');
    await unlockMashrabiyaExperienceForTest(page, 12);

    const svgProbe = await page.evaluate(() => {
      if (typeof window.buildCurrentDesignSvgString !== 'function') {
        return { ok: false, reason: 'missing-export-builder' };
      }

      const svgText = window.buildCurrentDesignSvgString({ mashrabiyaIncludeDebugLabels: true });
      if (typeof svgText !== 'string' || !svgText.length) {
        return { ok: false, reason: 'empty-svg' };
      }

      var parser = new DOMParser();
      var doc = parser.parseFromString(svgText, 'image/svg+xml');
      var paths = Array.prototype.slice.call(doc.querySelectorAll('path'));
      var sequencePaths = [];

      function parseMovesAndLines(d) {
        var tokens = String(d || '').trim().match(/[ML]\s*-?\d*\.?\d+\s+-?\d*\.?\d+/gi) || [];
        return tokens.map(function(token) {
          var parts = token.trim().split(/\s+/);
          return {
            cmd: parts[0],
            x: Number(parts[1]),
            y: Number(parts[2])
          };
        });
      }

      function almostEqual(a, b) {
        return Math.abs(Number(a) - Number(b)) <= 1e-6;
      }

      for (var i = 0; i < paths.length; i++) {
        var d = paths[i].getAttribute('d') || '';
        if (d.indexOf('Z') >= 0 || d.indexOf('z') >= 0) {
          continue;
        }
        var points = parseMovesAndLines(d);
        if (points.length < 3) {
          continue;
        }
        var first = points[0];
        var last = points[points.length - 1];
        var isClosedByEndpoint = almostEqual(first.x, last.x) && almostEqual(first.y, last.y);
        sequencePaths.push({
          index: i,
          segmentCount: points.length - 1,
          isClosedByEndpoint: isClosedByEndpoint
        });
      }

      var longSequencePaths = sequencePaths.filter(function(entry) {
        return entry.segmentCount >= 4;
      });

      return {
        ok: true,
        longSequencePathCount: longSequencePaths.length,
        allLongSequencesClosed: longSequencePaths.every(function(entry) { return entry.isClosedByEndpoint; }),
        debug: longSequencePaths.slice(0, 3)
      };
    });

    expect(svgProbe.ok, String(svgProbe.reason || 'unknown')).toBe(true);
    expect(svgProbe.longSequencePathCount).toBeGreaterThanOrEqual(2);
    expect(svgProbe.allLongSequencesClosed).toBe(true);
  });

  test('mashrabiya fold 8 classification and fills match expected point IDs and area coverage', async ({ page }) => {
    await page.goto('/stitchlab.html?version=2&experience=mashrabiya&mashrabiyaFold=8');

    const probe = await page.evaluate(() => {
      function polyArea(vertices) {
        if (!vertices || vertices.length < 3) return 0;
        var sum = 0;
        for (var i = 0; i < vertices.length; i++) {
          var p = vertices[i];
          var q = vertices[(i + 1) % vertices.length];
          sum += (p.x * q.y) - (q.x * p.y);
        }
        return Math.abs(sum) * 0.5;
      }

      var expectedPointIds = [41, 42, 46, 48, 49, 52, 54, 55];
      var expectedPointIdSet = Object.create(null);
      for (var ep = 0; ep < expectedPointIds.length; ep++) {
        expectedPointIdSet[String(expectedPointIds[ep])] = true;
      }

      var previousFold = window.mashrabiyaFold;
      window.mashrabiyaFold = 8;
      var geometry = window.buildMashrabiyaRosetteGeometry(window.mashrabiyaFold, window.mashrabiyaGeometryMode);
      window.mashrabiyaFold = previousFold;

      var faces = geometry.faceDiagnostics && geometry.faceDiagnostics.faces ? geometry.faceDiagnostics.faces : [];
      var pointFaces = [];
      var starFaces = [];
      var petalFaces = [];
      for (var i = 0; i < faces.length; i++) {
        var face = faces[i];
        if (face.classification === 'point') pointFaces.push(face);
        if (face.classification === 'star') starFaces.push(face);
        if (face.classification === 'petal') petalFaces.push(face);
      }

      var pointIds = pointFaces.map(function(face) { return face.id; }).sort(function(a, b) { return a - b; });
      var unexpectedPointIds = pointIds.filter(function(id) { return !expectedPointIdSet[String(id)]; });
      var missingPointIds = expectedPointIds.filter(function(id) {
        return pointIds.indexOf(id) < 0;
      });

      var pointFaceArea = pointFaces.reduce(function(total, face) { return total + (face.areaAbs || 0); }, 0);
      var pointRegionArea = (geometry.pointRegions || []).reduce(function(total, region) {
        return total + polyArea(region);
      }, 0);
      var petalFaceArea = petalFaces.reduce(function(total, face) { return total + (face.areaAbs || 0); }, 0);
      var petalRegionArea = (geometry.petals || []).reduce(function(total, region) {
        return total + polyArea(region);
      }, 0);
      var starFaceArea = starFaces.reduce(function(total, face) { return total + (face.areaAbs || 0); }, 0);
      var starRegionArea = (geometry.starRegions || []).reduce(function(total, region) {
        return total + polyArea(region);
      }, 0);

      return {
        pointIds: pointIds,
        unexpectedPointIds: unexpectedPointIds,
        missingPointIds: missingPointIds,
        counts: {
          pointFaces: pointFaces.length,
          pointRegions: (geometry.pointRegions || []).length,
          petalFaces: petalFaces.length,
          petalRegions: (geometry.petals || []).length,
          starFaces: starFaces.length,
          starRegions: (geometry.starRegions || []).length
        },
        areaRatios: {
          point: pointFaceArea ? (pointRegionArea / pointFaceArea) : null,
          petal: petalFaceArea ? (petalRegionArea / petalFaceArea) : null,
          star: starFaceArea ? (starRegionArea / starFaceArea) : null
        }
      };
    });

    expect(probe.missingPointIds).toEqual([]);
    expect(probe.unexpectedPointIds).toEqual([]);
    expect(probe.counts.pointFaces).toBe(8);
    expect(probe.counts.pointRegions).toBe(8);
    expect(probe.counts.petalFaces).toBe(16);
    expect(probe.counts.petalRegions).toBe(16);
    expect(probe.counts.starFaces).toBe(9);
    expect(probe.counts.starRegions).toBe(9);
    expect(probe.areaRatios.point).toBeCloseTo(1, 6);
    expect(probe.areaRatios.petal).toBeCloseTo(1, 6);
    expect(probe.areaRatios.star).toBeCloseTo(1, 6);
  });

  test('mashrabiya fold 8 and 12 fills are invariant to debug-label toggle', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');
    await unlockMashrabiyaExperienceForTest(page, 12);

    const probe = await page.evaluate(() => {
      function polyArea(vertices) {
        if (!vertices || vertices.length < 3) return 0;
        var sum = 0;
        for (var i = 0; i < vertices.length; i++) {
          var p = vertices[i];
          var q = vertices[(i + 1) % vertices.length];
          sum += (p.x * q.y) - (q.x * p.y);
        }
        return Math.abs(sum) * 0.5;
      }

      function snapshot(fold, debugEnabled) {
        var previousFold = window.mashrabiyaFold;
        var previousDebugEnabled = window.mashrabiyaDebugLabelsEnabled;
        window.mashrabiyaFold = fold;
        window.mashrabiyaDebugLabelsEnabled = !!debugEnabled;
        var geometry = window.buildMashrabiyaRosetteGeometry(window.mashrabiyaFold, window.mashrabiyaGeometryMode);
        window.mashrabiyaFold = previousFold;
        window.mashrabiyaDebugLabelsEnabled = previousDebugEnabled;

        var faces = geometry.faceDiagnostics && geometry.faceDiagnostics.faces ? geometry.faceDiagnostics.faces : [];
        var pointFaces = faces.filter(function(face) { return face.classification === 'point'; });
        var petalFaces = faces.filter(function(face) { return face.classification === 'petal'; });
        var starFaces = faces.filter(function(face) { return face.classification === 'star'; });

        var pointFaceArea = pointFaces.reduce(function(total, face) { return total + (face.areaAbs || 0); }, 0);
        var pointRegionArea = (geometry.pointRegions || []).reduce(function(total, region) {
          return total + polyArea(region);
        }, 0);
        var petalFaceArea = petalFaces.reduce(function(total, face) { return total + (face.areaAbs || 0); }, 0);
        var petalRegionArea = (geometry.petals || []).reduce(function(total, region) {
          return total + polyArea(region);
        }, 0);

        return {
          fold: fold,
          summary: geometry.faceDiagnostics ? geometry.faceDiagnostics.summary : null,
          counts: {
            pointFaces: pointFaces.length,
            pointRegions: (geometry.pointRegions || []).length,
            petalFaces: petalFaces.length,
            petalRegions: (geometry.petals || []).length,
            starFaces: starFaces.length,
            starRegions: (geometry.starRegions || []).length
          },
          areaRatios: {
            point: pointFaceArea ? (pointRegionArea / pointFaceArea) : null,
            petal: petalFaceArea ? (petalRegionArea / petalFaceArea) : null
          }
        };
      }

      return {
        fold8: {
          debugOff: snapshot(8, false),
          debugOn: snapshot(8, true)
        },
        fold12: {
          debugOff: snapshot(12, false),
          debugOn: snapshot(12, true)
        }
      };
    });

    expect(probe.fold8.debugOff.summary).toEqual(probe.fold8.debugOn.summary);
    expect(probe.fold8.debugOff.counts).toEqual(probe.fold8.debugOn.counts);
    expect(probe.fold8.debugOff.areaRatios.point).toBeCloseTo(probe.fold8.debugOn.areaRatios.point, 9);
    expect(probe.fold8.debugOff.areaRatios.petal).toBeCloseTo(probe.fold8.debugOn.areaRatios.petal, 9);
    expect(probe.fold8.debugOff.areaRatios.point).toBeCloseTo(1, 6);
    expect(probe.fold8.debugOff.areaRatios.petal).toBeCloseTo(1, 6);

    expect(probe.fold12.debugOff.summary).toEqual(probe.fold12.debugOn.summary);
    expect(probe.fold12.debugOff.counts).toEqual(probe.fold12.debugOn.counts);
    expect(probe.fold12.debugOff.areaRatios.point).toBeCloseTo(probe.fold12.debugOn.areaRatios.point, 9);
    expect(probe.fold12.debugOff.areaRatios.petal).toBeCloseTo(probe.fold12.debugOn.areaRatios.petal, 9);
    expect(probe.fold12.debugOff.areaRatios.point).toBeCloseTo(1, 6);
    expect(probe.fold12.debugOff.areaRatios.petal).toBeCloseTo(1, 6);
  });

  test('list type variants produce the expected stitch routing', async ({ page }) => {
    await page.goto('/stitchlab.html');

    const probe = await page.evaluate(() => {
      function makeThread(options) {
        options = options || {};
        return {
          jump: Number(options.jump || 1),
          width: Number(options.width || 2),
          color: String(options.color || '#1982c4'),
          solidColor: String(options.solidColor || '#1982c4'),
          startHole: Number(options.startHole || 1),
          sequence: null,
          jumpMode: String(options.jumpMode || 'fixed'),
          jumpFormula: String(options.jumpFormula || 'currentHole + 1'),
          jumpSequence: String(options.jumpSequence || ''),
          jumpSequenceMode: String(options.jumpSequenceMode || 'holes'),
          connectMultiplier: Number(options.connectMultiplier || 2),
          connectOffset: Number(options.connectOffset || 0),
          frameMode: String(options.frameMode || 'outer')
        };
      }

      function setHoleCount(value) {
        if (!window.holesSlider) return;
        window.holesSlider.value = String(value);
        var inputEvt = document.createEvent('Event');
        inputEvt.initEvent('input', true, true);
        window.holesSlider.dispatchEvent(inputEvt);
        var changeEvt = document.createEvent('Event');
        changeEvt.initEvent('change', true, true);
        window.holesSlider.dispatchEvent(changeEvt);
      }

      setHoleCount(10);
      if (typeof window.computePoints === 'function') {
        window.computePoints();
      }

      var holeListThread = makeThread({
        jumpMode: 'sequence',
        jumpSequenceMode: 'holes',
        jumpSequence: '1,1,2,3,5,8',
        startHole: 7
      });

      var stepListThread = makeThread({
        jumpMode: 'sequence',
        jumpSequenceMode: 'steps',
        jumpSequence: '1,2,3',
        startHole: 1
      });

      return {
        holeListSegments: (window.computeSegments(holeListThread) || []).slice(0, 8),
        stepListSegments: (window.computeSegments(stepListThread) || []).slice(0, 8)
      };
    });

    expect(probe.holeListSegments).toEqual([
      [0, 0],
      [0, 1],
      [1, 2],
      [2, 4],
      [4, 7]
    ]);

    expect(probe.stepListSegments).toEqual([
      [0, 1],
      [1, 3],
      [3, 6],
      [6, 7],
      [7, 9],
      [9, 2],
      [2, 0]
    ]);
  });

  test('paramless sequence randomization is ordered and yields at least three segments', async ({ page }) => {
    await page.goto('/stitchlab.html');

    const probe = await page.evaluate(() => {
      function tokenizeSequence(text) {
        return String(text || '')
          .split(/[\s,]+/)
          .map(function(value) { return Number(value); })
          .filter(function(value) { return isFinite(value) && Math.round(value) !== 0; })
          .map(function(value) { return Math.round(value); });
      }

      function isAscending(values) {
        if (!values || values.length <= 1) return true;
        for (var i = 1; i < values.length; i++) {
          if (values[i] < values[i - 1]) return false;
        }
        return true;
      }

      function evaluateMode(sequenceMode) {
        var failures = [];
        var samples = [];

        var originalPickRandomValue = window.pickRandomValue;

        window.pickRandomValue = function(options, fallback) {
          if (Array.isArray(options) && options.length) {
            if (options.indexOf('sequence') !== -1 && options.indexOf('connect') !== -1 && options.indexOf('fixed') !== -1) {
              return 'sequence';
            }
            if (options.indexOf('holes') !== -1 && options.indexOf('steps') !== -1) {
              return sequenceMode;
            }
          }
          return originalPickRandomValue(options, fallback);
        };

        for (var i = 0; i < 24; i++) {
          window.hasAppliedParamlessStitchingRandomization = false;
          window.applyRandomizedStitchingStateForParamlessLoad();

          var thread = (window.threads && window.threads[0]) ? window.threads[0] : null;
          if (!thread || thread.jumpMode !== 'sequence') {
            failures.push({ reason: 'thread-not-sequence', sequenceMode: sequenceMode, thread: thread });
            continue;
          }

          var sourceHoleCount = Math.max(3, window.getThreadSourceHoleCount(thread));
          var numbers = tokenizeSequence(thread.jumpSequence);
          var segments = (window.computeSegments(thread) || []).length;
          var ascending = isAscending(numbers);
          var holesValid = sequenceMode === 'steps'
            ? true
            : numbers.every(function(value) {
              return value >= 1 && value <= sourceHoleCount;
            });

          samples.push({
            sequence: thread.jumpSequence,
            numbers: numbers,
            segments: segments,
            ascending: ascending,
            holesValid: holesValid
          });

          if (!ascending || !holesValid || segments < 3) {
            failures.push({
              sequence: thread.jumpSequence,
              sequenceMode: sequenceMode,
              numbers: numbers,
              sourceHoleCount: sourceHoleCount,
              segments: segments,
              ascending: ascending,
              holesValid: holesValid
            });
          }
        }

        window.pickRandomValue = originalPickRandomValue;

        return {
          failures: failures,
          samples: samples.slice(0, 6)
        };
      }

      var holesProbe = evaluateMode('holes');
      var stepsProbe = evaluateMode('steps');

      return {
        holes: holesProbe,
        steps: stepsProbe
      };
    });

    expect(probe.holes.failures, JSON.stringify(probe.holes.samples)).toEqual([]);
    expect(probe.steps.failures, JSON.stringify(probe.steps.samples)).toEqual([]);
  });

  test('paramless randomization does not choose star frame shape', async ({ page }) => {
    await page.goto('/stitchlab.html');

    const probe = await page.evaluate(() => {
      var runs = 80;
      var seenShapes = [];
      var starSelections = 0;

      for (var i = 0; i < runs; i++) {
        window.hasAppliedParamlessStitchingRandomization = false;
        window.applyRandomizedStitchingStateForParamlessLoad();
        var shape = window.sanitizeShape(window.stitchingFrameShape || window.currentShape || 'circle', 'circle');
        seenShapes.push(shape);
        if (shape === 'star') {
          starSelections += 1;
        }
      }

      return {
        runs: runs,
        starSelections: starSelections,
        seenShapes: Array.from(new Set(seenShapes)).sort()
      };
    });

    expect(probe.starSelections, JSON.stringify(probe)).toBe(0);
  });

  test('start hole is hidden and ignored for list modes', async ({ page }) => {
    await page.goto('/stitchlab.html');

    await page.selectOption('#kid-stitch-by', 'sequence');
    await page.selectOption('#kid-sequence-mode', 'holes');

    await expect(page.locator('#start-hole-block')).toBeHidden();

    await page.selectOption('#kid-sequence-mode', 'steps');
    await expect(page.locator('#start-hole-block')).toBeHidden();

    const probe = await page.evaluate(() => {
      function makeThread(startHole) {
        return {
          jump: 1,
          width: 2,
          color: '#1982c4',
          solidColor: '#1982c4',
          startHole: startHole,
          sequence: null,
          jumpMode: 'sequence',
          jumpFormula: 'currentHole + 1',
          jumpSequence: '1,1,2,3,5,8',
          jumpSequenceMode: 'holes',
          connectMultiplier: 2,
          connectOffset: 0,
          frameMode: 'outer'
        };
      }

      if (window.holesSlider) {
        window.holesSlider.value = '10';
      }
      if (typeof window.computePoints === 'function') {
        window.computePoints();
      }

      var holesA = window.computeSegments(makeThread(1));
      var holesB = window.computeSegments(makeThread(9));

      function makeStepThread(startHole) {
        return {
          jump: 1,
          width: 2,
          color: '#1982c4',
          solidColor: '#1982c4',
          startHole: startHole,
          sequence: null,
          jumpMode: 'sequence',
          jumpFormula: 'currentHole + 1',
          jumpSequence: '1,2,3',
          jumpSequenceMode: 'steps',
          connectMultiplier: 2,
          connectOffset: 0,
          frameMode: 'outer'
        };
      }

      var stepsA = window.computeSegments(makeStepThread(1));
      var stepsB = window.computeSegments(makeStepThread(9));

      return {
        holesEqualSegments: JSON.stringify(holesA) === JSON.stringify(holesB),
        stepsEqualSegments: JSON.stringify(stepsA) === JSON.stringify(stepsB)
      };
    });

    expect(probe.holesEqualSegments).toBe(true);
    expect(probe.stepsEqualSegments).toBe(true);
  });

  test('start hole affects only addition mode threads', async ({ page }) => {
    await page.goto('/stitchlab.html');

    const probe = await page.evaluate(() => {
      function makeThread(options) {
        options = options || {};
        return {
          jump: Number(options.jump || 1),
          width: 2,
          color: '#1982c4',
          solidColor: '#1982c4',
          startHole: Number(options.startHole || 1),
          sequence: null,
          jumpMode: String(options.jumpMode || 'fixed'),
          jumpFormula: 'currentHole + 1',
          jumpSequence: String(options.jumpSequence || ''),
          jumpSequenceMode: String(options.jumpSequenceMode || 'holes'),
          connectMultiplier: Number(options.connectMultiplier || 2),
          connectOffset: 0,
          frameMode: 'outer'
        };
      }

      if (window.holesSlider) {
        window.holesSlider.value = '10';
      }
      if (typeof window.computePoints === 'function') {
        window.computePoints();
      }

      var addA = window.computeSegments(makeThread({ jumpMode: 'fixed', jump: 2, startHole: 1 }));
      var addB = window.computeSegments(makeThread({ jumpMode: 'fixed', jump: 2, startHole: 3 }));

      var mulA = window.computeSegments(makeThread({ jumpMode: 'connect', connectMultiplier: 2, startHole: 1 }));
      var mulB = window.computeSegments(makeThread({ jumpMode: 'connect', connectMultiplier: 2, startHole: 4 }));

      function differs(x, y) {
        return JSON.stringify(x) !== JSON.stringify(y);
      }

      function canonicalUndirectedSet(segments) {
        return (segments || [])
          .map(function(seg) {
            var a = Math.min(seg[0], seg[1]);
            var b = Math.max(seg[0], seg[1]);
            return a + '-' + b;
          })
          .sort()
          .join('|');
      }

      return {
        addDiffers: differs(addA, addB),
        multiplyDiffers: differs(mulA, mulB),
        multiplyStartSourceA: mulA.length ? (mulA[0][0] + 1) : null,
        multiplyStartSourceB: mulB.length ? (mulB[0][0] + 1) : null,
        multiplyEdgeSetA: canonicalUndirectedSet(mulA),
        multiplyEdgeSetB: canonicalUndirectedSet(mulB)
      };
    });

    expect(probe.addDiffers).toBe(true);
    expect(probe.multiplyDiffers).toBe(false);
    expect(probe.multiplyStartSourceA).toBe(1);
    expect(probe.multiplyStartSourceB).toBe(1);
    expect(probe.multiplyEdgeSetA).toBe(probe.multiplyEdgeSetB);
  });

  test('hole number rotation remaps labels and stitch targeting for add, multiply, and Holes list modes', async ({ page }) => {
    await page.goto('/stitchlab.html');

    const probe = await page.evaluate(() => {
      if (window.holesSlider) {
        window.holesSlider.value = '10';
      }
      if (window.advancedHolesNumberInput) {
        window.advancedHolesNumberInput.value = '10';
      }
      if (typeof window.syncJumpBoundsFromHoleCount === 'function') {
        window.syncJumpBoundsFromHoleCount();
      }

      window.holeNumberRotation = 3;
      if (typeof window.syncHoleNumberRotationControls === 'function') {
        window.syncHoleNumberRotationControls();
      }

      function makeThread(options) {
        options = options || {};
        return {
          jump: Number(options.jump || 1),
          width: 2,
          color: '#1982c4',
          solidColor: '#1982c4',
          startHole: Number(options.startHole || 1),
          sequence: null,
          jumpMode: String(options.jumpMode || 'fixed'),
          jumpFormula: 'currentHole + 1',
          jumpSequence: String(options.jumpSequence || ''),
          jumpSequenceMode: String(options.jumpSequenceMode || 'holes'),
          connectMultiplier: Number(options.connectMultiplier || 2),
          connectOffset: 0,
          frameMode: 'outer'
        };
      }

      var addSegments = window.computeSegments(makeThread({ jumpMode: 'fixed', jump: 2, startHole: 1 }));
      var multiplySegments = window.computeSegments(makeThread({ jumpMode: 'connect', connectMultiplier: 2, startHole: 1 }));
      var holeListSegments = window.computeSegments(makeThread({ jumpMode: 'sequence', jumpSequenceMode: 'holes', jumpSequence: '1,3,5', startHole: 1 }));

      return {
        rotation: window.holeNumberRotation,
        sliderMax: window.advancedHoleRotationInput ? Number(window.advancedHoleRotationInput.max) : null,
        labelForPhysicalIndex2: window.getHoleLabelFromPhysicalIndex(2, 10),
        label1MapsToIndex: window.getPhysicalHoleIndexFromLabel(1, 10),
        addFirstFrom: addSegments.length ? addSegments[0][0] : null,
        multiplyFirstFrom: multiplySegments.length ? multiplySegments[0][0] : null,
        holeListFirst: holeListSegments.length ? holeListSegments[0] : null
      };
    });

    expect(probe.rotation).toBe(3);
    expect(probe.sliderMax).toBe(10);
    expect(probe.labelForPhysicalIndex2).toBe(1);
    expect(probe.label1MapsToIndex).toBe(2);
    expect(probe.addFirstFrom).toBe(2);
    expect(probe.multiplyFirstFrom).toBe(2);
    expect(probe.holeListFirst).toEqual([2, 4]);
  });

  test('formula mode uses evaluated values as absolute target holes', async ({ page }) => {
    await page.goto('/stitchlab.html');

    const probe = await page.evaluate(() => {
      function makeFormulaThread(expression) {
        return window.sanitizeThreadDescriptor({
          jumpMode: 'formula',
          jumpFormula: String(expression || ''),
          frameMode: 'outer',
          startHole: 1,
          width: 2,
          color: '#1982c4'
        }, null);
      }

      function setHoleCount(value) {
        if (window.holesSlider) {
          window.holesSlider.value = String(value);
        }
        if (window.advancedHolesNumberInput) {
          window.advancedHolesNumberInput.value = String(value);
        }
        if (typeof window.syncJumpBoundsFromHoleCount === 'function') {
          window.syncJumpBoundsFromHoleCount();
        }
        if (typeof window.computePoints === 'function') {
          window.computePoints();
        }
      }

      function toLabelPairs(segments, holeCount, maxPairs) {
        var pairs = [];
        for (var i = 0; i < segments.length && i < maxPairs; i++) {
          var seg = segments[i];
          pairs.push([
            window.getHoleLabelFromPhysicalIndex(seg[0], holeCount),
            window.getHoleLabelFromPhysicalIndex(seg[1], holeCount)
          ]);
        }
        return pairs;
      }

      setHoleCount(12);

      var constantTarget = makeFormulaThread('4');
      var relativeTarget = makeFormulaThread('currentHole + 4');

      var constantSegments = window.computeSegments(constantTarget) || [];
      var relativeSegments = window.computeSegments(relativeTarget) || [];

      return {
        constantPairs: toLabelPairs(constantSegments, 12, 4),
        relativePairs: toLabelPairs(relativeSegments, 12, 4)
      };
    });

    expect(probe.constantPairs.slice(0, 2)).toEqual([
      [1, 4],
      [4, 1]
    ]);

    expect(probe.relativePairs.slice(0, 3)).toEqual([
      [1, 5],
      [5, 9],
      [9, 1]
    ]);
  });

  test('formula constant target is not interpreted as add-by', async ({ page }) => {
    await page.goto('/stitchlab.html');

    const probe = await page.evaluate(() => {
      function setHoleCount(value) {
        if (window.holesSlider) {
          window.holesSlider.value = String(value);
        }
        if (window.advancedHolesNumberInput) {
          window.advancedHolesNumberInput.value = String(value);
        }
        if (typeof window.syncJumpBoundsFromHoleCount === 'function') {
          window.syncJumpBoundsFromHoleCount();
        }
        if (typeof window.computePoints === 'function') {
          window.computePoints();
        }
      }

      function firstLabelPair(thread) {
        var segments = window.computeSegments(thread) || [];
        if (!segments.length) return null;
        return [
          window.getHoleLabelFromPhysicalIndex(segments[0][0], 12),
          window.getHoleLabelFromPhysicalIndex(segments[0][1], 12)
        ];
      }

      setHoleCount(12);

      var formulaThread = window.sanitizeThreadDescriptor({
        jumpMode: 'formula',
        jumpFormula: '4',
        frameMode: 'outer',
        startHole: 1,
        width: 2,
        color: '#1982c4'
      }, null);

      var addThread = window.sanitizeThreadDescriptor({
        jumpMode: 'fixed',
        jump: 4,
        frameMode: 'outer',
        startHole: 1,
        width: 2,
        color: '#1982c4'
      }, null);

      return {
        formulaFirstPair: firstLabelPair(formulaThread),
        addFirstPair: firstLabelPair(addThread)
      };
    });

    expect(probe.formulaFirstPair).toEqual([1, 4]);
    expect(probe.addFirstPair).toEqual([1, 5]);
    expect(probe.formulaFirstPair).not.toEqual(probe.addFirstPair);
  });

  test('formula validity accepts whitespace expression and keeps it valid', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');
    await page.locator('#gear').click();

    await page.selectOption('#jump-mode-0', 'formula');
    const kidFormulaInput = page.locator('#kid-jump-formula');
    const advancedFormulaInput = page.locator('#jump-formula-0');

    const spacedFormula = 'currentHole +  ( index mod 4 )';
    await kidFormulaInput.fill(spacedFormula);
    await kidFormulaInput.press('Tab');

    await expect(kidFormulaInput).toHaveValue(spacedFormula);
    await expect(advancedFormulaInput).toHaveValue(spacedFormula);
    await expect(kidFormulaInput).not.toHaveClass(/is-invalid-formula/);
    await expect(advancedFormulaInput).not.toHaveClass(/is-invalid-formula/);
  });

  test('formula validity rolls back invalid input to last valid or default fallback', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');
    await page.locator('#gear').click();

    await page.selectOption('#jump-mode-0', 'formula');

    await page.evaluate(() => {
      if (!window.threads || !window.threads.length) return;
      window.threads[0].jumpMode = 'formula';
      window.threads[0].jumpFormula = '';
      delete window.threads[0].lastValidJumpFormula;
      if (typeof window.renderThreadControls === 'function') {
        window.renderThreadControls();
      }
      if (typeof window.syncKidControlsFromSelectedThread === 'function') {
        window.syncKidControlsFromSelectedThread();
      }
    });

    const kidFormulaInput = page.locator('#kid-jump-formula');

    await kidFormulaInput.fill('currentHole + (');
    await kidFormulaInput.press('Tab');
    await expect(kidFormulaInput).toHaveValue('currentHole + 2');
    await expect(kidFormulaInput).not.toHaveClass(/is-invalid-formula/);

    await kidFormulaInput.fill('currentHole + 5');
    await kidFormulaInput.press('Tab');
    await expect(kidFormulaInput).toHaveValue('currentHole + 5');
    await expect(kidFormulaInput).not.toHaveClass(/is-invalid-formula/);

    await kidFormulaInput.fill('bad(');
    await kidFormulaInput.press('Tab');
    await expect(kidFormulaInput).toHaveValue('currentHole + 5');
    await expect(kidFormulaInput).not.toHaveClass(/is-invalid-formula/);
  });

  test('formula validity feedback is delayed while typing', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');
    await page.locator('#gear').click();

    await page.selectOption('#jump-mode-0', 'formula');
    const kidFormulaInput = page.locator('#kid-jump-formula');

    await kidFormulaInput.fill('currentHole + (');
    await expect(kidFormulaInput).not.toHaveClass(/is-invalid-formula/);

    await page.waitForTimeout(120);
    await expect(kidFormulaInput).not.toHaveClass(/is-invalid-formula/);

    await page.waitForTimeout(360);
    await expect(kidFormulaInput).toHaveClass(/is-invalid-formula/);
  });

  test('invalid formula does not serialize to URL and resolves to fallback on commit', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');
    await page.locator('#gear').click();

    await page.selectOption('#jump-mode-0', 'formula');

    await page.evaluate(() => {
      if (!window.threads || !window.threads.length) return;
      window.threads[0].jumpMode = 'formula';
      window.threads[0].jumpFormula = '';
      window.threads[0].lastValidJumpFormula = '';
      window.threads[0].formulaValidationError = false;
      if (typeof window.renderThreadControls === 'function') {
        window.renderThreadControls();
      }
      if (typeof window.syncKidControlsFromSelectedThread === 'function') {
        window.syncKidControlsFromSelectedThread();
      }
      if (typeof window.redrawForPathChange === 'function') {
        window.redrawForPathChange();
      }
    });

    function getFormulaFromUrl() {
      return page.evaluate(() => {
        try {
          var raw = new URL(window.location.href).searchParams.get('stitchingThreadState');
          if (!raw) return null;
          var parsed = JSON.parse(decodeURIComponent(raw));
          if (!Array.isArray(parsed) || !parsed.length) return null;
          return String(parsed[0].f || '');
        } catch (error) {
          return '__parse_error__';
        }
      });
    }

    const kidFormulaInput = page.locator('#kid-jump-formula');
    await kidFormulaInput.fill('currentHole + (');

    await page.waitForTimeout(420);
    await expect(kidFormulaInput).toHaveClass(/is-invalid-formula/);

    await expect.poll(getFormulaFromUrl).not.toBe('currentHole + (');

    await kidFormulaInput.press('Tab');
    await expect(kidFormulaInput).toHaveValue('currentHole + 2');
    await expect.poll(getFormulaFromUrl).toBe('currentHole + 2');
  });

  test('stitching discovery candidates unlock their corresponding discovery cards', async ({ page }) => {
    await page.goto('/stitchlab.html');

    const probe = await page.evaluate(() => {
      function makeThread(options) {
        options = options || {};
        return {
          jump: Number(options.jump || 1),
          width: Number(options.width || 2),
          color: String(options.color || '#1982c4'),
          solidColor: String(options.solidColor || '#1982c4'),
          startHole: Number(options.startHole || 1),
          sequence: null,
          jumpMode: String(options.jumpMode || 'fixed'),
          jumpFormula: String(options.jumpFormula || 'currentHole + 1'),
          jumpSequence: String(options.jumpSequence || ''),
          connectMultiplier: Number(options.connectMultiplier || 2),
          connectOffset: Number(options.connectOffset || 0),
          frameMode: String(options.frameMode || 'outer'),
          sourceHoleCount: options.sourceHoleCount ? Number(options.sourceHoleCount) : undefined
        };
      }

      function setHoleCount(value) {
        if (!window.holesSlider) return;
        window.holesSlider.value = String(value);
        if (window.advancedHolesNumberInput) {
          window.advancedHolesNumberInput.value = String(value);
        }
      }

      function resetDiscoveryState() {
        window.discoveredShapeKeys = Object.create(null);
        window.unlockedSongIds = [];
        window.hasUnseenDiscoveries = false;
        window.hasUnseenSongUnlock = false;
        if (typeof window.renderDiscoveryLibrary === 'function') {
          window.renderDiscoveryLibrary();
        }
      }

      function cardStatusForTitle(titleText) {
        var cardsRoot = document.getElementById('discovery-cards');
        if (!cardsRoot) {
          return { found: false, unlocked: false, preview: false, actionText: '' };
        }

        var cards = Array.prototype.slice.call(cardsRoot.querySelectorAll('.discovery-card'));
        for (var i = 0; i < cards.length; i++) {
          var titleNode = cards[i].querySelector('h4');
          var currentTitle = titleNode ? String(titleNode.textContent || '').replace(/\s+/g, ' ').trim() : '';
          if (currentTitle.indexOf(String(titleText || '')) === -1) continue;
          var actionButtons = Array.prototype.slice.call(cards[i].querySelectorAll('button'));
          var travelBtn = null;
          for (var b = 0; b < actionButtons.length; b++) {
            var textValue = String(actionButtons[b].textContent || '').trim();
            if (/^Travel to\s+/i.test(textValue) || /^Locked:\s+/i.test(textValue)) {
              travelBtn = actionButtons[b];
              break;
            }
          }
          var actionText = travelBtn ? String(travelBtn.textContent || '').trim() : '';
          return {
            found: true,
            preview: cards[i].classList.contains('is-preview'),
            unlocked: !!travelBtn && !cards[i].classList.contains('is-preview') && /^Travel to\s+/i.test(actionText),
            actionText: actionText
          };
        }

        return { found: false, unlocked: false, preview: false, actionText: '' };
      }

      function runCandidate(candidate) {
        var discoveryEntry = window.DISCOVERY_LIBRARY && window.DISCOVERY_LIBRARY[candidate.discoveryKey]
          ? window.DISCOVERY_LIBRARY[candidate.discoveryKey]
          : null;
        var cardTitle = discoveryEntry && discoveryEntry.title
          ? String(discoveryEntry.title)
          : String(candidate.discoveryKey || '');

        if (typeof window.setCurrentExperience === 'function') {
          window.setCurrentExperience('stitching', { suppressUrlSync: true });
        } else {
          window.currentExperienceId = 'stitching';
        }

        if (typeof window.setCurrentShape === 'function') {
          window.setCurrentShape(candidate.shape, false);
        } else {
          window.currentShape = candidate.shape;
        }

        window.nestedFrameEnabled = !!candidate.nestedFrameEnabled;
        window.nestedFrameRatio = Number(candidate.nestedFrameRatio || 0.5);
        setHoleCount(candidate.holes);

        window.threads = candidate.threads.map(function(thread) {
          return makeThread(thread);
        });
        window.selectedThreadIndex = 0;

        if (typeof window.computePoints === 'function') {
          window.computePoints();
        }
        if (typeof window.evaluateDiscoveryCandidates === 'function') {
          window.evaluateDiscoveryCandidates();
        }

        var discovered = !!window.discoveredShapeKeys[candidate.discoveryKey];
        var card = cardStatusForTitle(cardTitle);
        return {
          key: candidate.discoveryKey,
          discovered: discovered,
          card: card
        };
      }

      resetDiscoveryState();

      var candidates = [
        {
          discoveryKey: 'triangle',
          shape: 'circle',
          holes: 3,
          nestedFrameEnabled: false,
          nestedFrameRatio: 0.5,
          threads: [
            { jumpMode: 'fixed', jump: 1, startHole: 1 }
          ]
        },
        {
          discoveryKey: 'square',
          shape: 'square',
          holes: 16,
          nestedFrameEnabled: false,
          nestedFrameRatio: 0.5,
          threads: [
            { jumpMode: 'fixed', jump: 1, startHole: 1 }
          ]
        },
        {
          discoveryKey: 'rosette8',
          shape: 'circle',
          holes: 64,
          nestedFrameEnabled: true,
          nestedFrameRatio: 0.5,
          threads: [
            { jumpMode: 'fixed', jump: 16, startHole: 1 },
            { jumpMode: 'fixed', jump: 16, startHole: 9 },
            { jumpMode: 'fixed', jump: 20, startHole: 3, frameMode: 'bridge-reverse-project', sourceHoleCount: 32 }
          ]
        },
        {
          discoveryKey: 'rosette12',
          shape: 'circle',
          holes: 96,
          nestedFrameEnabled: true,
          nestedFrameRatio: 0.5,
          threads: [
            { jumpMode: 'fixed', jump: 16, startHole: 1 },
            { jumpMode: 'fixed', jump: 16, startHole: 9 },
            { jumpMode: 'fixed', jump: 20, startHole: 3, frameMode: 'bridge-reverse-project', sourceHoleCount: 48 }
          ]
        }
      ];

      return candidates.map(runCandidate);
    });

    for (const result of probe) {
      expect(result.discovered, `Expected ${result.key} to unlock`).toBe(true);
      expect(result.card.found, `Expected ${result.key} card to be present`).toBe(true);
      expect(result.card.preview, `Expected ${result.key} card to leave preview mode`).toBe(false);
      expect(result.card.unlocked, `Expected ${result.key} card action to be travel-enabled`).toBe(true);
    }
  });

  test('square discovery candidates are constrained to square and circle frames', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');

    const probe = await page.evaluate(() => {
      function makeThread(options) {
        options = options || {};
        return {
          color: String(options.color || '#1982c4'),
          jump: Number(options.jump || 1),
          startHole: Number(options.startHole || 1),
          jumpMode: String(options.jumpMode || 'fixed'),
          jumpFormula: String(options.jumpFormula || 'currentHole + 1'),
          jumpSequence: String(options.jumpSequence || ''),
          connectMultiplier: Number(options.connectMultiplier || 2),
          connectOffset: Number(options.connectOffset || 0),
          frameMode: String(options.frameMode || 'outer'),
          sourceHoleCount: options.sourceHoleCount ? Number(options.sourceHoleCount) : undefined
        };
      }

      function setHoleCount(value) {
        if (!window.holesSlider) return;
        window.holesSlider.value = String(value);
        if (window.advancedHolesNumberInput) {
          window.advancedHolesNumberInput.value = String(value);
        }
      }

      function runCandidate(options) {
        options = options || {};
        var shape = String(options.shape || 'circle');
        var holes = Number(options.holes || 16);
        var jump = Number(options.jump || 1);

        window.discoveredShapeKeys = Object.create(null);
        window.unlockedSongIds = [];
        window.hasUnseenDiscoveries = false;
        window.hasUnseenSongUnlock = false;

        if (typeof window.setCurrentExperience === 'function') {
          window.setCurrentExperience('stitching', { suppressUrlSync: true });
        } else {
          window.currentExperienceId = 'stitching';
        }

        if (typeof window.setCurrentShape === 'function') {
          window.setCurrentShape(shape, false);
        } else {
          window.currentShape = shape;
        }

        window.nestedFrameEnabled = false;
        window.nestedFrameRatio = 0.5;
        setHoleCount(holes);
        window.threads = [makeThread({ jumpMode: 'fixed', jump: jump, startHole: 1 })];
        window.selectedThreadIndex = 0;

        if (typeof window.computePoints === 'function') {
          window.computePoints();
        }
        if (typeof window.evaluateDiscoveryCandidates === 'function') {
          window.evaluateDiscoveryCandidates();
        }

        return !!window.discoveredShapeKeys.square;
      }

      return {
        circle: runCandidate({ shape: 'circle', holes: 4, jump: 1 }),
        square: runCandidate({ shape: 'square', holes: 16, jump: 1 }),
        triangle: runCandidate({ shape: 'triangle', holes: 16, jump: 1 }),
        star: runCandidate({ shape: 'star', holes: 16, jump: 1 })
      };
    });

    expect(probe.circle).toBe(true);
    expect(probe.square).toBe(true);
    expect(probe.triangle).toBe(false);
    expect(probe.star).toBe(false);
  });

  test('pattern library supports save rename and delete for user patterns', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');

    await page.locator('#kid-save-toggle').click();
    const saveModal = page.locator('#pattern-save-modal');
    await expect(saveModal).toHaveClass(/open/);

    await page.locator('#pattern-save-name-input').fill('Test Pattern (User) - 1');
    await page.locator('#pattern-save-description-input').fill('Pattern library regression test save flow.');
    await page.locator('#pattern-save-confirm-btn').click();
    await expect(saveModal).not.toHaveClass(/open/);

    await page.evaluate(() => {
      var btn = document.getElementById('discovery-toggle');
      if (btn) btn.click();
    });
    const savedCard = page.locator('.discovery-card').filter({ hasText: 'Test Pattern (User) - 1' }).first();
    await expect(savedCard).toBeVisible();

    await savedCard.getByRole('button', { name: /View Pattern/i }).click();
    const detailModal = page.locator('#pattern-detail-modal');
    await expect(detailModal).toHaveClass(/open/);

    await page.locator('#pattern-detail-rename-btn').click();
    const editModal = page.locator('#pattern-edit-modal');
    await expect(editModal).toHaveClass(/open/);
    await page.locator('#pattern-edit-name-input').fill('Test Pattern (User) - 2');
    await page.locator('#pattern-edit-description-input').fill('Pattern library regression test save flow. updated');
    await page.locator('#pattern-edit-confirm-btn').click();
    await expect(editModal).not.toHaveClass(/open/);
    await expect(page.locator('#pattern-detail-title')).toHaveText('Test Pattern (User) - 2');

    page.once('dialog', async (dialog) => {
      await dialog.accept();
    });
    await page.locator('#pattern-detail-delete-btn').click();
    await expect(detailModal).not.toHaveClass(/open/);

    await expect(page.locator('.discovery-card').filter({ hasText: 'Test Pattern (User) - 2' })).toHaveCount(0);
  });

  test('saved user patterns are alpha-sorted', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');

    const names = ['Zulu Pattern Sort Check', 'alpha pattern sort check', 'Beta Pattern Sort Check'];
    for (const name of names) {
      await page.locator('#kid-save-toggle').click();
      const saveModal = page.locator('#pattern-save-modal');
      await expect(saveModal).toHaveClass(/open/);
      await page.locator('#pattern-save-name-input').fill(name);
      await page.locator('#pattern-save-description-input').fill('Sort order verification entry.');
      await page.locator('#pattern-save-confirm-btn').click();
      await expect(saveModal).not.toHaveClass(/open/);
    }

    const userNames = await page.evaluate(() => {
      if (typeof window.getPatternLibrarySnapshot !== 'function') return [];
      return window.getPatternLibrarySnapshot()
        .filter((record) => record && record.kind === 'user')
        .map((record) => String(record.patternName || ''));
    });

    const targetNames = userNames.filter((name) => /sort check/i.test(name));
    expect(targetNames).toEqual(['alpha pattern sort check', 'Beta Pattern Sort Check', 'Zulu Pattern Sort Check']);
  });

  test('pattern save and edit allow parentheses and colon chars in names and descriptions', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');

    const initialName = 'Square Study: Variant (A)';
    const initialDescription = 'Recipe (intro): jump by one and observe corners.';

    await page.locator('#kid-save-toggle').click();
    const saveModal = page.locator('#pattern-save-modal');
    await expect(saveModal).toHaveClass(/open/);

    await page.locator('#pattern-save-name-input').fill(initialName);
    await page.locator('#pattern-save-description-input').fill(initialDescription);
    await page.locator('#pattern-save-confirm-btn').click();
    await expect(saveModal).not.toHaveClass(/open/);

    await page.evaluate(() => {
      var discoveryToggle = document.getElementById('discovery-toggle');
      if (discoveryToggle) discoveryToggle.click();
    });
    const savedCard = page.locator('.discovery-card').filter({ hasText: initialName }).first();
    await expect(savedCard).toBeVisible();

    await savedCard.getByRole('button', { name: /View Pattern/i }).click();
    await expect(page.locator('#pattern-detail-description')).toContainText(initialDescription);

    await page.locator('#pattern-detail-rename-btn').click();
    const editModal = page.locator('#pattern-edit-modal');
    await expect(editModal).toHaveClass(/open/);

    const renamedName = 'Square Study: Variant (B)';
    const renamedDescription = 'Recipe (advanced): keep ratio 1:2 and rotate labels.';
    await page.locator('#pattern-edit-name-input').fill(renamedName);
    await page.locator('#pattern-edit-description-input').fill(renamedDescription);
    await page.locator('#pattern-edit-confirm-btn').click();
    await expect(editModal).not.toHaveClass(/open/);

    await expect(page.locator('#pattern-detail-title')).toHaveText(renamedName);
    await expect(page.locator('#pattern-detail-description')).toContainText(renamedDescription);
  });

  test('deleting a matching saved pattern does not corrupt discovered pattern records', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');

    await unlockMashrabiyaExperienceForTest(page, 8);

    const beforeDelete = await page.evaluate(async () => {
      if (typeof window.getPatternLibrarySnapshot !== 'function' || typeof window.importPatternLibraryFromJsonText !== 'function') {
        return { ok: false, reason: 'pattern-library-unavailable' };
      }

      var records = window.getPatternLibrarySnapshot();
      var discovery = null;
      for (var i = 0; i < records.length; i++) {
        var rec = records[i];
        if (rec && rec.kind === 'discovery' && rec.discoveryKey === 'rosette8') {
          discovery = rec;
          break;
        }
      }
      if (!discovery) {
        return { ok: false, reason: 'missing-discovery-seed' };
      }

      var importedUserLikeMatch = {
        id: discovery.id,
        kind: 'user',
        isProtected: false,
        patternName: 'Rosette 8 Saved Match',
        patternDescription: 'Regression probe for delete + matching saved record.',
        patternUrl: window.location.origin + '/stitchlab.html',
        patternPreviewFull: discovery.patternPreviewFull || '',
        patternPreviewSmall: discovery.patternPreviewSmall || ''
      };

      await window.importPatternLibraryFromJsonText(JSON.stringify({
        schema: 'stitchlab.pattern',
        version: 1,
        record: importedUserLikeMatch
      }));

      records = window.getPatternLibrarySnapshot();
      var activeRecord = null;
      for (var j = 0; j < records.length; j++) {
        if (records[j] && records[j].id === discovery.id) {
          activeRecord = records[j];
          break;
        }
      }

      return {
        ok: true,
        collidingId: discovery.id,
        activeKindAfterCollision: activeRecord ? activeRecord.kind : null,
        activeDiscoveryKeyAfterCollision: activeRecord ? (activeRecord.discoveryKey || '') : ''
      };
    });

    expect(beforeDelete.ok).toBe(true);
    expect(beforeDelete.activeKindAfterCollision).toBe('user');

    await page.evaluate(async ({ collidingId }) => {
      if (typeof window.deleteUserPattern === 'function') {
        await window.deleteUserPattern(collidingId);
      }
    }, { collidingId: beforeDelete.collidingId });

    await expect.poll(() => page.evaluate(() => {
      if (typeof window.getPatternLibrarySnapshot !== 'function') return false;
      var records = window.getPatternLibrarySnapshot();
      for (var i = 0; i < records.length; i++) {
        var rec = records[i];
        if (rec && rec.kind === 'discovery' && rec.discoveryKey === 'rosette8') {
          return !!rec.isDiscovered;
        }
      }
      return false;
    })).toBe(true);
  });

  test('pattern save and edit block profanity and JSON-like text', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');

    await page.locator('#kid-save-toggle').click();
    const saveModal = page.locator('#pattern-save-modal');
    await expect(saveModal).toHaveClass(/open/);

    await page.locator('#pattern-save-name-input').fill('Family Safe Validation Pattern');
    await page.locator('#pattern-save-description-input').fill('{"script":"nope"}');
    await page.locator('#pattern-save-confirm-btn').click();
    await expect(page.locator('#pattern-save-feedback')).toContainText('family app');

    await page.locator('#pattern-save-description-input').fill('This is bullshit.');
    await page.locator('#pattern-save-confirm-btn').click();
    await expect(page.locator('#pattern-save-feedback')).toContainText('family app');

    await page.locator('#pattern-save-description-input').fill('Clean and valid description.');
    await page.locator('#pattern-save-confirm-btn').click();
    await expect(saveModal).not.toHaveClass(/open/);

    await page.locator('#discovery-toggle').click();
    const savedCard = page.locator('.discovery-card').filter({ hasText: 'Family Safe Validation Pattern' }).first();
    await expect(savedCard).toBeVisible();

    await savedCard.getByRole('button', { name: /View Pattern/i }).click();
    await page.locator('#pattern-detail-rename-btn').click();
    const editModal = page.locator('#pattern-edit-modal');
    await expect(editModal).toHaveClass(/open/);

    await page.locator('#pattern-edit-description-input').fill('javascript:alert(1)');
    await page.locator('#pattern-edit-confirm-btn').click();
    await expect(page.locator('#pattern-edit-feedback')).toContainText('family app');
    await expect(editModal).toHaveClass(/open/);
  });

  test('pattern library import restores exported user pattern records', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');

    var patternName = 'Import Regression Pattern ' + String(Date.now());
    var patternDescription = 'Created for library import regression coverage.';

    await page.locator('#kid-save-toggle').click();
    const saveModal = page.locator('#pattern-save-modal');
    await expect(saveModal).toHaveClass(/open/);
    await page.locator('#pattern-save-name-input').fill(patternName);
    await page.locator('#pattern-save-description-input').fill(patternDescription);
    await page.locator('#pattern-save-confirm-btn').click();
    await expect(saveModal).not.toHaveClass(/open/);

    await page.locator('#discovery-toggle').click();
    const savedCard = page.locator('.discovery-card').filter({ hasText: patternName }).first();
    await expect(savedCard).toBeVisible();

    const importPayload = await page.evaluate(({ targetName }) => {
      if (typeof window.getPatternLibrarySnapshot !== 'function') return null;
      var records = window.getPatternLibrarySnapshot();
      var match = null;
      for (var i = 0; i < records.length; i++) {
        if (records[i] && records[i].patternName === targetName) {
          match = records[i];
          break;
        }
      }
      if (!match) return null;
      return {
        schema: 'stitchlab.patternLibrary',
        version: 1,
        exportedAt: new Date().toISOString(),
        records: [match]
      };
    }, { targetName: patternName });
    expect(importPayload).not.toBeNull();

    await page.evaluate(({ targetName }) => {
      if (typeof window.getPatternLibrarySnapshot !== 'function' || typeof window.deleteUserPattern !== 'function') return;
      var records = window.getPatternLibrarySnapshot();
      var match = null;
      for (var i = 0; i < records.length; i++) {
        if (records[i] && records[i].patternName === targetName && records[i].kind === 'user') {
          match = records[i];
          break;
        }
      }
      if (!match) return;
      return window.deleteUserPattern(match.id).then(function() {
        if (typeof window.renderDiscoveryLibrary === 'function') {
          window.renderDiscoveryLibrary();
        }
      });
    }, { targetName: patternName });

    await expect(page.locator('.discovery-card').filter({ hasText: patternName })).toHaveCount(0);

    const dialogMessages = [];
    page.on('dialog', async (dialog) => {
      dialogMessages.push(dialog.message());
      await dialog.accept();
    });

    const jsonText = JSON.stringify(importPayload, null, 2);
    const chooserPromise = page.waitForEvent('filechooser');
    await page.locator('#pattern-library-import-btn').click();
    const chooser = await chooserPromise;
    await chooser.setFiles({
      name: 'stitchlab-pattern-library-import.json',
      mimeType: 'application/json',
      buffer: Buffer.from(jsonText, 'utf8')
    });

    await expect(savedCard).toBeVisible();
    await expect.poll(() => dialogMessages.length).toBeGreaterThan(0);
    expect(dialogMessages[dialogMessages.length - 1]).toContain('Library import complete. Added: 1, updated: 0, skipped: 0.');
  });

  test('pattern library import accepts file-origin pattern URLs from exported JSON', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');

    var patternName = 'Import File Origin Pattern ' + String(Date.now());

    await page.locator('#kid-save-toggle').click();
    const saveModal = page.locator('#pattern-save-modal');
    await expect(saveModal).toHaveClass(/open/);
    await page.locator('#pattern-save-name-input').fill(patternName);
    await page.locator('#pattern-save-description-input').fill('Import should accept file-origin URLs.');
    await page.locator('#pattern-save-confirm-btn').click();
    await expect(saveModal).not.toHaveClass(/open/);

    await page.evaluate(() => {
      var btn = document.getElementById('discovery-toggle');
      if (btn) btn.click();
    });
    const savedCard = page.locator('.discovery-card').filter({ hasText: patternName }).first();
    await expect(savedCard).toBeVisible();

    const importPayload = await page.evaluate(({ targetName }) => {
      if (typeof window.getPatternLibrarySnapshot !== 'function') return null;
      var records = window.getPatternLibrarySnapshot();
      var match = null;
      for (var i = 0; i < records.length; i++) {
        if (records[i] && records[i].patternName === targetName && records[i].kind === 'user') {
          match = records[i];
          break;
        }
      }
      if (!match) return null;

      var fileOriginUrl = 'file:///tmp/stitchlab.html';
      try {
        var parsed = new URL(String(match.patternUrl || ''), window.location.href);
        fileOriginUrl += String(parsed.search || '');
      } catch (error) {
        fileOriginUrl += '?version=2&experience=stitching';
      }

      var nextRecord = JSON.parse(JSON.stringify(match));
      nextRecord.patternUrl = fileOriginUrl;

      return {
        schema: 'stitchlab.patternLibrary',
        version: 1,
        exportedAt: new Date().toISOString(),
        records: [nextRecord]
      };
    }, { targetName: patternName });
    expect(importPayload).not.toBeNull();

    await page.evaluate(({ targetName }) => {
      if (typeof window.getPatternLibrarySnapshot !== 'function' || typeof window.deleteUserPattern !== 'function') return;
      var records = window.getPatternLibrarySnapshot();
      var match = null;
      for (var i = 0; i < records.length; i++) {
        if (records[i] && records[i].patternName === targetName && records[i].kind === 'user') {
          match = records[i];
          break;
        }
      }
      if (!match) return;
      return window.deleteUserPattern(match.id).then(function() {
        if (typeof window.renderDiscoveryLibrary === 'function') {
          window.renderDiscoveryLibrary();
        }
      });
    }, { targetName: patternName });

    await expect(page.locator('.discovery-card').filter({ hasText: patternName })).toHaveCount(0);

    const dialogMessages = [];
    page.on('dialog', async (dialog) => {
      dialogMessages.push(dialog.message());
      await dialog.accept();
    });

    const chooserPromise = page.waitForEvent('filechooser');
    await page.locator('#pattern-library-import-btn').click();
    const chooser = await chooserPromise;
    await chooser.setFiles({
      name: 'stitchlab-pattern-library-file-origin-import.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(importPayload, null, 2), 'utf8')
    });

    await expect(savedCard).toBeVisible();
    await expect.poll(() => dialogMessages.length).toBeGreaterThan(0);
    expect(dialogMessages[dialogMessages.length - 1]).toContain('Library import complete. Added: 1, updated: 0, skipped: 0.');
  });

  test('single-pattern export produces stitchlab.pattern payload', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');

    var patternName = 'Single Pattern Export ' + String(Date.now());

    await page.locator('#kid-save-toggle').click();
    const saveModal = page.locator('#pattern-save-modal');
    await expect(saveModal).toHaveClass(/open/);
    await page.locator('#pattern-save-name-input').fill(patternName);
    await page.locator('#pattern-save-description-input').fill('Single pattern export regression payload.');
    await page.locator('#pattern-save-confirm-btn').click();
    await expect(saveModal).not.toHaveClass(/open/);

    const exported = await page.evaluate(({ targetName }) => {
      if (typeof window.getPatternLibrarySnapshot !== 'function' || typeof window.exportSinglePatternToJsonFile !== 'function') {
        return null;
      }
      var records = window.getPatternLibrarySnapshot();
      var match = null;
      for (var i = 0; i < records.length; i++) {
        if (records[i] && records[i].kind === 'user' && records[i].patternName === targetName) {
          match = records[i];
          break;
        }
      }
      if (!match) return null;
      return window.exportSinglePatternToJsonFile(match.id);
    }, { targetName: patternName });

    expect(exported).not.toBeNull();
    expect(exported.schema).toBe('stitchlab.pattern');
    expect(exported.record && exported.record.patternName).toBe(patternName);
  });

  test('single-pattern import accepts stitchlab.pattern JSON payload', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');

    var patternName = 'Single Pattern Import ' + String(Date.now());

    await page.locator('#kid-save-toggle').click();
    const saveModal = page.locator('#pattern-save-modal');
    await expect(saveModal).toHaveClass(/open/);
    await page.locator('#pattern-save-name-input').fill(patternName);
    await page.locator('#pattern-save-description-input').fill('Single pattern import regression payload.');
    await page.locator('#pattern-save-confirm-btn').click();
    await expect(saveModal).not.toHaveClass(/open/);

    await page.evaluate(({ targetName }) => {
      if (typeof window.getPatternLibrarySnapshot !== 'function' || typeof window.deleteUserPattern !== 'function') return;
      var records = window.getPatternLibrarySnapshot();
      var match = null;
      for (var i = 0; i < records.length; i++) {
        if (records[i] && records[i].patternName === targetName && records[i].kind === 'user') {
          match = records[i];
          break;
        }
      }
      if (!match) return;
      window.__singlePatternImportPayload = {
        schema: 'stitchlab.pattern',
        version: 1,
        exportedAt: new Date().toISOString(),
        record: JSON.parse(JSON.stringify(match))
      };
      return window.deleteUserPattern(match.id).then(function() {
        if (typeof window.renderDiscoveryLibrary === 'function') {
          window.renderDiscoveryLibrary();
        }
      });
    }, { targetName: patternName });

    const payload = await page.evaluate(() => window.__singlePatternImportPayload || null);
    expect(payload).not.toBeNull();

    await page.evaluate(() => {
      if (window.__singlePatternImportPayload) {
        delete window.__singlePatternImportPayload;
      }
    });

    await page.evaluate(() => {
      var btn = document.getElementById('discovery-toggle');
      if (btn) btn.click();
    });
    await expect(page.locator('.discovery-card').filter({ hasText: patternName })).toHaveCount(0);

    const dialogMessages = [];
    page.on('dialog', async (dialog) => {
      dialogMessages.push(dialog.message());
      await dialog.accept();
    });

    const chooserPromise = page.waitForEvent('filechooser');
    await page.locator('#pattern-library-import-btn').click();
    const chooser = await chooserPromise;
    await chooser.setFiles({
      name: 'single-pattern-import.stitchpattern.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(payload, null, 2), 'utf8')
    });

    await expect(page.locator('.discovery-card').filter({ hasText: patternName }).first()).toBeVisible();
    await expect.poll(() => dialogMessages.length).toBeGreaterThan(0);
    expect(dialogMessages[dialogMessages.length - 1]).toContain('Pattern import complete. Added: 1, updated: 0, skipped: 0.');
  });

  test('pattern save-export-import loop preserves key fields without corruption', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');

    var patternName = 'Loop Integrity Pattern ' + String(Date.now());
    var patternDescription = 'Loop integrity regression payload.';

    await page.locator('#kid-save-toggle').click();
    const saveModal = page.locator('#pattern-save-modal');
    await expect(saveModal).toHaveClass(/open/);
    await page.locator('#pattern-save-name-input').fill(patternName);
    await page.locator('#pattern-save-description-input').fill(patternDescription);
    await page.locator('#pattern-save-confirm-btn').click();
    await expect(saveModal).not.toHaveClass(/open/);

    const exportedPayload = await page.evaluate(({ targetName }) => {
      if (typeof window.getPatternLibrarySnapshot !== 'function') return null;
      var records = window.getPatternLibrarySnapshot();
      var match = null;
      for (var i = 0; i < records.length; i++) {
        if (records[i] && records[i].kind === 'user' && records[i].patternName === targetName) {
          match = records[i];
          break;
        }
      }
      if (!match) return null;
      return {
        schema: 'stitchlab.pattern',
        version: 1,
        exportedAt: new Date().toISOString(),
        record: JSON.parse(JSON.stringify(match))
      };
    }, { targetName: patternName });
    expect(exportedPayload).not.toBeNull();
    expect(exportedPayload.record.patternName).toBe(patternName);
    expect(exportedPayload.record.patternDescription).toBe(patternDescription);

    await page.evaluate(({ targetName }) => {
      if (typeof window.getPatternLibrarySnapshot !== 'function' || typeof window.deleteUserPattern !== 'function') return;
      var records = window.getPatternLibrarySnapshot();
      for (var i = 0; i < records.length; i++) {
        if (records[i] && records[i].kind === 'user' && records[i].patternName === targetName) {
          return window.deleteUserPattern(records[i].id);
        }
      }
    }, { targetName: patternName });

    await page.evaluate(({ payload }) => {
      if (typeof window.importPatternLibraryFromJsonText !== 'function') return;
      return window.importPatternLibraryFromJsonText(JSON.stringify(payload), { allowedMode: 'single' });
    }, { payload: exportedPayload });

    const importedProbe = await page.evaluate(({ targetName }) => {
      if (typeof window.getPatternLibrarySnapshot !== 'function') return null;
      var records = window.getPatternLibrarySnapshot();
      for (var i = 0; i < records.length; i++) {
        if (records[i] && records[i].kind === 'user' && records[i].patternName === targetName) {
          return {
            patternName: records[i].patternName,
            patternDescription: records[i].patternDescription,
            patternUrl: records[i].patternUrl
          };
        }
      }
      return null;
    }, { targetName: patternName });

    expect(importedProbe).not.toBeNull();
    expect(importedProbe.patternName).toBe(patternName);
    expect(importedProbe.patternDescription).toBe(patternDescription);
    expect(String(importedProbe.patternUrl || '')).toContain('stitchlab.html');
  });

  test('packaged-runtime diagnostics log captures export failures and persists across reload', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');

    await page.evaluate(() => {
      if (typeof window.clearPackagedRuntimeErrorLog === 'function') {
        window.clearPackagedRuntimeErrorLog();
      }
      if (!window.platformServices || typeof window.platformServices.saveFile !== 'function') return;
      var originalSaveFile = window.platformServices.saveFile.bind(window.platformServices);
      window.__runtimeLogProbe = {
        restore: function() {
          if (window.platformServices) {
            window.platformServices.saveFile = originalSaveFile;
          }
        }
      };
      window.platformServices.saveFile = async function() {
        return {
          ok: false,
          status: 'error',
          error: 'Injected export save failure'
        };
      };
    });

    const dialogMessages = [];
    page.on('dialog', async (dialog) => {
      dialogMessages.push(dialog.message());
      await dialog.accept();
    });

    await page.locator('#gear').click();
    await page.locator('#advanced-export-svg').click();
    await page.locator('#export-confirm-btn').click();

    await expect.poll(() => dialogMessages.length).toBeGreaterThan(0);
    expect(dialogMessages[dialogMessages.length - 1]).toContain('Export failed');

    const beforeReload = await page.evaluate(() => {
      if (typeof window.getPackagedRuntimeErrorLog !== 'function') return [];
      return window.getPackagedRuntimeErrorLog();
    });
    expect(beforeReload.length).toBeGreaterThan(0);
    expect(beforeReload.some((entry) => entry && (entry.event === 'export.save.failed' || entry.event === 'export.modal.failed'))).toBe(true);

    await page.evaluate(() => {
      if (window.__runtimeLogProbe && typeof window.__runtimeLogProbe.restore === 'function') {
        window.__runtimeLogProbe.restore();
      }
    });

    await page.reload();

    const afterReload = await page.evaluate(() => {
      if (typeof window.getPackagedRuntimeErrorLog !== 'function') return [];
      return window.getPackagedRuntimeErrorLog();
    });
    expect(afterReload.length).toBeGreaterThan(0);
    expect(afterReload.some((entry) => entry && (entry.event === 'export.save.failed' || entry.event === 'export.modal.failed'))).toBe(true);
  });

  test('pattern library import rename conflict prompt can apply imported rename', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');

    var originalName = 'Rename Prompt Base ' + String(Date.now());
    var importedName = originalName + ' Imported';

    await page.locator('#kid-save-toggle').click();
    const saveModal = page.locator('#pattern-save-modal');
    await expect(saveModal).toHaveClass(/open/);
    await page.locator('#pattern-save-name-input').fill(originalName);
    await page.locator('#pattern-save-description-input').fill('Rename conflict prompt apply-path coverage.');
    await page.locator('#pattern-save-confirm-btn').click();
    await expect(saveModal).not.toHaveClass(/open/);

    const probe = await page.evaluate(({ startName, nextName }) => {
      if (typeof window.getPatternLibrarySnapshot !== 'function' || typeof window.importPatternLibraryFromJsonText !== 'function') {
        return { ok: false, reason: 'hooks-missing' };
      }

      var records = window.getPatternLibrarySnapshot();
      var match = null;
      for (var i = 0; i < records.length; i++) {
        if (records[i] && records[i].kind === 'user' && records[i].patternName === startName) {
          match = records[i];
          break;
        }
      }
      if (!match) {
        return { ok: false, reason: 'missing-seed-record' };
      }

      var payloadRecord = JSON.parse(JSON.stringify(match));
      payloadRecord.patternName = nextName;
      payloadRecord.patternNameKey = String(nextName || '').toLowerCase();

      var payload = {
        schema: 'stitchlab.patternLibrary',
        version: 1,
        exportedAt: new Date().toISOString(),
        records: [payloadRecord]
      };

      var promptCount = 0;
      var originalPrompt = window.prompt;
      window.prompt = function() {
        promptCount += 1;
        return 'A';
      };

      return window.importPatternLibraryFromJsonText(JSON.stringify(payload)).then(function(result) {
        window.prompt = originalPrompt;
        if (typeof window.getPatternRecordById !== 'function') {
          return { ok: false, reason: 'missing-readback', promptCount: promptCount };
        }
        var updated = window.getPatternRecordById(match.id);
        return {
          ok: true,
          promptCount: promptCount,
          updatedName: updated ? String(updated.patternName || '') : '',
          result: result
        };
      }).catch(function(error) {
        window.prompt = originalPrompt;
        return {
          ok: false,
          reason: (error && error.message) ? error.message : 'import-failed',
          promptCount: promptCount
        };
      });
    }, { startName: originalName, nextName: importedName });

    expect(probe.ok).toBe(true);
    expect(probe.promptCount).toBeGreaterThan(0);
    expect(probe.updatedName).toBe(importedName);
    expect(probe.result && probe.result.updatedCount).toBe(1);
  });

  test('pattern detail load restores saved stitching state to app controls', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');
    const patternName = 'Load Restore Pattern ' + String(Date.now());

    await page.locator('.shape-btn[data-shape="triangle"]').click();
    await page.evaluate(() => {
      function setRangeValue(id, value) {
        var slider = document.getElementById(id);
        if (!slider) return;
        slider.value = String(value);
        var inputEvt = document.createEvent('Event');
        inputEvt.initEvent('input', true, true);
        slider.dispatchEvent(inputEvt);
        var changeEvt = document.createEvent('Event');
        changeEvt.initEvent('change', true, true);
        slider.dispatchEvent(changeEvt);
      }
      setRangeValue('holes', 27);
      setRangeValue('jump', 7);
    });

    await page.locator('#kid-save-toggle').click();
    const saveModal = page.locator('#pattern-save-modal');
    await expect(saveModal).toHaveClass(/open/);
    await page.locator('#pattern-save-name-input').fill(patternName);
    await page.locator('#pattern-save-description-input').fill('Load should restore triangle, 27 holes, and add 7.');
    await page.locator('#pattern-save-confirm-btn').click();
    await expect(saveModal).not.toHaveClass(/open/);

    await page.locator('.shape-btn[data-shape="square"]').click();
    await page.evaluate(() => {
      function setRangeValue(id, value) {
        var slider = document.getElementById(id);
        if (!slider) return;
        slider.value = String(value);
        var inputEvt = document.createEvent('Event');
        inputEvt.initEvent('input', true, true);
        slider.dispatchEvent(inputEvt);
        var changeEvt = document.createEvent('Event');
        changeEvt.initEvent('change', true, true);
        slider.dispatchEvent(changeEvt);
      }
      setRangeValue('holes', 45);
      setRangeValue('jump', 3);
    });

    await expect(page.locator('.shape-btn[data-shape="square"]')).toHaveClass(/active/);
    await expect(page.locator('#holes')).toHaveValue('45');
    await expect(page.locator('#jump')).toHaveValue('3');

    await page.locator('#discovery-toggle').click();
    const savedCard = page.locator('.discovery-card').filter({ hasText: patternName }).first();
    await expect(savedCard).toBeVisible();
    await savedCard.getByRole('button', { name: /View Pattern/i }).click();

    const detailModal = page.locator('#pattern-detail-modal');
    await expect(detailModal).toHaveClass(/open/);
    await page.locator('#pattern-detail-load-btn').click();

    await expect(detailModal).not.toHaveClass(/open/);
    await expect(page.locator('.shape-btn[data-shape="triangle"]')).toHaveClass(/active/);
    await expect(page.locator('#holes')).toHaveValue('27');
    await expect.poll(() => new URL(page.url()).searchParams.get('stitchingShape')).toBe('triangle');
    await expect.poll(() => new URL(page.url()).searchParams.get('stitchingHoles')).toBe('27');
  });

  test('pattern detail load restores extended hole-count patterns above default limit', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');
    const patternName = 'Extended Hole Count Load ' + String(Date.now());

    await page.evaluate(() => {
      if (typeof applyConfiguredMaxHoles === 'function') {
        applyConfiguredMaxHoles(1024);
      }
      function setRangeValue(id, value) {
        var slider = document.getElementById(id);
        if (!slider) return;
        slider.value = String(value);
        var inputEvt = document.createEvent('Event');
        inputEvt.initEvent('input', true, true);
        slider.dispatchEvent(inputEvt);
        var changeEvt = document.createEvent('Event');
        changeEvt.initEvent('change', true, true);
        slider.dispatchEvent(changeEvt);
      }
      setRangeValue('holes', 240);
      setRangeValue('jump', 11);
      if (typeof scheduleUrlStateSync === 'function') {
        scheduleUrlStateSync(true);
      }
    });

    await expect(page.locator('#holes')).toHaveValue('240');

    await page.locator('#kid-save-toggle').click();
    const saveModal = page.locator('#pattern-save-modal');
    await expect(saveModal).toHaveClass(/open/);
    await page.locator('#pattern-save-name-input').fill(patternName);
    await page.locator('#pattern-save-description-input').fill('Pattern with extended holes should restore max and value.');
    await page.locator('#pattern-save-confirm-btn').click();
    await expect(saveModal).not.toHaveClass(/open/);

    await page.evaluate(() => {
      if (typeof applyConfiguredMaxHoles === 'function') {
        applyConfiguredMaxHoles(144);
      }
      function setRangeValue(id, value) {
        var slider = document.getElementById(id);
        if (!slider) return;
        slider.value = String(value);
        var inputEvt = document.createEvent('Event');
        inputEvt.initEvent('input', true, true);
        slider.dispatchEvent(inputEvt);
        var changeEvt = document.createEvent('Event');
        changeEvt.initEvent('change', true, true);
        slider.dispatchEvent(changeEvt);
      }
      setRangeValue('holes', 60);
    });
    await expect(page.locator('#holes')).toHaveValue('60');

    await page.evaluate(() => {
      var discoveryToggle = document.getElementById('discovery-toggle');
      if (discoveryToggle) discoveryToggle.click();
    });
    const savedCard = page.locator('.discovery-card').filter({ hasText: patternName }).first();
    await expect(savedCard).toBeVisible();
    await savedCard.getByRole('button', { name: /View Pattern/i }).click();

    const detailModal = page.locator('#pattern-detail-modal');
    await expect(detailModal).toHaveClass(/open/);
    await page.locator('#pattern-detail-load-btn').click();
    await expect(detailModal).not.toHaveClass(/open/);

    await expect(page.locator('#holes')).toHaveValue('240');
    await expect.poll(() => page.evaluate(() => {
      var maxSelect = document.getElementById('advanced-holes-max');
      return String(maxSelect && maxSelect.value || '');
    })).toBe('1024');
    await expect.poll(() => new URL(page.url()).searchParams.get('stitchingHoles')).toBe('240');
    await expect.poll(() => new URL(page.url()).searchParams.get('stitchingHolesMax')).toBe('1024');
  });

  test('pattern detail load for user patterns preserves currently active song and tempo', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');
    const patternName = 'User Load Playback Stability ' + String(Date.now());

    const savedPlayback = await page.evaluate(() => {
      if (typeof window.setCurrentSong !== 'function' || typeof window.applyTempoValue !== 'function') return null;
      var sourceSongId = window.currentSongId === 'triangle' ? 'bach' : 'triangle';
      if (!window.MUSIC_LIBRARY || !window.MUSIC_LIBRARY[sourceSongId]) {
        sourceSongId = 'bach';
      }

      window.setCurrentSong(sourceSongId, { allowLockedSong: true, suppressUrlSync: true });
      var tempoOptions = (typeof window.getTempoOptionsForSong === 'function')
        ? window.getTempoOptionsForSong(sourceSongId)
        : [];
      var sourceBpm = (Array.isArray(tempoOptions) && tempoOptions.length)
        ? tempoOptions[tempoOptions.length - 1]
        : (window.currentAnimationBpm || 120);
      window.applyTempoValue(sourceBpm, { suppressUrlSync: true });
      if (typeof window.scheduleUrlStateSync === 'function') {
        window.scheduleUrlStateSync(true);
      }

      return {
        songId: String(window.currentSongId || ''),
        bpm: Number(window.currentAnimationBpm || 0),
        isMuted: !!window.isMusicMuted
      };
    });

    expect(savedPlayback).not.toBeNull();
    expect(savedPlayback.songId).toBeTruthy();

    await page.locator('#kid-save-toggle').click();
    const saveModal = page.locator('#pattern-save-modal');
    await expect(saveModal).toHaveClass(/open/);
    await page.locator('#pattern-save-name-input').fill(patternName);
    await page.locator('#pattern-save-description-input').fill('User pattern playback should preserve current song and tempo when loaded.');
    await page.locator('#pattern-save-confirm-btn').click();
    await expect(saveModal).not.toHaveClass(/open/);

    const activePlaybackBeforeLoad = await page.evaluate((savedSongId) => {
      if (typeof window.setCurrentSong !== 'function' || typeof window.applyTempoValue !== 'function') return null;
      var candidateSongIds = ['bach', 'square', 'triangle', 'rosette'];
      var targetSongId = 'bach';
      for (var i = 0; i < candidateSongIds.length; i++) {
        var id = candidateSongIds[i];
        if (id !== savedSongId && window.MUSIC_LIBRARY && window.MUSIC_LIBRARY[id]) {
          targetSongId = id;
          break;
        }
      }

      window.setCurrentSong(targetSongId, { allowLockedSong: true, suppressUrlSync: true });
      var tempoOptions = (typeof window.getTempoOptionsForSong === 'function')
        ? window.getTempoOptionsForSong(targetSongId)
        : [];
      var targetBpm = (Array.isArray(tempoOptions) && tempoOptions.length)
        ? tempoOptions[0]
        : (window.currentAnimationBpm || 120);
      window.applyTempoValue(targetBpm, { suppressUrlSync: true });
      if (typeof window.scheduleUrlStateSync === 'function') {
        window.scheduleUrlStateSync(true);
      }

      return {
        songId: String(window.currentSongId || ''),
        bpm: Number(window.currentAnimationBpm || 0),
        isMuted: !!window.isMusicMuted
      };
    }, savedPlayback.songId);

    expect(activePlaybackBeforeLoad).not.toBeNull();
    expect(activePlaybackBeforeLoad.songId).toBeTruthy();
    expect(typeof activePlaybackBeforeLoad.isMuted).toBe('boolean');

    const playbackPositionBeforeLoad = await page.evaluate(async () => {
      var audio = window.joyAudio;
      if (!audio) return 0;

      if (audio.readyState < 1) {
        await new Promise((resolve) => {
          audio.addEventListener('loadedmetadata', resolve, { once: true });
        });
      }

      var duration = Number(audio.duration || 0);
      var targetTime = 2.5;
      if (isFinite(duration) && duration > 1) {
        targetTime = Math.max(0.5, Math.min(2.5, duration - 0.25));
      }

      try {
        audio.currentTime = targetTime;
      } catch (error) {
        // Ignore seek rejections in browser edge cases.
      }

      if (audio.paused) {
        try {
          await audio.play();
        } catch (error) {
          // Autoplay policy may reject; currentTime should still remain set.
        }
      }

      return Number(audio.currentTime || 0);
    });

    await page.locator('#discovery-toggle').click();
    const savedCard = page.locator('.discovery-card').filter({ hasText: patternName }).first();
    await expect(savedCard).toBeVisible();
    await savedCard.getByRole('button', { name: /View Pattern/i }).click();

    const detailModal = page.locator('#pattern-detail-modal');
    await expect(detailModal).toHaveClass(/open/);
    await page.locator('#pattern-detail-load-btn').click();

    await expect(detailModal).not.toHaveClass(/open/);
    await expect.poll(() => page.evaluate(() => String(window.currentSongId || ''))).toBe(activePlaybackBeforeLoad.songId);
    await expect.poll(() => page.evaluate(() => Number(window.currentAnimationBpm || 0))).toBe(activePlaybackBeforeLoad.bpm);
    await expect.poll(() => page.evaluate(() => !!window.isMusicMuted)).toBe(activePlaybackBeforeLoad.isMuted);
    await expect.poll(() => new URL(page.url()).searchParams.get('song')).toBe(activePlaybackBeforeLoad.songId);
    await expect.poll(() => Number(new URL(page.url()).searchParams.get('bpm') || '0')).toBe(activePlaybackBeforeLoad.bpm);
    await expect.poll(() => new URL(page.url()).searchParams.get('musicMuted')).toBe(activePlaybackBeforeLoad.isMuted ? '1' : '0');
    const playbackAfterLoad = await page.evaluate(() => ({
      currentTime: Number(window.joyAudio && window.joyAudio.currentTime || 0),
      paused: !!(window.joyAudio && window.joyAudio.paused)
    }));
    expect(Number.isFinite(playbackAfterLoad.currentTime)).toBe(true);
    if (!playbackAfterLoad.paused && playbackPositionBeforeLoad > 0.6) {
      expect(playbackAfterLoad.currentTime).toBeGreaterThan(Math.max(0.4, playbackPositionBeforeLoad - 0.6));
    }
  });

  test('pattern detail load for discovery patterns performs navigation and can reset playback position', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');

    await page.evaluate(async () => {
      if (typeof window.unlockDiscovery !== 'function') return;
      var maybePromise = window.unlockDiscovery('triangle');
      if (maybePromise && typeof maybePromise.then === 'function') {
        await maybePromise;
      }
      if (typeof window.renderDiscoveryLibrary === 'function') {
        window.renderDiscoveryLibrary();
      }
    });

    await page.evaluate(async () => {
      if (typeof window.setCurrentSong === 'function') {
        window.setCurrentSong('bach', { allowLockedSong: true, suppressUrlSync: true });
      }
      if (typeof window.applyTempoValue === 'function') {
        window.applyTempoValue(168, { suppressUrlSync: true });
      }
      var audio = window.joyAudio;
      if (!audio) return;
      if (audio.readyState < 1) {
        await new Promise((resolve) => {
          audio.addEventListener('loadedmetadata', resolve, { once: true });
        });
      }
      try {
        audio.currentTime = 2.5;
      } catch (error) {
        // Ignore seek errors in edge runtimes.
      }
      if (audio.paused) {
        try {
          await audio.play();
        } catch (error) {
          // Autoplay policies may block play in some environments.
        }
      }
      if (typeof window.scheduleUrlStateSync === 'function') {
        window.scheduleUrlStateSync(true);
      }
    });

    await page.evaluate(() => {
      var toggle = document.getElementById('discovery-toggle');
      if (toggle) toggle.click();
    });
    await expect(page.locator('#discovery-panel')).toHaveClass(/open/);
    const discoveryCard = page.locator('.discovery-card').filter({ hasText: /triangle/i }).first();
    await expect(discoveryCard).toBeVisible();
    await discoveryCard.getByRole('button', { name: /View Pattern/i }).click();

    const detailModal = page.locator('#pattern-detail-modal');
    await expect(detailModal).toHaveClass(/open/);

    const urlBeforeLoad = page.url();
    await Promise.all([
      page.waitForNavigation(),
      page.locator('#pattern-detail-load-btn').click()
    ]);

    await expect.poll(() => page.url()).not.toBe(urlBeforeLoad);
    await expect.poll(() => page.evaluate(() => Number(window.joyAudio && window.joyAudio.currentTime || 0))).toBeLessThan(1.2);
  });

  test('pattern save preview and saved load respect border and hole-number toggles', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');

    const onboardingTour = page.locator('#onboarding-tour');
    if (await onboardingTour.isVisible()) {
      await page.locator('#onboarding-tour-skip').click();
      await expect(onboardingTour).toBeHidden();
    }
    await expect(page.locator('#onboarding-quickstart')).toBeHidden();
    await expect(onboardingTour).toBeHidden();

    await page.locator('#gear').click();
    await page.locator('#advanced-border-enabled').uncheck();
    await page.locator('#advanced-hole-numbers').uncheck();

    await expect(page.locator('#advanced-border-enabled')).not.toBeChecked();
    await expect(page.locator('#advanced-hole-numbers')).not.toBeChecked();

    await page.locator('#kid-save-toggle').click();
    const saveModal = page.locator('#pattern-save-modal');
    await expect(saveModal).toHaveClass(/open/);

    const previewProbe = await page.evaluate(() => {
      var preview = document.getElementById('pattern-save-preview');
      var markup = String(preview && preview.innerHTML || '');
      return {
        hasHoleLabelText: /<text\b/i.test(markup),
        hasBorderPath: /stroke-miterlimit\s*=\s*"8"/i.test(markup)
      };
    });

    expect(previewProbe.hasHoleLabelText).toBe(false);
    expect(previewProbe.hasBorderPath).toBe(false);

    await page.locator('#pattern-save-name-input').fill('Toggle Fidelity Pattern');
    await page.locator('#pattern-save-description-input').fill('Saved state should preserve disabled border and hole numbers.');
    await page.locator('#pattern-save-confirm-btn').click();
    await expect(saveModal).not.toHaveClass(/open/);

    await page.locator('#advanced-border-enabled').check();
    await page.locator('#advanced-hole-numbers').check();
    await expect(page.locator('#advanced-border-enabled')).toBeChecked();
    await expect(page.locator('#advanced-hole-numbers')).toBeChecked();

    await page.locator('#discovery-toggle').click();
    const savedCard = page.locator('.discovery-card').filter({ hasText: 'Toggle Fidelity Pattern' }).first();
    await expect(savedCard).toBeVisible();
    await savedCard.getByRole('button', { name: /View Pattern/i }).click();

    const detailModal = page.locator('#pattern-detail-modal');
    await expect(detailModal).toHaveClass(/open/);
    await page.locator('#pattern-detail-load-btn').click();

    await expect(detailModal).not.toHaveClass(/open/);
    await expect(page.locator('#advanced-border-enabled')).not.toBeChecked();
    await expect(page.locator('#advanced-hole-numbers')).not.toBeChecked();
  });

  test('pattern detail export flow uses pattern name for filename and creates a download blob', async ({ page }) => {
    await page.addInitScript(() => {
      function installBlobProbe(win) {
        if (!win || !win.URL || win.URL.__stitchlabBlobProbeInstalled) return;
        var originalCreateObjectURL = win.URL.createObjectURL.bind(win.URL);
        win.URL.createObjectURL = function(blob) {
          try {
            if (win.top) {
              win.top.__patternDetailExportBlobProbe = win.top.__patternDetailExportBlobProbe || { count: 0, files: [] };
              win.top.__patternDetailExportBlobProbe.count += 1;
              win.top.__patternDetailExportBlobProbe.files.push({
                size: Number(blob && blob.size || 0),
                type: String(blob && blob.type || '')
              });
            }
          } catch (error) {
            // Ignore cross-context probe failures.
          }
          return originalCreateObjectURL(blob);
        };
        win.URL.__stitchlabBlobProbeInstalled = true;
      }

      function installDownloadProbe(win) {
        if (!win || !win.document || win.document.__stitchlabDownloadProbeInstalled) return;
        var originalCreateElement = win.document.createElement.bind(win.document);
        win.document.createElement = function(tagName) {
          var element = originalCreateElement(tagName);
          if (String(tagName || '').toLowerCase() !== 'a' || !element || typeof element.click !== 'function') {
            return element;
          }
          var originalClick = element.click.bind(element);
          element.click = function() {
            try {
              if (win.top) {
                win.top.__patternDetailExportBlobProbe = win.top.__patternDetailExportBlobProbe || { count: 0, files: [], downloads: [] };
                win.top.__patternDetailExportBlobProbe.downloads = win.top.__patternDetailExportBlobProbe.downloads || [];
                win.top.__patternDetailExportBlobProbe.downloads.push(String(element.download || ''));
              }
            } catch (error) {
              // Ignore cross-context probe failures.
            }
            return originalClick();
          };
          return element;
        };
        win.document.__stitchlabDownloadProbeInstalled = true;
      }

      installBlobProbe(window);
      installDownloadProbe(window);
      window.__patternDetailExportBlobProbe = window.__patternDetailExportBlobProbe || { count: 0, files: [], downloads: [] };
    });

    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');

    const onboardingTour = page.locator('#onboarding-tour');
    if (await onboardingTour.isVisible()) {
      await page.locator('#onboarding-tour-skip').click();
      await expect(onboardingTour).toBeHidden();
    }
    await expect(page.locator('#onboarding-quickstart')).toBeHidden();
    await expect(onboardingTour).toBeHidden();

    await page.locator('#kid-save-toggle').click();
    const saveModal = page.locator('#pattern-save-modal');
    await expect(saveModal).toHaveClass(/open/);

    await page.locator('#pattern-save-name-input').fill('Detail Export Probe Pattern');
    await page.locator('#pattern-save-description-input').fill('Probe export from detail modal.');
    await page.locator('#pattern-save-confirm-btn').click();
    await expect(saveModal).not.toHaveClass(/open/);

    await page.locator('#discovery-toggle').click();
    const savedCard = page.locator('.discovery-card').filter({ hasText: 'Detail Export Probe Pattern' }).first();
    await expect(savedCard).toBeVisible();
    await savedCard.getByRole('button', { name: /View Pattern/i }).click();

    const detailModal = page.locator('#pattern-detail-modal');
    await expect(detailModal).toHaveClass(/open/);

    const dialogMessages = [];
    page.on('dialog', async (dialog) => {
      if (dialog.type() === 'confirm') {
        await dialog.accept();
        return;
      }
      dialogMessages.push(dialog.type() + ':' + dialog.message());
      await dialog.dismiss();
    });

    await page.locator('#pattern-detail-view-export-btn').click();
    const kidSaveModal = page.locator('#kid-save-modal');
    await expect(kidSaveModal).toHaveClass(/open/);
    await page.locator('#kid-save-image-option').click();
    await expect(kidSaveModal).not.toHaveClass(/open/);

    await expect.poll(() => page.evaluate(() => {
      var probe = window.__patternDetailExportBlobProbe || { count: 0 };
      return Number(probe.count || 0);
    })).toBeGreaterThan(0);

    await expect.poll(() => page.evaluate(() => {
      var probe = window.__patternDetailExportBlobProbe || { files: [] };
      var files = Array.isArray(probe.files) ? probe.files : [];
      if (!files.length) return { size: 0, type: '' };
      return files[files.length - 1];
    })).toMatchObject({ type: 'image/png' });

    await expect.poll(() => page.evaluate(() => {
      var probe = window.__patternDetailExportBlobProbe || { files: [] };
      var files = Array.isArray(probe.files) ? probe.files : [];
      if (!files.length) return 0;
      return Number(files[files.length - 1].size || 0);
    })).toBeGreaterThan(3500);

    await expect.poll(() => page.evaluate(() => {
      var probe = window.__patternDetailExportBlobProbe || { downloads: [] };
      var list = Array.isArray(probe.downloads) ? probe.downloads : [];
      if (!list.length) return '';
      return String(list[list.length - 1] || '').toLowerCase();
    })).toContain('detail_export_probe_pattern');

    expect(dialogMessages).toEqual([]);
  });

  test('pattern detail maker ZIP forces hole numbers, respects border toggle, and includes pattern description in guide', async ({ page }) => {
    await page.addInitScript(() => {
      function installBlobProbe(win) {
        if (!win || !win.URL || win.URL.__stitchlabMakeBlobProbeInstalled) return;
        var originalCreateObjectURL = win.URL.createObjectURL.bind(win.URL);
        win.URL.createObjectURL = function(blob) {
          try {
            if (win.top) {
              win.top.__patternDetailMakeExportProbe = win.top.__patternDetailMakeExportProbe || { count: 0, blobs: [] };
              win.top.__patternDetailMakeExportProbe.count += 1;
              win.top.__patternDetailMakeExportProbe.blobs.push(blob);
            }
          } catch (error) {
            // Ignore cross-context probe failures.
          }
          return originalCreateObjectURL(blob);
        };
        win.URL.__stitchlabMakeBlobProbeInstalled = true;
      }

      installBlobProbe(window);
      window.__patternDetailMakeExportProbe = window.__patternDetailMakeExportProbe || { count: 0, blobs: [] };
    });

    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');

    await page.locator('#gear').click();
    await page.locator('#advanced-border-enabled').uncheck();
    await page.locator('#advanced-hole-numbers').uncheck();
    await expect(page.locator('#advanced-border-enabled')).not.toBeChecked();
    await expect(page.locator('#advanced-hole-numbers')).not.toBeChecked();

    await page.locator('#kid-save-toggle').click();
    const saveModal = page.locator('#pattern-save-modal');
    await expect(saveModal).toHaveClass(/open/);
    await page.locator('#pattern-save-name-input').fill('Detail Make Export Toggle Pattern');
    const savedPatternDescription = 'For make export SVG toggle behavior and description injection.';
    await page.locator('#pattern-save-description-input').fill(savedPatternDescription);
    await page.locator('#pattern-save-confirm-btn').click();
    await expect(saveModal).not.toHaveClass(/open/);

    await page.locator('#discovery-toggle').click();
    const savedCard = page.locator('.discovery-card').filter({ hasText: 'Detail Make Export Toggle Pattern' }).first();
    await expect(savedCard).toBeVisible();
    await savedCard.getByRole('button', { name: /View Pattern/i }).click();

    const detailModal = page.locator('#pattern-detail-modal');
    await expect(detailModal).toHaveClass(/open/);

    page.on('dialog', async (dialog) => {
      if (dialog.type() === 'prompt') {
        await dialog.accept('detail_make_toggle_probe');
        return;
      }
      if (dialog.type() === 'confirm') {
        await dialog.accept();
        return;
      }
      await dialog.dismiss();
    });

    await page.locator('#pattern-detail-view-export-btn').click();
    const kidSaveModal = page.locator('#kid-save-modal');
    await expect(kidSaveModal).toHaveClass(/open/);
    await page.locator('#kid-save-make-option').click();
    await expect(kidSaveModal).not.toHaveClass(/open/);

    await expect.poll(() => page.evaluate(() => {
      var probe = window.__patternDetailMakeExportProbe || { count: 0 };
      return Number(probe.count || 0);
    })).toBeGreaterThan(0);

    const svgProbe = await page.evaluate(async (expectedDescription) => {
      var probe = window.__patternDetailMakeExportProbe || { blobs: [] };
      var blobs = Array.isArray(probe.blobs) ? probe.blobs : [];
      if (!blobs.length) {
        return { ok: false, reason: 'missing-blobs' };
      }

      var zipBlob = null;
      for (var b = blobs.length - 1; b >= 0; b--) {
        var zipCandidate = blobs[b];
        var zipType = String(zipCandidate && zipCandidate.type || '').toLowerCase();
        if (zipType.indexOf('zip') !== -1) {
          zipBlob = zipCandidate;
          break;
        }
      }

      if (!zipBlob) {
        for (var k = blobs.length - 1; k >= 0; k--) {
          var zipBytes = await blobs[k].slice(0, 2).arrayBuffer();
          var zipView = new Uint8Array(zipBytes);
          if (zipView.length >= 2 && zipView[0] === 0x50 && zipView[1] === 0x4b) {
            zipBlob = blobs[k];
            break;
          }
        }
      }

      var svgText = '';
      var guideText = '';

      if (zipBlob && typeof JSZip !== 'undefined') {
        var zip = await JSZip.loadAsync(zipBlob);
        var names = Object.keys(zip.files || {});

        var svgEntryName = '';
        for (var i = 0; i < names.length; i++) {
          if (/\.svg$/i.test(names[i])) {
            svgEntryName = names[i];
            break;
          }
        }
        if (!svgEntryName) {
          return { ok: false, reason: 'missing-svg-entry' };
        }
        svgText = await zip.file(svgEntryName).async('text');

        var guideEntryName = '';
        for (var j = 0; j < names.length; j++) {
          if (/\.txt$/i.test(names[j])) {
            guideEntryName = names[j];
            break;
          }
        }
        if (!guideEntryName) {
          return { ok: false, reason: 'missing-guide-entry' };
        }
        guideText = await zip.file(guideEntryName).async('text');
      } else {
        var svgBlob = null;
        var guideBlob = null;
        for (var n = blobs.length - 1; n >= 0; n--) {
          var candidate = blobs[n];
          var type = String(candidate && candidate.type || '').toLowerCase();
          if (!svgBlob && type.indexOf('image/svg+xml') !== -1) {
            svgBlob = candidate;
          } else if (!guideBlob && type.indexOf('text/plain') !== -1) {
            guideBlob = candidate;
          }
        }
        if (!svgBlob || !guideBlob) {
          return { ok: false, reason: 'missing-fallback-svg-or-guide' };
        }
        svgText = await svgBlob.text();
        guideText = await guideBlob.text();
      }

      return {
        ok: true,
        hasBorderPath: /stroke-miterlimit\s*=\s*"8"/i.test(svgText),
        hasHoleLabels: /<text\b/i.test(svgText),
        hasDescription: guideText.indexOf(expectedDescription) !== -1
      };
    }, savedPatternDescription);

    expect(svgProbe.ok, String(svgProbe.reason || 'unknown')).toBe(true);
    expect(svgProbe.hasBorderPath).toBe(false);
    expect(svgProbe.hasHoleLabels).toBe(true);
    expect(svgProbe.hasDescription).toBe(true);
  });

  test('locked discovery cards keep view action disabled and do not open detail modal', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');

    const onboardingTour = page.locator('#onboarding-tour');
    if (await onboardingTour.isVisible()) {
      await page.locator('#onboarding-tour-skip').click();
      await expect(onboardingTour).toBeHidden();
    }
    await expect(page.locator('#onboarding-quickstart')).toBeHidden();
    await expect(onboardingTour).toBeHidden();

    await page.evaluate(async () => {
      window.discoveredShapeKeys = Object.create(null);
      if (typeof window.initializePatternLibrary === 'function') {
        await window.initializePatternLibrary();
      }
      if (typeof window.renderDiscoveryLibrary === 'function') {
        window.renderDiscoveryLibrary();
      }
    });

    await page.locator('#discovery-toggle').click();
    const lockedCard = page.locator('.discovery-card.is-preview').filter({ hasText: 'Rosette (12-fold)' }).first();
    await expect(lockedCard).toBeVisible();
    const detailModal = page.locator('#pattern-detail-modal');
    const viewButton = lockedCard.getByRole('button', { name: /View Pattern/i });
    await expect(viewButton).toBeDisabled();
    await expect(detailModal).not.toHaveClass(/open/);
  });

  test('core interaction sweep does not raise runtime reference/type errors', async ({ page }) => {
    const pageErrors = [];
    const consoleErrors = [];

    page.on('pageerror', (error) => {
      pageErrors.push(String(error && error.message ? error.message : error));
    });

    page.on('console', (msg) => {
      if (msg.type() !== 'error') return;
      const text = String(msg.text() || '');
      if (/(ReferenceError|TypeError|SyntaxError|is not defined|Cannot read properties)/i.test(text)) {
        consoleErrors.push(text);
      }
    });

    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');

    const onboardingTour = page.locator('#onboarding-tour');
    if (await onboardingTour.isVisible()) {
      await page.locator('#onboarding-tour-skip').click();
      await expect(onboardingTour).toBeHidden();
    }
    await expect(page.locator('#onboarding-quickstart')).toBeHidden();
    await expect(onboardingTour).toBeHidden();

    await page.locator('.shape-btn[data-shape="square"]').click();
    await page.locator('#gear').click();
    await page.selectOption('#jump-mode-0', 'sequence');
    await page.locator('#jump-sequence-0').fill('2,3,5,8');

    await page.evaluate(() => window.setCurrentExperience('triangula'));
    await page.evaluate(() => window.setCurrentExperience('squarus'));
    await page.evaluate(() => window.setCurrentExperience('mashrabiya'));
    await page.evaluate(() => window.setCurrentExperience('stitching'));

    await page.locator('#experience-info-toggle').click();
    await page.locator('#experience-acknowledgments-toggle').click();
    await expect(page.locator('#acknowledgments-modal')).toHaveClass(/open/);
    const onboardingTourBeforeAckClose = page.locator('#onboarding-tour');
    if (await onboardingTourBeforeAckClose.isVisible()) {
      await page.locator('#onboarding-tour-skip').click();
      await expect(onboardingTourBeforeAckClose).toBeHidden();
    }
    await page.locator('#acknowledgments-close-btn').click();

    await page.waitForTimeout(150);

    expect(pageErrors, 'Unexpected page errors during core interaction sweep').toEqual([]);
    expect(consoleErrors, 'Unexpected console runtime errors during core interaction sweep').toEqual([]);
  });

  test('acknowledgments viewer autoplay lifecycle resets cleanly across reopen', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html');
    await expect(page.locator('#onboarding-quickstart')).toBeHidden();
    await expect(page.locator('#onboarding-tour')).toBeHidden();

    await page.locator('#experience-info-toggle').click();
    await page.locator('#experience-acknowledgments-toggle').click();
    const modal = page.locator('#acknowledgments-modal');
    await expect(modal).toHaveClass(/open/);
    await expect(page.locator('#acknowledgments-progress')).toContainText('1 /');

    const autoplayBtn = page.locator('#acknowledgments-autoplay-btn');
    await expect(autoplayBtn).toContainText('Pause');
    await autoplayBtn.click();
    await expect(autoplayBtn).toContainText('Auto play');

    await page.locator('#acknowledgments-next-btn').click();
    await expect(page.locator('#acknowledgments-progress')).toContainText('2 /');

    await page.locator('#acknowledgments-close-btn').click();
    await expect(modal).not.toHaveClass(/open/);

    const closeProbe = await page.evaluate(() => {
      return {
        autoPlay: !!(window.acknowledgmentsViewerState && window.acknowledgmentsViewerState.autoPlay),
        timerCleared: !!(window.acknowledgmentsViewerState && window.acknowledgmentsViewerState.timerId == null)
      };
    });
    expect(closeProbe.autoPlay).toBe(false);
    expect(closeProbe.timerCleared).toBe(true);

    await page.locator('#experience-info-toggle').click();
    await page.locator('#experience-acknowledgments-toggle').click();
    await expect(modal).toHaveClass(/open/);
    await expect(page.locator('#acknowledgments-progress')).toContainText('1 /');
    await expect(page.locator('#acknowledgments-autoplay-btn')).toContainText('Pause');
  });

  test('triangula URL state roundtrip persists key controls on reload', async ({ page }) => {
    await page.goto('/stitchlab.html?version=2&experience=triangula');

    await page.selectOption('#triangula-construction-mode', 'cut');
    await page.evaluate(() => {
      var slider = document.getElementById('triangula-start-count');
      if (!slider) return;
      slider.value = '2';
      var inputEvt = document.createEvent('Event');
      inputEvt.initEvent('input', true, true);
      slider.dispatchEvent(inputEvt);
      var changeEvt = document.createEvent('Event');
      changeEvt.initEvent('change', true, true);
      slider.dispatchEvent(changeEvt);
    });

    await expect.poll(() => new URL(page.url()).searchParams.get('experience')).toBe('triangula');
    await expect.poll(() => new URL(page.url()).searchParams.get('triangulaConstructionMode')).toBe('cut');
    await expect.poll(() => new URL(page.url()).searchParams.get('triangulaStartCount')).toBe('9');

    await page.reload();

    await expect(page.locator('#triangula-construction-mode')).toHaveValue('cut');
    await expect(page.locator('#triangula-start-count')).toHaveValue('2');
  });

  test('squarus URL state roundtrip persists key controls on reload', async ({ page }) => {
    await page.goto('/stitchlab.html?version=2&experience=squarus');

    await page.selectOption('#squarus-order-inline', '5');
    await page.selectOption('#squarus-layout-inline', 'force-directed');

    await expect.poll(() => new URL(page.url()).searchParams.get('experience')).toBe('squarus');
    await expect.poll(() => new URL(page.url()).searchParams.get('squarusOrder')).toBe('5');
    await expect.poll(() => new URL(page.url()).searchParams.get('squarusLayout')).toBe('force-directed');

    await page.reload();

    await expect(page.locator('#squarus-order-inline')).toHaveValue('5');
    await expect(page.locator('#squarus-layout-inline')).toHaveValue('force-directed');
  });

  test('mashrabiya URL state roundtrip persists key controls on reload', async ({ page }) => {
    await suppressStartupOnboarding(page);
    await page.goto('/stitchlab.html?version=2&experience=stitching');
    await unlockMashrabiyaExperienceForTest(page, 12);
    await page.evaluate(() => {
      if (typeof window.scheduleUrlStateSync === 'function') {
        window.scheduleUrlStateSync(true);
      }
    });

    await page.selectOption('#mashrabiya-fold', '8');
    await page.locator('#mashrabiya-keep-construction-lines').check();

    await expect.poll(() => new URL(page.url()).searchParams.get('experience')).toBe('mashrabiya');
    await expect.poll(() => new URL(page.url()).searchParams.get('mashrabiyaFold')).toBe('8');
    await expect.poll(() => new URL(page.url()).searchParams.get('mashrabiyaKeepConstructionLines')).toBe('1');

    await page.reload();

    await expect(page.locator('#mashrabiya-fold')).toHaveValue('8');
    await expect(page.locator('#mashrabiya-keep-construction-lines')).toBeChecked();
  });

  test('export fallback path works when JSZip is unavailable', async ({ page }) => {
    await page.goto('/stitchlab.html');

    await page.evaluate(() => {
      window.__exportFallbackProbe = { svg: 0, guide: 0, preview: 0 };
      window.__savedJSZip = window.JSZip;
      window.JSZip = undefined;

      window.downloadCurrentDesignSvg = function() {
        window.__exportFallbackProbe.svg += 1;
      };
      window.downloadStitchingGuide = function() {
        window.__exportFallbackProbe.guide += 1;
      };
      window.downloadPreviewImage = function() {
        window.__exportFallbackProbe.preview += 1;
      };
    });

    await page.locator('#gear').click();
    await page.locator('#advanced-export-svg').click();
    const exportModal = page.locator('#export-options-modal');
    await expect(exportModal).toHaveClass(/open/);

    await page.locator('#export-confirm-btn').click();
    await expect(exportModal).not.toHaveClass(/open/);

    const probe = await page.evaluate(() => {
      var payload = window.__exportFallbackProbe || { svg: 0, guide: 0, preview: 0 };
      if (window.__savedJSZip !== undefined) {
        window.JSZip = window.__savedJSZip;
      }
      return payload;
    });

    expect(probe.svg).toBeGreaterThanOrEqual(1);
  });

  test('squarus seeded piece sequencing is deterministic for fixed seed', async ({ page }) => {
    await page.goto('/stitchlab.html?version=2&experience=squarus');

    const deterministicProbe = await page.evaluate(() => {
      function signatures(order, seed) {
        return (window.getSquarusSequencedPieces(order, seed) || []).map(function(piece) {
          return piece && piece.signature ? piece.signature : '';
        }).join('|');
      }

      var a = signatures(5, 17);
      var b = signatures(5, 17);
      var c = signatures(5, 18);
      return {
        sameSeedStable: a === b,
        differentSeedChangesOrder: a !== c,
        sampleLength: a ? a.split('|').length : 0
      };
    });

    expect(deterministicProbe.sameSeedStable).toBe(true);
    expect(deterministicProbe.differentSeedChangesOrder).toBe(true);
    expect(deterministicProbe.sampleLength).toBeGreaterThan(1);
  });

  test('runtime load-order contract exposes required global functions', async ({ page }) => {
    await page.goto('/stitchlab.html');

    const contract = await page.evaluate(() => {
      var required = {
        setCurrentExperience: typeof window.setCurrentExperience === 'function',
        applyStateFromCurrentUrl: typeof window.applyStateFromCurrentUrl === 'function',
        redrawForPathChange: typeof window.redrawForPathChange === 'function',
        animateTriangula: typeof window.animateTriangula === 'function',
        getSquarusPolyominoes: typeof window.getSquarusPolyominoes === 'function',
        buildMashrabiyaRosetteGeometry: typeof window.buildMashrabiyaRosetteGeometry === 'function',
        openExportOptionsModal: typeof window.openExportOptionsModal === 'function',
        openAcknowledgmentsViewer: typeof window.openAcknowledgmentsViewer === 'function',
        attachExperienceInfoAcknowledgmentsBridge: typeof window.attachExperienceInfoAcknowledgmentsBridge === 'function'
      };

      var missing = Object.keys(required).filter(function(key) {
        return !required[key];
      });

      return { required, missing };
    });

    expect(contract.missing).toEqual([]);
  });

  test('about narration uses paragraph text and excludes figure captions', async ({ page }) => {
    await page.goto('/stitchlab.html');

    await page.locator('#experience-info-toggle').click();
    await expect(page.locator('#experience-info-html')).toBeVisible();
    await expect.poll(() => {
      return page.evaluate(() => {
        var frame = document.getElementById('experience-info-html');
        if (!frame) return false;
        try {
          var doc = frame.contentDocument || (frame.contentWindow && frame.contentWindow.document);
          return !!(doc && doc.querySelector('p'));
        } catch (error) {
          return false;
        }
      });
    }).toBe(true);

    const narrationProbe = await page.evaluate(async () => {
      const text = await window.getExperienceNarrationScript('stitching');
      const normalized = String(text || '');
      return {
        hasNarration: normalized.length > 0,
        includesParagraphText: normalized.indexOf('Curve stitching is a special mathematical art') >= 0,
        includesFigureCaptionText: normalized.indexOf('Cardioid Stitching from the Seattle Universal Math Museum (SUMM) - full view.') >= 0
      };
    });

    expect(narrationProbe.hasNarration).toBe(true);
    expect(narrationProbe.includesParagraphText).toBe(true);
    expect(narrationProbe.includesFigureCaptionText).toBe(false);
  });

  test('about narration resolves from file even when about panel was never opened', async ({ page }) => {
    await page.goto('/stitchlab.html');

    const narrationProbe = await page.evaluate(async () => {
      try {
        const text = await window.getExperienceNarrationScript('stitching');
        const normalized = String(text || '');
        return {
          success: normalized.length > 0,
          includesParagraphText: normalized.indexOf('Curve stitching is a special mathematical art') >= 0,
          includesFigureCaptionText: normalized.indexOf('Cardioid Stitching from the Seattle Universal Math Museum (SUMM) - full view.') >= 0,
          error: ''
        };
      } catch (error) {
        return {
          success: false,
          includesParagraphText: false,
          includesFigureCaptionText: false,
          error: String((error && error.message) || error || 'unknown')
        };
      }
    });

    expect(narrationProbe.success, narrationProbe.error || 'Expected narration extraction to succeed').toBe(true);
    expect(narrationProbe.includesParagraphText).toBe(true);
    expect(narrationProbe.includesFigureCaptionText).toBe(false);
  });

  test('about narration text hashes resolve to prebuilt manifest clips', async ({ page }) => {
    await page.goto('/stitchlab.html');

    const probe = await page.evaluate(async () => {
      function normalize(value) {
        return String(value || '').replace(/\s+/g, ' ').trim();
      }

      async function sha256Hex(value) {
        const encoded = new TextEncoder().encode(value);
        const digest = await crypto.subtle.digest('SHA-256', encoded);
        return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
      }

      const manifestResponse = await fetch('/assets/audio/narration/manifest.json', { cache: 'no-store' });
      if (!manifestResponse.ok) {
        return { ok: false, error: 'manifest-load-failed:' + manifestResponse.status };
      }
      const manifest = await manifestResponse.json();
      const clipHashes = new Set((manifest.clips || []).map((clip) => String((clip && clip.textHash) || '').trim().toLowerCase()).filter(Boolean));

      const experienceIds = Object.keys(window.EXPERIENCE_LIBRARY || {});
      const results = [];
      for (const experienceId of experienceIds) {
        const exp = window.EXPERIENCE_LIBRARY[experienceId] || {};
        if (!exp.aboutHtmlPath) continue;

        let script = '';
        let error = '';
        try {
          script = await window.getExperienceNarrationScript(experienceId);
        } catch (err) {
          error = String((err && err.message) || err || 'unknown');
        }

        const normalized = normalize(script);
        const hash = normalized ? await sha256Hex(normalized) : '';
        results.push({
          experienceId,
          aboutPath: String(exp.aboutHtmlPath || ''),
          error,
          charCount: normalized.length,
          hash,
          hasManifestHash: !!hash && clipHashes.has(hash)
        });
      }

      return {
        ok: true,
        results,
        missing: results.filter((entry) => !entry.error && entry.hash && !entry.hasManifestHash),
        failures: results.filter((entry) => !!entry.error || !entry.hash)
      };
    });

    expect(probe.ok, probe.error || 'Expected manifest + narration hash probe to complete').toBe(true);
    expect(probe.failures, 'About narration extraction failures').toEqual([]);
    expect(probe.missing, 'About narration hashes missing from manifest').toEqual([]);
  });

  test('about narration hash remains manifest-aligned after about iframe cache priming', async ({ page }) => {
    await page.goto('/stitchlab.html?experience=stitching');

    await page.locator('#experience-info-toggle').click();
    await expect(page.locator('#experience-info-html')).toBeVisible();
    await expect.poll(() => {
      return page.evaluate(() => {
        const frame = document.getElementById('experience-info-html');
        if (!frame) return false;
        try {
          const doc = frame.contentDocument || (frame.contentWindow && frame.contentWindow.document);
          return !!(doc && doc.querySelector('p'));
        } catch (_error) {
          return false;
        }
      });
    }).toBe(true);

    const probe = await page.evaluate(async () => {
      function normalize(value) {
        return String(value || '').replace(/\s+/g, ' ').trim();
      }
      async function sha256Hex(value) {
        const encoded = new TextEncoder().encode(value);
        const digest = await crypto.subtle.digest('SHA-256', encoded);
        return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
      }

      const manifestResponse = await fetch('/assets/audio/narration/manifest.json', { cache: 'no-store' });
      if (!manifestResponse.ok) {
        return { ok: false, error: 'manifest-load-failed:' + manifestResponse.status };
      }
      const manifest = await manifestResponse.json();
      const entry = (manifest.clips || []).find((clip) => String((clip && clip.source) || '') === 'docs/about/stitching.html');
      if (!entry) {
        return { ok: false, error: 'missing-stitching-about-entry' };
      }

      const script = await window.getExperienceNarrationScript('stitching');
      const normalized = normalize(script);
      const hash = normalized ? await sha256Hex(normalized) : '';
      return {
        ok: true,
        runtimeHash: hash,
        manifestHash: String(entry.textHash || '').toLowerCase(),
        runtimeLength: normalized.length,
        manifestLength: Number(entry.charCount || 0)
      };
    });

    expect(probe.ok, probe.error || 'Expected hash probe to complete').toBe(true);
    expect(probe.runtimeHash).toBe(probe.manifestHash);
    expect(probe.runtimeLength).toBe(probe.manifestLength);
  });

  test('about and onboarding Hear this buttons include speaker icon', async ({ page }) => {
    await page.goto('/stitchlab.html');

    await expect(page.locator('#experience-narrate-toggle')).toHaveText(/🔊\s*Hear this/);
    await expect(page.locator('#onboarding-tour-hear')).toHaveText(/🔊\s*Hear this/);

    await page.evaluate(() => {
      var btn = document.getElementById('onboarding-help');
      if (btn) btn.click();
    });

    const iconProbe = await page.evaluate(() => {
      const ids = [
        'experience-narrate-toggle',
        'onboarding-tour-hear',
        'onboarding-hint-shape-hear',
        'onboarding-hint-holes-hear',
        'onboarding-hint-play-hear'
      ];
      return ids.map((id) => {
        const el = document.getElementById(id);
        const text = el ? String(el.textContent || '').trim() : '';
        return {
          id,
          present: !!el,
          text,
          hasSpeakerIcon: text.indexOf('🔊') === 0 && /Hear this$/i.test(text)
        };
      });
    });

    for (const entry of iconProbe) {
      if (!entry.present) continue;
      expect(entry.hasSpeakerIcon, `Expected speaker icon hear label for ${entry.id}, got "${entry.text}"`).toBe(true);
    }
  });
});
