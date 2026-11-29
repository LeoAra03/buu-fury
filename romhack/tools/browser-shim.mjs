// Shims mínimos para correr mGBA-WASM fuera de un navegador.
//
// El build de `@wasm-gaming/mgba-wasm` está escrito para una página: toca
// AudioContext, audioWorklet, requestAnimationFrame, canvas 2D y carga un
// <script> clásico. Nada de eso es la emulación: el core de mGBA es lógica pura.
// Acá le damos lo mínimo para que arranque y dibuje frames, sin navegador.
//
// Todo lo que falta está fallando fuerte a propósito: si un shim se queda corto,
// queremos un error claro y no una emulación que "parece andar".

import fs from 'node:fs';
import { createRequire } from 'node:module';

export function installBrowserShims({ canvas }) {
  const require = createRequire(import.meta.url);
  globalThis.require = require;

  globalThis.window = globalThis;
  globalThis.self = globalThis;
  globalThis.addEventListener = () => {};
  globalThis.removeEventListener = () => {};
  globalThis.location = { href: 'file:///', origin: 'null' };
  globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 16);
  globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

  // audio: el reloj de frames está enganchado al audio, así que tiene que existir
  globalThis.AudioContext = class {
    constructor() {
      this.audioWorklet = { addModule: async () => {} };
      this.destination = {};
      this.sampleRate = 48000;
    }
    createGain() {
      const g = { gain: { value: 0 }, connect() { return g; }, disconnect() {} };
      return g;
    }
    createMediaStreamDestination() { return {}; }
    addEventListener() {}
    resume() {}
    suspend() {}
    async close() {}
  };
  globalThis.AudioWorkletNode = class {
    constructor() { this.port = { postMessage() {}, onmessage: null }; }
    connect() { return { connect() {} }; }
    disconnect() {}
  };
  globalThis.Blob = class { constructor() {} };
  globalThis.URL.createObjectURL = () => 'blob:shim';
  globalThis.URL.revokeObjectURL = () => {};

  // el core carga mgba.js como <script> clásico: lo evaluamos en el scope global
  globalThis.__dirname = new URL('.', import.meta.url).pathname;
  globalThis.__filename = globalThis.__dirname + 'bootcheck.mjs';
  globalThis.document = {
    head: {
      appendChild(script) {
        const vm = require('node:vm');
        const src = fs.readFileSync(String(script.src).replace('file://', ''), 'utf8');
        vm.runInThisContext(src, { filename: script.src });
        script.onload?.();
      },
    },
    createElement(tag) {
      if (tag === 'canvas') return canvas;
      return { style: {}, getContext: () => null };
    },
    createElementNS() { return { style: {} }; },
    body: { appendChild() {} },
  };
  // navigator ya existe en Node 22 y es de solo lectura: no lo tocamos.
  return { require };
}

/** Envuelve un canvas de @napi-rs/canvas con lo que el core espera del DOM. */
export function wrapCanvas(canvas) {
  canvas.style = { setProperty(k, v) { this[k] = v; }, imageRendering: '' };
  canvas.addEventListener = () => {};
  canvas.removeEventListener = () => {};
  return canvas;
}
