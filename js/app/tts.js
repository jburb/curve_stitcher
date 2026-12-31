(function(global) {
  var PREFERRED_PIPER_VOICE_ID = 'hfc_female [medium]';
  var PREFERRED_PIPER_VOICE_ALIASES = [
    'hfc_female [medium]',
    'hfc_femail [medium]',
    'hfc_female medium',
    'hfc_femail medium',
  ];

  var activeRequest = null;
  var requestCounter = 0;

  function isNarrationDebugEnabled() {
    try {
      var query = String(global.location && global.location.search ? global.location.search : '');
      if (/(\?|&)debugNarration=1(&|$)/.test(query)) return true;
    } catch (_error) {
      // ignore
    }
    try {
      return String(global.localStorage && global.localStorage.getItem('stitchlabNarrationDebug') || '') === '1';
    } catch (_error) {
      return false;
    }
  }

  function ttsDebugLog(level, message, details) {
    if (!isNarrationDebugEnabled() || !global.console) return;
    var fn = global.console[level] || global.console.log;
    if (typeof details === 'undefined') {
      fn.call(global.console, '[NarrationTts] ' + message);
    } else {
      fn.call(global.console, '[NarrationTts] ' + message, details);
    }
  }

  function normalizeVoiceKey(value) {
    return String(value || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function isTauriRuntime() {
    try {
      if (global.platformServices && typeof global.platformServices.getRuntimeInfo === 'function') {
        var runtimeInfo = global.platformServices.getRuntimeInfo();
        return !!(runtimeInfo && runtimeInfo.isTauri);
      }
    } catch (_error) {
      // Fall through to protocol/global checks.
    }

    try {
      if (global.__TAURI__ || global.__TAURI_INTERNALS__) return true;
      return String(global.location && global.location.protocol || '').toLowerCase() === 'tauri:';
    } catch (_error) {
      return false;
    }
  }

  function getNarrationBridge() {
    var prefersSpeechForTauri = isTauriRuntime() && hasWebSpeechSupport();
    if (prefersSpeechForTauri) {
      return null;
    }
    if (global.stitchlabPiperTts && typeof global.stitchlabPiperTts.speak === 'function') {
      return global.stitchlabPiperTts;
    }
    if (global.PiperTTS && typeof global.PiperTTS.speak === 'function') {
      return global.PiperTTS;
    }
    if (global.piperTts && typeof global.piperTts.speak === 'function') {
      return global.piperTts;
    }
    return null;
  }

  function hasWebSpeechSupport() {
    return !!(global.speechSynthesis && global.SpeechSynthesisUtterance);
  }

  function findPreferredSpeechSynthesisVoice() {
    if (!hasWebSpeechSupport() || typeof global.speechSynthesis.getVoices !== 'function') {
      return null;
    }
    var voices = global.speechSynthesis.getVoices() || [];
    if (!voices.length) return null;

    var normalizedAliasMap = PREFERRED_PIPER_VOICE_ALIASES.map(normalizeVoiceKey);
    for (var i = 0; i < voices.length; i++) {
      var voice = voices[i];
      var normalizedName = normalizeVoiceKey(voice && voice.name);
      for (var j = 0; j < normalizedAliasMap.length; j++) {
        if (normalizedName.indexOf(normalizedAliasMap[j]) !== -1) {
          return voice;
        }
      }
    }

    return null;
  }

  function clearActiveRequestIfMatches(id) {
    if (activeRequest && activeRequest.id === id) {
      activeRequest = null;
    }
  }

  function cancelSpeechSynthesis() {
    if (hasWebSpeechSupport()) {
      global.speechSynthesis.cancel();
    }
  }

  function cancel() {
    var request = activeRequest;
    activeRequest = null;
    if (!request) {
      cancelSpeechSynthesis();
      return;
    }

    if (request.engine === 'prebuiltAudio') {
      if (request.bridge && typeof request.bridge.cancel === 'function') {
        try {
          request.bridge.cancel();
        } catch (_error) {
          // Ignore bridge cancellation errors.
        }
      }
      return;
    }

    cancelSpeechSynthesis();
  }

  function supportsNarration() {
    return !!getNarrationBridge() || hasWebSpeechSupport();
  }

  function prewarm() {
    var bridge = getNarrationBridge();
    if (bridge && typeof bridge.prewarm === 'function') {
      try {
        var maybePromise = bridge.prewarm({ voiceId: PREFERRED_PIPER_VOICE_ID });
        if (maybePromise && typeof maybePromise.then === 'function') {
          maybePromise.catch(function() {});
        }
        return true;
      } catch (_error) {
        return false;
      }
    }

    if (!hasWebSpeechSupport()) return false;
    try {
      var synth = global.speechSynthesis;
      var prewarmUtterance = new global.SpeechSynthesisUtterance('');
      prewarmUtterance.volume = 0;
      prewarmUtterance.rate = 1;
      prewarmUtterance.pitch = 1;
      synth.cancel();
      synth.speak(prewarmUtterance);
      return true;
    } catch (_error) {
      return false;
    }
  }

  function prepare(options) {
    options = options || {};
    var bridge = getNarrationBridge();
    if (bridge && typeof bridge.prepare === 'function') {
      try {
        return Promise.resolve(bridge.prepare({
          text: options.text,
          voiceId: options.voiceId || PREFERRED_PIPER_VOICE_ID,
        })).catch(function() {
          return false;
        });
      } catch (_error) {
        return Promise.resolve(false);
      }
    }

    return Promise.resolve(prewarm());
  }

  function speakWithNarrationBridge(text, options, requestId, bridge, onBridgeFailure) {
    var failureHandled = false;

    function handleBridgeFailure(error) {
      if (failureHandled) return;
      failureHandled = true;
      if (!activeRequest || activeRequest.id !== requestId) return;

      var bridgeStatus = null;
      try {
        bridgeStatus = bridge && typeof bridge.getStatus === 'function' ? bridge.getStatus() : null;
      } catch (_statusError) {
        bridgeStatus = null;
      }
      ttsDebugLog('warn', 'Bridge narration failed; considering fallback.', {
        requestId: requestId,
        error: String((error && error.message) || error || 'unknown error'),
        bridgeStatus: bridgeStatus,
        textPreview: String(text || '').slice(0, 160)
      });

      var fallbackStarted = false;
      if (typeof onBridgeFailure === 'function') {
        try {
          fallbackStarted = !!onBridgeFailure(error || new Error('Narration audio playback failed.'));
        } catch (_fallbackError) {
          fallbackStarted = false;
        }
      }

      if (fallbackStarted) {
        ttsDebugLog('log', 'Fallback to speech synthesis started.', { requestId: requestId });
        return;
      }

      clearActiveRequestIfMatches(requestId);
      if (typeof options.onerror === 'function') {
        options.onerror(error || new Error('Narration audio playback failed.'));
      }
    }

    var payload = {
      text: text,
      voiceId: PREFERRED_PIPER_VOICE_ID,
      rate: options.rate,
      pitch: options.pitch,
      volume: options.volume,
      onEnd: function() {
        clearActiveRequestIfMatches(requestId);
        if (typeof options.onend === 'function') {
          options.onend();
        }
      },
      onError: function(error) {
        handleBridgeFailure(error);
      }
    };

    var result = bridge.speak(payload);
    if (result && typeof result.then === 'function') {
      result.then(function() {
        if (!activeRequest || activeRequest.id !== requestId) return;
        clearActiveRequestIfMatches(requestId);
        if (typeof options.onend === 'function') {
          options.onend();
        }
      }).catch(function(error) {
        handleBridgeFailure(error);
      });
    }
  }

  function speakWithSpeechSynthesis(text, options, requestId) {
    var utterance = new global.SpeechSynthesisUtterance(text);
    utterance.rate = typeof options.rate === 'number' ? options.rate : 1;
    utterance.pitch = typeof options.pitch === 'number' ? options.pitch : 1;
    utterance.volume = typeof options.volume === 'number' ? options.volume : 1;

    var preferredVoice = findPreferredSpeechSynthesisVoice();
    if (preferredVoice) {
      utterance.voice = preferredVoice;
    }

    utterance.onend = function() {
      if (!activeRequest || activeRequest.id !== requestId) return;
      clearActiveRequestIfMatches(requestId);
      if (typeof options.onend === 'function') {
        options.onend();
      }
    };
    utterance.onerror = function(error) {
      if (!activeRequest || activeRequest.id !== requestId) return;
      clearActiveRequestIfMatches(requestId);
      if (typeof options.onerror === 'function') {
        options.onerror(error || new Error('Speech synthesis failed.'));
      }
    };

    cancelSpeechSynthesis();
    global.speechSynthesis.speak(utterance);
  }

  function speak(options) {
    options = options || {};
    var text = String(options.text || '').replace(/\s+/g, ' ').trim();
    if (!text) return null;

    cancel();

    var requestId = ++requestCounter;
    var bridge = getNarrationBridge();
    var request = {
      id: requestId,
      engine: bridge ? 'prebuiltAudio' : 'speechSynthesis',
      bridge: bridge
    };
    activeRequest = request;

    try {
      if (bridge) {
        speakWithNarrationBridge(text, options, requestId, bridge, function() {
          if (!hasWebSpeechSupport()) {
            ttsDebugLog('warn', 'Bridge failed and no speech synthesis support is available.', {
              requestId: requestId
            });
            return false;
          }

          if (!activeRequest || activeRequest.id !== requestId) {
            return false;
          }

          activeRequest.engine = 'speechSynthesis';
          ttsDebugLog('warn', 'Switching narration engine to speech synthesis fallback.', {
            requestId: requestId
          });
          speakWithSpeechSynthesis(text, options, requestId);
          return true;
        });
      } else if (hasWebSpeechSupport()) {
        ttsDebugLog('log', 'Bridge unavailable; using speech synthesis directly.', {
          requestId: requestId
        });
        speakWithSpeechSynthesis(text, options, requestId);
      } else {
        activeRequest = null;
        if (typeof options.onerror === 'function') {
          options.onerror(new Error('Narration is unavailable in this browser.'));
        }
        return null;
      }
    } catch (error) {
      clearActiveRequestIfMatches(requestId);
      if (typeof options.onerror === 'function') {
        options.onerror(error);
      }
      return null;
    }

    return {
      id: requestId,
      engine: request.engine,
      voiceId: PREFERRED_PIPER_VOICE_ID,
      stop: function() {
        if (!activeRequest || activeRequest.id !== requestId) return;
        cancel();
      }
    };
  }

  global.stitchlabTts = {
    preferredVoiceId: PREFERRED_PIPER_VOICE_ID,
    preferredVoiceAliases: PREFERRED_PIPER_VOICE_ALIASES.slice(),
    supportsNarration: supportsNarration,
    prewarm: prewarm,
    prepare: prepare,
    speak: speak,
    cancel: cancel,
    getActiveEngine: function() {
      return activeRequest ? activeRequest.engine : null;
    }
  };
})(window);
