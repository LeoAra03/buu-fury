# KNOWN_ISSUES.md — problemas abiertos con dueño

Cada entrada: qué falla, dueño (tarea que lo cierra), y estado. Un hito no cierra
con issues sin dueño.

| # | problema | dueño | estado |
| --- | --- | --- | --- |
| K1 | `state/offsets.json` marcado (13 entradas `verified:false`, base e65738e9): `offsets:check` falla **por diseño** hasta re-derivar | A3 (NEXT.md paso 2) | abierto |
| K2 | bootcheck 858/900 con omisión del último tick; sin asserts por frame ni hash final | corrección 4 / B4 (NEXT.md paso 4) | abierto |
| K3 | 2 tests de mrsatan saltados con etiqueta `A3-reanchor` (contados como deuda: A3-reanchor: 2) | A3 (NEXT.md paso 3, cierre = 0 saltos) | abierto |
| K4 | 5 tests saltados sin ROM (4 decompress + 1 mrsatan canónico): el workspace no persiste `romhack/roms/` | usuario: re-subir ROMs (NEXT.md paso 1) | abierto |
| K5 | `test/playthrough.test.js` requiere lectura manual (JUEGA_AQUI.md) | M11 QA | abierto |
| K6 | PC por frame y vector IRQ intacto no verificables en bootcheck (mGBA-wasm sin API de CPU) | recorte cerrado en docs/DOWNGRADES.md | cerrado por recorte |

## Delta desde el último commit

- +K1..K5, K6 cerrado como recorte. Sin regresiones nuevas: suite 85 = 78 verdes,
  0 fallos, 7 saltos (2 con etiqueta, 5 por ROM ausente).
