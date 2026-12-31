import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const PLATFORM_SERVICES_PATH = '/home/joshy/source/repos/curve_stitcher/js/app/platform-services.js';
const PLATFORM_SERVICES_SOURCE = readFileSync(PLATFORM_SERVICES_PATH, 'utf8');

function createDocumentStub(windowRef, options = {}) {
  const bodyChildren = [];

  const body = {
    appendChild(node) {
      node.parentNode = body;
      bodyChildren.push(node);
      return node;
    },
    removeChild(node) {
      const index = bodyChildren.indexOf(node);
      if (index >= 0) bodyChildren.splice(index, 1);
      node.parentNode = null;
      return node;
    }
  };

  function createAnchorStub() {
    return {
      href: '',
      download: '',
      clicked: false,
      parentNode: null,
      click() {
        this.clicked = true;
      },
      remove() {
        if (this.parentNode) {
          this.parentNode.removeChild(this);
        }
      }
    };
  }

  function createInputStub() {
    const listeners = {};
    return {
      type: '',
      style: {},
      accept: '',
      files: [],
      parentNode: null,
      addEventListener(eventName, handler) {
        listeners[eventName] = listeners[eventName] || [];
        listeners[eventName].push(handler);
      },
      dispatch(eventName) {
        const handlers = listeners[eventName] || [];
        for (let i = 0; i < handlers.length; i++) {
          handlers[i]();
        }
      },
      click() {
        if (typeof options.onInputClick === 'function') {
          options.onInputClick(this);
          return;
        }
        windowRef.dispatchEvent('focus');
      }
    };
  }

  return {
    body,
    createElement(tagName) {
      if (tagName === 'a') return createAnchorStub();
      if (tagName === 'input') return createInputStub();
      throw new Error(`Unsupported tag in test stub: ${String(tagName)}`);
    }
  };
}

function createWindowStub(options = {}) {
  const listeners = {};
  return {
    navigator: { userAgent: options.userAgent || 'unit-test-agent' },
    location: {
      protocol: options.locationProtocol || 'https:'
    },
    __TAURI__: options.tauri || undefined,
    __TAURI_INTERNALS__: options.tauriInternals || undefined,
    addEventListener(eventName, handler) {
      listeners[eventName] = listeners[eventName] || [];
      listeners[eventName].push(handler);
    },
    removeEventListener(eventName, handler) {
      const eventHandlers = listeners[eventName] || [];
      const index = eventHandlers.indexOf(handler);
      if (index >= 0) eventHandlers.splice(index, 1);
    },
    dispatchEvent(eventName) {
      const eventHandlers = listeners[eventName] || [];
      for (let i = 0; i < eventHandlers.length; i++) {
        eventHandlers[i]();
      }
    },
    setTimeout(callback) {
      callback();
      return 1;
    }
  };
}

function createUrlStub() {
  let counter = 0;
  return {
    createObjectURL() {
      counter += 1;
      return `blob:unit-${counter}`;
    },
    revokeObjectURL() {}
  };
}

function loadPlatformServices(options = {}) {
  const windowStub = createWindowStub(options);
  const documentStub = createDocumentStub(windowStub, options);
  const context = {
    window: windowStub,
    document: documentStub,
    URL: createUrlStub(),
    Blob,
    Uint8Array,
    ArrayBuffer,
    TextDecoder,
    TextEncoder,
    Error,
    Promise,
    FileReader: options.FileReaderClass || class {
      constructor() {
        this.result = null;
        this.onload = null;
        this.onerror = null;
      }
      readAsArrayBuffer(file) {
        try {
          this.result = (options.fileReaderResultFactory
            ? options.fileReaderResultFactory(file)
            : new TextEncoder().encode('{"ok":true}').buffer);
          if (typeof this.onload === 'function') this.onload();
        } catch (error) {
          this.error = error;
          if (typeof this.onerror === 'function') this.onerror();
        }
      }
    }
  };
  vm.createContext(context);
  vm.runInContext(PLATFORM_SERVICES_SOURCE, context, { filename: PLATFORM_SERVICES_PATH });
  return {
    platformServices: context.window.platformServices,
    windowStub,
    documentStub
  };
}

test('platformServices exposes expected API methods', () => {
  const { platformServices } = loadPlatformServices();
  assert.equal(typeof platformServices.saveFile, 'function');
  assert.equal(typeof platformServices.openFile, 'function');
  assert.equal(typeof platformServices.exportAndShare, 'function');
  assert.equal(typeof platformServices.isNativeShell, 'function');
  assert.equal(typeof platformServices.getRuntimeInfo, 'function');
});

test('saveFile uses browser fallback in web runtime', async () => {
  const { platformServices } = loadPlatformServices();
  const result = await platformServices.saveFile({
    name: 'pattern.json',
    mimeType: 'application/json',
    data: '{"name":"test"}'
  });
  assert.equal(result.ok, true);
  assert.equal(result.status, 'success');
  assert.equal(result.method, 'browser-download');
});

test('saveFile returns consistent error shape on invalid input', async () => {
  const { platformServices } = loadPlatformServices();
  const result = await platformServices.saveFile({
    name: '',
    mimeType: 'application/json',
    data: '{}'
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 'error');
  assert.equal(typeof result.error, 'string');
  assert.ok(result.error.length > 0);
});

test('openFile uses browser file input fallback in web runtime', async () => {
  const { platformServices } = loadPlatformServices({
    onInputClick(input) {
      input.files = [{ name: 'import.stitchpattern.json', type: 'application/json' }];
      input.dispatch('change');
    },
    fileReaderResultFactory() {
      return new TextEncoder().encode('{"schema":"stitchlab.pattern"}').buffer;
    }
  });

  const result = await platformServices.openFile({ mimeTypes: ['application/json'] });
  assert.equal(result.ok, true);
  assert.equal(result.status, 'success');
  assert.equal(result.method, 'browser-file-input');
  assert.equal(result.fileName, 'import.stitchpattern.json');
  assert.equal(result.text, '{"schema":"stitchlab.pattern"}');
});

test('saveFile returns cancel shape for tauri dialog cancellation', async () => {
  const { platformServices } = loadPlatformServices({
    tauri: {
      core: { invoke: () => Promise.resolve(null) },
      dialog: { save: async () => null },
      fs: { writeFile: async () => {} }
    }
  });

  const result = await platformServices.saveFile({
    name: 'pattern.svg',
    mimeType: 'image/svg+xml',
    data: '<svg/>'
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 'cancel');
  assert.equal(result.method, 'tauri-dialog');
});

test('saveFile uses tauri APIs in native runtime', async () => {
  const writeCalls = [];
  const { platformServices } = loadPlatformServices({
    tauri: {
      core: { invoke: () => Promise.resolve(null) },
      dialog: { save: async () => '/tmp/export.zip' },
      fs: {
        writeFile: async (path, bytes) => {
          writeCalls.push({ path, bytes });
        }
      }
    }
  });

  const result = await platformServices.saveFile({
    name: 'export.zip',
    mimeType: 'application/zip',
    data: new Uint8Array([1, 2, 3])
  });
  assert.equal(result.ok, true);
  assert.equal(result.status, 'success');
  assert.equal(result.method, 'tauri-dialog');
  assert.equal(result.path, '/tmp/export.zip');
  assert.equal(writeCalls.length, 1);
  assert.equal(writeCalls[0].path, '/tmp/export.zip');
  assert.deepEqual(Array.from(writeCalls[0].bytes), [1, 2, 3]);
});

test('getRuntimeInfo resolves tauri-mobile placeholder classification', () => {
  const { platformServices } = loadPlatformServices({
    userAgent: 'Mozilla/5.0 (Android 14; Mobile)',
    tauri: {
      core: { invoke: () => Promise.resolve(null) },
      dialog: { save: async () => null, open: async () => null },
      fs: { writeFile: async () => {}, readFile: async () => new Uint8Array() }
    }
  });

  const runtimeInfo = platformServices.getRuntimeInfo();
  assert.equal(runtimeInfo.kind, 'tauri-mobile');
  assert.equal(runtimeInfo.isTauri, true);
  assert.equal(runtimeInfo.isMobile, true);
  assert.equal(runtimeInfo.isDesktop, false);
});

test('getRuntimeInfo detects tauri protocol without global __TAURI__ object', () => {
  const { platformServices } = loadPlatformServices({
    locationProtocol: 'tauri:'
  });

  const runtimeInfo = platformServices.getRuntimeInfo();
  assert.equal(runtimeInfo.kind, 'tauri-desktop');
  assert.equal(runtimeInfo.isTauri, true);
  assert.equal(runtimeInfo.isMobile, false);
  assert.equal(runtimeInfo.isDesktop, true);
});
