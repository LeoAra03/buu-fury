# DOWNGRADES.md — recortes visibles de alcance

Regla del contrato (0.2.x): todo recorte se anota aquí con **motivo** y
**reemplazo**. Nada se recorta en silencio.

## D1 — C3 + IS-BREAK fuera del alcance

- **Recorte**: mecánicas C3 (combo de 3) e IS-BREAK (ruptura de superarmadura).
- **Motivo**: presupuesto de memoria/frames del GBA para el alcance de 36 zonas;
  sostener ambas desplazaba contenido obligatorio (arco GT completo).
- **Reemplazo**: `IS` (superarmadura simple) en los 24 jefes; el hub se reduce a
  12 pantallas navegables (3 canónicas del alcance + mecanismo de warp).

## D2 — bootcheck sin PC por frame ni vector IRQ

- **Recorte**: los asserts por frame de «PC dentro de 0x08000000–0x09FFFFFF» y
  «vector IRQ intacto» del bootcheck (corrección 4 del andamio).
- **Motivo**: la API de `@wasm-gaming/mgba-wasm` no expone CPU ni registros —
  verificado en sandbox: los exports de `mgba.wasm` están minificados y solo hay
  `_mgbawasm_run_frame`, punteros de video/audio/SRAM y savestates; `MgbaCore`
  tampoco publica estado de CPU. Sin lector de `gprs`/`pc` no hay de dónde leerlos.
- **Reemplazo**: stepping determinista exacto de 900/900 frames con
  `_mgbawasm_run_frame()` por tick (sin loop batcheado), hash SHA-256 del frame
  final como firma de estabilidad, y crash-logs del emulador atribuidos al frame
  exacto en el que ocurren (abortando con frame y log). Alternativa futura si se
  necesita más: parsear el savestate `_mgbawasm_state_save` a nivel de estructura
  (best-effort, documentado como tal si se hace).

## D3 — R9: ROM efímemos en el workspace

- **Recorte**: la presencia permanente de `romhack/roms/` entre sesiones.
- **Motivo**: el workspace no persiste binarios; las ROM son insumos del usuario.
- **Reemplazo**: `roms.sha1` versionado en la raíz como contrato de qué copias
  hacen falta y con qué hash; derivaciones reproducidas por script
  (`tools/romscan.mjs --confirm`) con evidencia en `state/a3-confirmations.json`,
  para rehacerse en cuanto el usuario re-sube las ROMs.
