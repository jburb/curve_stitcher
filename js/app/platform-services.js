(function() {
  function isTauriLocation() {
    try {
      var protocol = String(window && window.location && window.location.protocol || '').toLowerCase();
      return protocol === 'tauri:';
    } catch (_error) {
      return false;
    }
  }

  function hasTauriRuntime() {
    if (window && window.__TAURI__ && window.__TAURI__.core && typeof window.__TAURI__.core.invoke === 'function') {
      return true;
    }
    if (window && window.__TAURI_INTERNALS__) {
      return true;
    }
    return isTauriLocation();
  }

  function hasTauriSaveApis() {
    var tauri = window && window.__TAURI__;
    return !!(
      tauri &&
      tauri.dialog &&
      typeof tauri.dialog.save === 'function' &&
      tauri.fs &&
      typeof tauri.fs.writeFile === 'function'
    );
  }

  function hasTauriOpenApis() {
    var tauri = window && window.__TAURI__;
    return !!(
      tauri &&
      tauri.dialog &&
      typeof tauri.dialog.open === 'function' &&
      tauri.fs &&
      typeof tauri.fs.readFile === 'function'
    );
  }

  function isLikelyMobileUserAgent() {
    var ua = String((window.navigator && window.navigator.userAgent) || '').toLowerCase();
    return /android|iphone|ipad|ipod|mobile/.test(ua);
  }

  function resolveRuntimeKind() {
    if (!hasTauriRuntime()) return 'web';
    if (isLikelyMobileUserAgent()) return 'tauri-mobile';
    return 'tauri-desktop';
  }

  function parseFileExtension(name) {
    var value = String(name || '').trim();
    var index = value.lastIndexOf('.');
    if (index <= 0 || index === value.length - 1) return '';
    return value.slice(index + 1).toLowerCase();
  }

  function pickDialogFilters(name, mimeType, mimeTypes) {
    var extensions = [];
    var nameExtension = parseFileExtension(name);
    if (nameExtension) {
      extensions.push(nameExtension);
    }

    var typeList = Array.isArray(mimeTypes) ? mimeTypes : [];
    for (var i = 0; i < typeList.length; i++) {
      var typeValue = String(typeList[i] || '').trim();
      if (!typeValue) continue;
      if (typeValue === 'application/json' && extensions.indexOf('json') === -1) {
        extensions.push('json');
      } else if (typeValue === 'image/svg+xml' && extensions.indexOf('svg') === -1) {
        extensions.push('svg');
      } else if (typeValue === 'image/png' && extensions.indexOf('png') === -1) {
        extensions.push('png');
      } else if (typeValue === 'application/zip' && extensions.indexOf('zip') === -1) {
        extensions.push('zip');
      } else if (typeValue.indexOf('/') === -1 && /^[a-z0-9]+$/i.test(typeValue) && extensions.indexOf(typeValue) === -1) {
        extensions.push(typeValue);
      }
    }

    if (mimeType === 'application/json' && extensions.indexOf('json') === -1) {
      extensions.push('json');
    }
    if (!extensions.length) return undefined;
    return [{ name: 'Files', extensions: extensions }];
  }

  function normalizeError(error) {
    if (error instanceof Error && error.message) return error.message;
    return String(error || 'Unknown error');
  }

  async function toBlob(value, mimeType) {
    if (value instanceof Blob) return value;
    if (value instanceof Uint8Array) return new Blob([value], { type: mimeType || 'application/octet-stream' });
    if (value instanceof ArrayBuffer) return new Blob([new Uint8Array(value)], { type: mimeType || 'application/octet-stream' });
    if (typeof value === 'string') return new Blob([value], { type: mimeType || 'text/plain;charset=utf-8' });
    throw new Error('Unsupported file data type.');
  }

  async function toUint8Array(value, mimeType) {
    if (value instanceof Uint8Array) return value;
    if (value instanceof ArrayBuffer) return new Uint8Array(value);
    var blob = await toBlob(value, mimeType);
    var buffer = await blob.arrayBuffer();
    return new Uint8Array(buffer);
  }

  function decodeUtf8(bytes) {
    try {
      return new TextDecoder('utf-8').decode(bytes);
    } catch (error) {
      return '';
    }
  }

  function createSuccessResult(extra) {
    return Object.assign({ ok: true, status: 'success' }, extra || {});
  }

  function createCancelResult(extra) {
    return Object.assign({ ok: false, status: 'cancel' }, extra || {});
  }

  function createErrorResult(error, extra) {
    return Object.assign({ ok: false, status: 'error', error: normalizeError(error) }, extra || {});
  }

  async function saveFileWithBrowserDownload(options) {
    var name = String(options && options.name || '').trim();
    if (!name) {
      throw new Error('File name is required.');
    }
    var blob = await toBlob(options && options.data, options && options.mimeType);
    var url = URL.createObjectURL(blob);
    try {
      var anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = name;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      return createSuccessResult({ method: 'browser-download', fileName: name });
    } finally {
      window.setTimeout(function() {
        URL.revokeObjectURL(url);
      }, 0);
    }
  }

  async function saveFileWithTauri(options) {
    var tauri = window.__TAURI__;
    if (!tauri || !tauri.dialog || typeof tauri.dialog.save !== 'function' || !tauri.fs || typeof tauri.fs.writeFile !== 'function') {
      throw new Error('Tauri file APIs are unavailable.');
    }

    var name = String(options && options.name || '').trim();
    if (!name) {
      throw new Error('File name is required.');
    }

    var path = await tauri.dialog.save({
      defaultPath: name,
      filters: pickDialogFilters(name, options && options.mimeType)
    });
    if (!path) {
      return createCancelResult({ method: 'tauri-dialog' });
    }

    var bytes = await toUint8Array(options && options.data, options && options.mimeType);
    await tauri.fs.writeFile(path, bytes);
    return createSuccessResult({ method: 'tauri-dialog', path: path, fileName: name });
  }

  function openFileWithBrowserInput(options) {
    return new Promise(function(resolve) {
      var providedInput = options && options.inputElement && options.inputElement.tagName === 'INPUT' ? options.inputElement : null;
      var input = providedInput || document.createElement('input');
      if (!providedInput) {
        input.type = 'file';
        input.style.position = 'fixed';
        input.style.left = '-9999px';
      }
      var originalAccept = providedInput ? String(input.accept || '') : '';
      var mimeTypes = Array.isArray(options && options.mimeTypes) ? options.mimeTypes.filter(Boolean) : [];
      if (mimeTypes.length) {
        input.accept = mimeTypes.join(',');
      }

      var settled = false;
      function finish(result) {
        if (settled) return;
        settled = true;
        window.removeEventListener('focus', onFocus);
        if (providedInput) {
          input.accept = originalAccept;
          input.value = '';
        } else if (input.parentNode) {
          input.parentNode.removeChild(input);
        }
        resolve(result);
      }

      function onFocus() {
        window.setTimeout(function() {
          if (!settled) {
            finish(createCancelResult({ method: 'browser-file-input' }));
          }
        }, 300);
      }

      input.addEventListener('change', function() {
        if (!input.files || !input.files.length) {
          finish(createCancelResult({ method: 'browser-file-input' }));
          return;
        }
        var file = input.files[0];
        var reader = new FileReader();
        reader.onerror = function() {
          finish(createErrorResult(reader.error || new Error('Unable to read selected file.'), { method: 'browser-file-input' }));
        };
        reader.onload = function() {
          var buffer = reader.result instanceof ArrayBuffer ? reader.result : new ArrayBuffer(0);
          var bytes = new Uint8Array(buffer);
          finish(createSuccessResult({
            method: 'browser-file-input',
            fileName: file.name || '',
            mimeType: file.type || '',
            bytes: bytes,
            text: decodeUtf8(bytes)
          }));
        };
        reader.readAsArrayBuffer(file);
      });

      input.addEventListener('cancel', function() {
        finish(createCancelResult({ method: 'browser-file-input' }));
      });

      if (!providedInput) {
        document.body.appendChild(input);
      }
      window.addEventListener('focus', onFocus, { once: true });
      input.click();
    });
  }

  async function openFileWithTauri(options) {
    var tauri = window.__TAURI__;
    if (!tauri || !tauri.dialog || typeof tauri.dialog.open !== 'function' || !tauri.fs || typeof tauri.fs.readFile !== 'function') {
      throw new Error('Tauri file APIs are unavailable.');
    }

    var selectedPath = await tauri.dialog.open({
      multiple: false,
      filters: pickDialogFilters('', '', options && options.mimeTypes)
    });
    if (!selectedPath) {
      return createCancelResult({ method: 'tauri-dialog' });
    }
    var path = Array.isArray(selectedPath) ? selectedPath[0] : selectedPath;
    if (!path) {
      return createCancelResult({ method: 'tauri-dialog' });
    }

    var bytes = await tauri.fs.readFile(path);
    var pathText = String(path);
    var slashIndex = Math.max(pathText.lastIndexOf('/'), pathText.lastIndexOf('\\'));
    var fileName = slashIndex >= 0 ? pathText.slice(slashIndex + 1) : pathText;
    var fileBytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    return createSuccessResult({
      method: 'tauri-dialog',
      path: pathText,
      fileName: fileName,
      bytes: fileBytes,
      text: decodeUtf8(fileBytes)
    });
  }

  async function saveFile(options) {
    var runtime = resolveRuntimeKind();
    try {
      if ((runtime === 'tauri-desktop' || runtime === 'tauri-mobile') && hasTauriSaveApis()) {
        return await saveFileWithTauri(options || {});
      }
      return await saveFileWithBrowserDownload(options || {});
    } catch (error) {
      return createErrorResult(error, { runtime: runtime });
    }
  }

  async function openFile(options) {
    var runtime = resolveRuntimeKind();
    try {
      if ((runtime === 'tauri-desktop' || runtime === 'tauri-mobile') && hasTauriOpenApis()) {
        return await openFileWithTauri(options || {});
      }
      return await openFileWithBrowserInput(options || {});
    } catch (error) {
      return createErrorResult(error, { runtime: runtime });
    }
  }

  async function exportAndShare(options) {
    var result = await saveFile(options || {});
    if (!result.ok) {
      return result;
    }
    if (resolveRuntimeKind() === 'web' && window.navigator && typeof window.navigator.share === 'function') {
      return Object.assign({}, result, { shared: false });
    }
    return Object.assign({}, result, { shared: false });
  }

  function getRuntimeInfo() {
    var runtime = resolveRuntimeKind();
    return {
      kind: runtime,
      isTauri: runtime !== 'web',
      isMobile: runtime === 'tauri-mobile',
      isDesktop: runtime === 'tauri-desktop'
    };
  }

  function isNativeShell() {
    return resolveRuntimeKind() !== 'web';
  }

  window.platformServices = {
    saveFile: saveFile,
    openFile: openFile,
    exportAndShare: exportAndShare,
    isNativeShell: isNativeShell,
    getRuntimeInfo: getRuntimeInfo
  };
})();
