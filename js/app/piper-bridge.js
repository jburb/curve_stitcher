function resolveBridgeScriptUrl() {
  if (document.currentScript && document.currentScript.src) {
    return document.currentScript.src;
  }

  var scripts = document.getElementsByTagName('script');
  for (var i = scripts.length - 1; i >= 0; i--) {
    var src = scripts[i] && scripts[i].src;
    if (src && src.indexOf('/js/app/piper-bridge.js') !== -1) {
      return src;
    }
  }

  return new URL('js/app/piper-bridge.js', window.location.href).toString();
}

const APP_BASE_URL = new URL('../../', resolveBridgeScriptUrl());

function resolveAssetUrl(relativePath) {
  return new URL(relativePath, APP_BASE_URL).toString();
}

const MANIFEST_URL = resolveAssetUrl('assets/audio/narration/manifest.json');

let manifestPromise = null;
let manifestCache = null;
let activeAudio = null;
let playbackRequestId = 0;
let lastBridgeError = null;
const preparedClipUrlByHash = Object.create(null);
const hashByText = Object.create(null);

function shouldUseRuntimeBlobAudioFallback() {
  try {
    if (window.platformServices && typeof window.platformServices.getRuntimeInfo === 'function') {
      var runtimeInfo = window.platformServices.getRuntimeInfo();
      return !!(runtimeInfo && runtimeInfo.isTauri);
    }
  } catch (_error) {
    // Fall through to protocol/global checks.
  }

  try {
    if (window.__TAURI__ || window.__TAURI_INTERNALS__) return true;
    return String(window.location && window.location.protocol || '').toLowerCase() === 'tauri:';
  } catch (_error) {
    return false;
  }
}

function isNarrationDebugEnabled() {
  try {
    var query = String(window.location && window.location.search ? window.location.search : '');
    if (/(\?|&)debugNarration=1(&|$)/.test(query)) return true;
  } catch (_error) {
    // ignore
  }
  try {
    return String(window.localStorage && window.localStorage.getItem('stitchlabNarrationDebug') || '') === '1';
  } catch (_error) {
    return false;
  }
}

function bridgeDebugLog(level, message, details) {
  if (!isNarrationDebugEnabled() || !window.console) return;
  var fn = console[level] || console.log;
  if (typeof details === 'undefined') {
    fn.call(console, '[NarrationBridge] ' + message);
  } else {
    fn.call(console, '[NarrationBridge] ' + message, details);
  }
}

function normalizeText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function cleanupActiveAudio() {
  if (!activeAudio) return;
  activeAudio.onended = null;
  activeAudio.onerror = null;
  activeAudio.pause();
  activeAudio.src = '';
  activeAudio = null;
}

function normalizeManifest(rawManifest) {
  var manifest = {
    byHash: Object.create(null),
    byId: Object.create(null),
    clipCount: 0,
  };

  var clips = rawManifest && Array.isArray(rawManifest.clips) ? rawManifest.clips : [];
  for (var i = 0; i < clips.length; i++) {
    var clip = clips[i] || {};
    var textHash = String(clip.textHash || '').trim().toLowerCase();
    var filePath = String(clip.file || '').trim();
    if (!textHash || !filePath) continue;

    var normalized = {
      id: clip.id ? String(clip.id) : '',
      textHash: textHash,
      file: filePath,
      url: new URL(filePath, MANIFEST_URL).toString(),
    };

    manifest.byHash[textHash] = normalized;
    if (normalized.id) {
      manifest.byId[normalized.id] = normalized;
    }
  }

  manifest.clipCount = Object.keys(manifest.byHash).length;
  return manifest;
}

async function loadManifest() {
  if (manifestCache) return manifestCache;
  if (!manifestPromise) {
    manifestPromise = fetch(MANIFEST_URL, { cache: 'no-store' })
      .then(function(response) {
        if (!response.ok) {
          throw new Error('Narration manifest missing at ' + MANIFEST_URL);
        }
        return response.json();
      })
      .then(function(rawManifest) {
        manifestCache = normalizeManifest(rawManifest);
        return manifestCache;
      })
      .catch(function(error) {
        lastBridgeError = error;
        throw error;
      });
  }
  return manifestPromise;
}

function fallbackHash(text) {
  var hash = 2166136261;
  for (var i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
  }
  return ('00000000' + (hash >>> 0).toString(16)).slice(-8);
}

function sha256HexFallback(message) {
  function rightRotate(value, amount) {
    return (value >>> amount) | (value << (32 - amount));
  }

  var mathPow = Math.pow;
  var maxWord = mathPow(2, 32);
  var lengthProperty = 'length';
  var i;
  var j;
  var result = '';

  var words = [];
  var messageBitLength = message[lengthProperty] * 8;

  var hashSeed = sha256HexFallback.h = sha256HexFallback.h || [];
  var k = sha256HexFallback.k = sha256HexFallback.k || [];
  var primeCounter = k[lengthProperty];

  if (!primeCounter) {
    var isComposite = {};
    for (var candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (i = 0; i < 313; i += candidate) {
          isComposite[i] = candidate;
        }
        hashSeed[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
        primeCounter++;
      }
    }
  }
  var hash = hashSeed.slice(0);

  message += '\x80';
  while (message[lengthProperty] % 64 - 56) {
    message += '\x00';
  }

  for (i = 0; i < message[lengthProperty]; i++) {
    j = message.charCodeAt(i);
    if (j >> 8) return fallbackHash(message);
    words[i >> 2] |= j << ((3 - i) % 4) * 8;
  }
  words[words[lengthProperty]] = ((messageBitLength / maxWord) | 0);
  words[words[lengthProperty]] = (messageBitLength);

  for (j = 0; j < words[lengthProperty];) {
    var w = words.slice(j, j += 16);
    var oldHash = hash.slice(0);

    for (i = 0; i < 64; i++) {
      var i2 = i + j;
      var w15 = w[i - 15];
      var w2 = w[i - 2];

      var a = hash[0];
      var e = hash[4];
      var temp1 = hash[7]
        + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25))
        + ((e & hash[5]) ^ ((~e) & hash[6]))
        + k[i]
        + (w[i] = (i < 16) ? w[i] : (
          w[i - 16]
            + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3))
            + w[i - 7]
            + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))
        ) | 0);
      var temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22))
        + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

      hash = [(temp1 + temp2) | 0].concat(hash);
      hash[4] = (hash[4] + temp1) | 0;
      hash.pop();
    }

    for (i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  for (i = 0; i < 8; i++) {
    for (j = 3; j + 1; j--) {
      var b = (hash[i] >> (j * 8)) & 255;
      result += ((b < 16) ? 0 : '') + b.toString(16);
    }
  }
  return result;
}

async function hashText(text) {
  var normalized = normalizeText(text);
  if (!normalized) return '';
  if (hashByText[normalized]) return hashByText[normalized];

  var hashValue = '';
  if (window.crypto && window.crypto.subtle && typeof TextEncoder !== 'undefined') {
    try {
      var encoded = new TextEncoder().encode(normalized);
      var digest = await window.crypto.subtle.digest('SHA-256', encoded);
      var bytes = new Uint8Array(digest);
      var hex = '';
      for (var i = 0; i < bytes.length; i++) {
        hex += bytes[i].toString(16).padStart(2, '0');
      }
      hashValue = hex;
    } catch (_error) {
      hashValue = sha256HexFallback(normalized);
    }
  } else {
    hashValue = sha256HexFallback(normalized);
  }

  hashByText[normalized] = hashValue;
  return hashValue;
}

function inferNarrationAudioMimeType(pathValue) {
  var lowered = String(pathValue || '').toLowerCase();
  if (lowered.endsWith('.wav')) return 'audio/wav';
  if (lowered.endsWith('.mp3')) return 'audio/mpeg';
  if (lowered.endsWith('.ogg')) return 'audio/ogg';
  return '';
}

async function resolveClipEntry(payload) {
  var manifest = await loadManifest();
  var clipId = payload && payload.clipId ? String(payload.clipId).trim() : '';
  if (clipId && manifest.byId[clipId]) {
    bridgeDebugLog('log', 'Clip resolved by clipId.', { clipId: clipId });
    return manifest.byId[clipId];
  }

  var text = normalizeText(payload && payload.text ? payload.text : '');
  if (!text) return null;

  var textHash = await hashText(text);
  if (!textHash) return null;
  var clip = manifest.byHash[textHash] || null;
  bridgeDebugLog(clip ? 'log' : 'warn', clip ? 'Clip resolved by text hash.' : 'No clip found for text hash.', {
    textLength: text.length,
    textHash: textHash,
    preview: text.slice(0, 160),
    clipFound: !!clip,
    clipFile: clip ? clip.file : ''
  });
  return clip;
}

function cachePreparedClipUrl(textHash, objectUrl) {
  var key = String(textHash || '').trim().toLowerCase();
  if (!key || !objectUrl) return;

  var previous = preparedClipUrlByHash[key];
  if (previous && previous !== objectUrl) {
    try {
      URL.revokeObjectURL(previous);
    } catch (_error) {
      // Ignore object URL cleanup failures.
    }
  }
  preparedClipUrlByHash[key] = objectUrl;
}

async function prepareClipObjectUrlFromClip(clip) {
  if (!clip || !clip.textHash) return '';
  var existing = preparedClipUrlByHash[clip.textHash];
  if (existing) return existing;

  var response = await fetch(clip.url, { cache: 'force-cache' });
  if (!response.ok) {
    throw new Error('Narration audio clip missing at ' + clip.url);
  }
  var buffer = await response.arrayBuffer();
  var responseType = String(response.headers.get('content-type') || '').toLowerCase();
  var inferredMimeType = inferNarrationAudioMimeType(clip.file || clip.url);
  var blobType = inferredMimeType || responseType || '';
  if (blobType.indexOf('audio/') !== 0) {
    blobType = inferredMimeType || 'application/octet-stream';
  }
  var blob = new Blob([buffer], { type: blobType });
  var objectUrl = URL.createObjectURL(blob);
  cachePreparedClipUrl(clip.textHash, objectUrl);
  return objectUrl;
}

async function prepare(payload) {
  try {
    var clip = await resolveClipEntry(payload || {});
    if (!clip) {
      return false;
    }

    if (preparedClipUrlByHash[clip.textHash]) {
      return true;
    }

    await prepareClipObjectUrlFromClip(clip);
    return true;
  } catch (_error) {
    return false;
  }
}

async function prewarm() {
  try {
    await loadManifest();
    return true;
  } catch (_error) {
    return false;
  }
}

async function speak(payload) {
  var text = normalizeText(payload && payload.text ? payload.text : '');
  if (!text) {
    if (payload && typeof payload.onEnd === 'function') {
      payload.onEnd();
    }
    return;
  }

  var localRequestId = ++playbackRequestId;
  cleanupActiveAudio();
  bridgeDebugLog('log', 'Bridge speak request started.', {
    requestId: localRequestId,
    textLength: text.length,
    preview: text.slice(0, 120)
  });

  try {
    var clip = await resolveClipEntry(payload || {});
    if (!clip) {
      throw new Error('No prebuilt narration clip found for text.');
    }

    if (shouldUseRuntimeBlobAudioFallback() && !preparedClipUrlByHash[clip.textHash]) {
      try {
        await prepareClipObjectUrlFromClip(clip);
      } catch (_prepareError) {
        // Continue with direct URL fallback when blob preparation fails.
      }
    }

    var clipSource = preparedClipUrlByHash[clip.textHash] || clip.url;
    var audio = new Audio();
    activeAudio = audio;
    var retriedWithPreparedBlob = false;

    await new Promise(function(resolve, reject) {
      audio.onended = function() {
        if (localRequestId !== playbackRequestId) {
          cleanupActiveAudio();
          resolve();
          return;
        }
        cleanupActiveAudio();
        if (payload && typeof payload.onEnd === 'function') {
          payload.onEnd();
        }
        resolve();
      };

      audio.onerror = function() {
        var error = new Error('Prebuilt narration audio playback failed.');
        bridgeDebugLog('warn', 'Audio element error during narration playback.', {
          requestId: localRequestId,
          clipUrl: clipSource
        });
        if (localRequestId === playbackRequestId && payload && typeof payload.onError === 'function') {
          payload.onError(error);
        }
        cleanupActiveAudio();
        reject(error);
      };

      audio.src = clipSource;
      audio.play().catch(function(error) {
        if (!retriedWithPreparedBlob && shouldUseRuntimeBlobAudioFallback()) {
          retriedWithPreparedBlob = true;
          prepareClipObjectUrlFromClip(clip).then(function(blobUrl) {
            if (!blobUrl) throw error;
            if (localRequestId !== playbackRequestId) return;
            audio.src = blobUrl;
            return audio.play();
          }).then(function() {
            return;
          }).catch(function(retryError) {
            bridgeDebugLog('warn', 'Audio play() retry rejected.', {
              requestId: localRequestId,
              clipUrl: clipSource,
              error: String((retryError && retryError.message) || retryError || 'unknown error')
            });
            if (localRequestId === playbackRequestId && payload && typeof payload.onError === 'function') {
              payload.onError(retryError);
            }
            cleanupActiveAudio();
            reject(retryError);
          });
          return;
        }
        bridgeDebugLog('warn', 'Audio play() rejected.', {
          requestId: localRequestId,
          clipUrl: clipSource,
          error: String((error && error.message) || error || 'unknown error')
        });
        if (localRequestId === playbackRequestId && payload && typeof payload.onError === 'function') {
          payload.onError(error);
        }
        cleanupActiveAudio();
        reject(error);
      });
    });

    lastBridgeError = null;
    bridgeDebugLog('log', 'Bridge speak request completed.', { requestId: localRequestId });
  } catch (error) {
    lastBridgeError = error;
    bridgeDebugLog('warn', 'Bridge speak request failed.', {
      requestId: localRequestId,
      error: String((error && error.message) || error || 'unknown error')
    });
    if (localRequestId === playbackRequestId && payload && typeof payload.onError === 'function') {
      payload.onError(error);
    }
    throw error;
  }
}

function cancel() {
  playbackRequestId += 1;
  cleanupActiveAudio();
}

window.stitchlabPiperTts = {
  speak,
  cancel,
  prewarm,
  prepare,
  getStatus() {
    return {
      bridgeScriptUrl: resolveBridgeScriptUrl(),
      manifestUrl: MANIFEST_URL,
      manifestLoaded: !!manifestCache,
      clipCount: manifestCache ? manifestCache.clipCount : 0,
      preparedClipCount: Object.keys(preparedClipUrlByHash).length,
      lastError: lastBridgeError ? String(lastBridgeError && lastBridgeError.message ? lastBridgeError.message : lastBridgeError) : '',
      engine: 'prebuilt-audio',
    };
  },
};