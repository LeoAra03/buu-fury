# NEXT.md — instrucciones para continuar en frío

> Agente en frío: lee este archivo entero y ejecuta los pasos en orden. No toques
> contenido de arcos hasta cerrar A3 (orden de trabajo: A3 → A3b → B1..B6 → M1).

## Estado

- Branch `arena/52a0d8d9-buu-fury` (PR #3), sobre `68924b3`.
- Correcciones 1, 2, 3, 5 aplicadas y verificadas (suite 85: 78 verdes, 0 fallos,
  7 saltos). Corrección 4 (bootcheck rework) pendiente de ejecución contra ROM.
- `offsets:check` rojo **por diseño** hasta cerrar A3 (registro marcado:
  13 entradas `verified:false`, `base_sha1` e65738e9 ≠ base canónica).

## 1. ROMs ausentes — pedirlas al usuario (paro por ROM ausente)

`romhack/roms/` está vacío (el workspace no persiste binarios). Necesarias:

| archivo | sha1 | rol |
| --- | --- | --- |
| buusfury.gba | f1c4b07554d2a3b1ad2f325307051e775ce68087 | base canónica (BG3E) |
| log2-usa.gba | 18e0715dec419f3501c301511530d2edcd590f8b | referencia |
| log1-eu.gba | c2691355247b03083578071d4d4a017f5599be20 | referencia EU, fuera de alcance |

Pedir que las deje en `romhack/roms/` (gitignored) o que las suba al branch como
ya lo hizo (commit efímero tipo `a02af9b`, fuera del historial final). Los hashes
exactos están en `roms.sha1` (raíz, versionado).

## 2. A3 — re-derivación de los 13 offsets sobre f1c4b075 (con ROM)

```bash
cd romhack
node tools/romscan.mjs --confirm roms/buusfury.gba ../state/offsets.json
```

- Sale `state/a3-confirmations.json` con las 3 confirmaciones (patrón ±64 B,
  referencia entrante con file:line del disasm, sanidad estructural) por entrada.
- Entrada que falle: re-derivar con las búsquedas de `romscan.mjs`
  (`findPalettes`, `findPointerTables`, `findTileRuns`) y volver a confirmar.
  Empate: desempatar por la prueba 3 y documentar el descarte en `offsets.json`.
  No aparece: `BLOCKED` con firma y candidatos parciales, seguir con las demás.
- Escribir en `state/offsets.json`: `verified:true`, `base_sha1` = f1c4b075…,
  `confirmations` con la evidencia medida. Aceptación: 13/13 × 3.
- Clonar de nuevo el disasm si falta: `git clone --depth 1
  https://github.com/siruiusamory-cmyk/buusfury-disasm work/buusfury-disasm`
  (necesario para las referencias file:line de la confirmación 2).

## 3. Cierre A3 = 0 saltos

- `romhack/tools/mrsatan.mjs`: `BASE_SHA1` → el de `OFFSETS.base.sha1` (f1c4b075).
- Quitar los 2 skips etiquetados `A3-reanchor:` en `romhack/test/mrsatan.test.js`.
- `npm run verify` verde con **0 saltos** y `offsets:check` verde.

## 4. Corrección 4 — bootcheck rework (con ROM)

Stepping determinista `createMgbaModule` + `_mgbawasm_run_frame()` ×900 exactos
(sin loop batcheado), hash SHA-256 del frame final, crash-logs atribuidos al
frame, abortar nombrando frame y PC. Los asserts de PC (0x08000000–0x09FFFFFF) y
vector IRQ intacto quedan **recortados** (mGBA-wasm no expone CPU — verificado):
sustituto documentado en `docs/DOWNGRADES.md`. 900/900 exactos o nada.

## 5. A3b — balance retail medido

`state/balance_retail.csv`: 3 últimas zonas retail (mediana HP/ATK/DEF/XP,
windup por ataque, OAM por actor, tasa de drop) → factores de §6.4 con base
medida, no estimada. Los extractores del disasm
(`work/buusfury-disasm/tools/`) ya sirven para medir.

## 6. M1 — primer hito jugable

Con B5+B6 verdes y antes de arcos: hub + gt-01 punta a punta con warp ida y
vuelta. Herramientas contra su primer asset real, en orden: expand → canary 3/3
→ freespace → map-compile → text-insert → script-compile → webfoot-compile.

## Bloqueos

- ROM ausente en el workspace (único). Todo lo demás está encadenado y listo.
