// Reemplaza los addEventListener del shim por un registro real, para poder
// inyectar teclas desde Node y así jugar el ROM headless.
export function enableKeyboard() {
  const registry = new Map();
  globalThis.addEventListener = (type, fn) => {
    if (!registry.has(type)) registry.set(type, []);
    registry.get(type).push(fn);
  };
  globalThis.removeEventListener = (type, fn) => {
    const l = registry.get(type) ?? [];
    const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1);
  };
  globalThis.__press = (code, down = true) =>
    (registry.get(down ? 'keydown' : 'keyup') ?? []).forEach((fn) => fn({ code, repeat: false, preventDefault() {} }));
  globalThis.__tap = async (code, ms = 90) => { globalThis.__press(code, true); await new Promise(r => setTimeout(r, ms)); globalThis.__press(code, false); };
}
