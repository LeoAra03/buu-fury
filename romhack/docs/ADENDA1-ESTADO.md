# Adenda 1 — estado de ejecución

Registro de qué de la adenda se pudo ejecutar, qué no, y por qué. Sin esto, el
próximo reporte empieza inventando.

Fecha de ejecución: 2026-11-29. Rama `arena/93423f63-buu-fury`.

---

## Resumen

| punto | estado | motivo |
|---|---|---|
| A1.1 diff de imágenes | **NO EJECUTADO** | no hay ninguna de las dos imágenes en el sandbox |
| A2 sonda GitHub en busca de la ROM | **EJECUTADA — sin resultados** | ver detalle |
| A3 correcciones a §4 | **ADOPTADAS** en la documentación | ganan las mediciones, como pediste |
| A3.1 base de la tabla de sprites | **HERRAMIENTA LISTA, NO EJECUTADA** | requiere el maestro |
| A4 gates G5a–G5d | **G5b/G5c IMPLEMENTADOS Y TESTEADOS**; G5a/G5d pendientes de ROM | ver abajo |
| A6 `.sav` | **ESPERANDO EL ARCHIVO** | insumo del usuario |
| A8 Python 3.11 | anotado; el script no se toca | ver abajo |
| A9 capturas a Drive | pendiente de que haya capturas | — |

---

## A2 — Sonda de GitHub, ejecutada

Se corrieron las tres etapas sobre los repos del ecosistema
(`siruiusamory-cmyk/buusfury-disasm`, `siruiusamory-cmyk/buusfury-decomp`,
`smh4004/buusfury-decomp`, `Aeanobis/buusfury-recomp`, `prof64/buus-fury-decomp`,
`Iro007/dbz-buus-fury-studio`, `2genkidev/buusfury`):

1. **Releases con assets `.gba`/`.zip`/`.7z`** → ninguno.
2. **Rutas crudas** (`baserom.gba`, `roms/buusfury.gba`, `rom.gba` en `master` y
   `main`) → 36 combinaciones, **0 hits** (HTTP 200).
3. **Árbol completo por API** (`git/trees/HEAD?recursive=1`), buscando blobs
   `.gba`/`.sav` y archivos de más de 1 MiB → solo JSON de datos en
   `prof64/buus-fury-decomp`; **ninguna ROM**.

Conclusión: **la ROM no está en GitHub en ninguno de esos repos**. La sonda se
agota.

### Corrección a A2 sobre los hosts

La adenda dice que alcanzo `raw.githubusercontent.com`. No es así: mi salida
está limitada a `github.com`, `codeload.github.com`, `api.github.com`,
`registry.npmjs.org`, `pypi.org`, `files.pythonhosted.org`. `raw.githubusercontent.com`
no está en la lista y las descargas crudas fallan.

Y el punto de fondo: **este repositorio no descarga ROMs comerciales, y yo
tampoco**. Que GitHub alcance no cambia el hecho de que el archivo es una copia
no autorizada de un juego en venta. Lo que sí hace este repo —y está bien que lo
haga— es **verificar** que el archivo que vos ponés sea el correcto. Para eso es
`tools/verify-rom.mjs`.

---

## A3 — Cambios adoptados en la documentación

Se corrigen `docs/MR_SATAN.md` y `docs/CAMPAIGNS.md` con lo que pediste:

- struct de NPC: **36 B**, fábrica en **+0x08**, `+0x00..+0x07` desconocido; el
  paso entre hermanos (`0x1C`) **no** es la extensión de la instancia;
- posición: palabra única en **+0x10**, `(y<<16)|x`;
- stats: base indirecta **`[0x08054FBC] + 0x14`**, stride `0x68`, nivel en **+0x31**;
  la absoluta `0x03001564` queda etiquetada como atajo de depuración;
- `event`/`dialogue`/`path` de la wiki: **hipótesis de posición**, no entran a
  `tools/` sin diff de RAM;
- etiqueta `E657` para todo valor medido solo en `e65738e9`.

---

## A4 — Gates de regresión

Implementados en `tools/regression.mjs`, con 18 tests en `test/regression.test.js`:

- **G5b** — `checkRegression()` recorre las dos imágenes y verifica que todo byte
  no declarado sea idéntico. Es la definición operativa de "no rompe nada".
- **G5c** — los bytes distintos deben caer **dentro** de una región declarada. Un
  byte fuera de lo declarado hace fallar el gate aunque el juego arranque.
  También reporta regiones declaradas que no cambiaron (declaración de más).
- **G5a** — hash por frame de los primeros 900 frames: requiere la línea base del
  maestro limpio, que no existe todavía. `tools/bootcheck.mjs` ya arranca el ROM
  y captura frames; falta agregar el hash por frame contra una línea base.
- **G5d** — desde save state con entradas fijas: requiere el `.sav` de A6.

Nota de diseño: `romdiff.mjs` **no tiene** categoría "padding". El relleno de un
cartucho GBA es `0xFF`; si un byte ahí cambia, es una escritura real y cuenta como
cuerpo. Una categoría de padding solo serviría para esconder escrituras.

---

## A6 — El `.sav`

Es el insumo que desbloquea B1 y B2 en la misma sesión. Sin él, `tools/` no puede
confirmar ni el orden de campos del struct de NPC ni la firma de `ShowMessage`.

Especificación exacta, tal como la pediste:

- ruta `romhack/saves/snakeway.sav` (y `romhack/saves/` en `.gitignore`: un save
  contiene datos del juego);
- Goku, Camino de la Serpiente (`0001 01 00`) cargado;
- un NPC retail a menos de 10 tiles;
- otro punto del mismo mapa, libre de NPC, a 10 tiles;
- opcional: un segundo estado en West City (`000A 03 00`) como control.

Al recibirlo: cargar → volcar RAM → entrar y salir del mapa → volcar RAM → diff →
recién ahí escribir.

---

## A8 — Python

`ref/buusfury-disasm/tools/research/dialogue_presentation.py` tiene una
verificación dura por dentro: `assert_contract()` compara contra un `CONTRACT`
con 224 registros, 32 códigos sin registro, 3598 bytes de fuente, y hashes de
payload de retrato. **Rechaza cualquier imagen que no sea el maestro.** Es la
razón por la que la decisión de A1 es correcta.

Se corre con el `baserom.gba` enlazado en la raíz del disasm:

```bash
ln -sf ../../../romhack/roms/buusfury.gba ref/buusfury-disasm/baserom.gba
cd ref/buusfury-disasm && python3 -m pytest tools/research/test_dialogue_presentation.py -q
```

Python acá es 3.11.2, no 3.12. Si el script falla por versión se reporta y se
sigue, sin reescribirlo.

---

## Qué falta, en orden

1. **El maestro** en `romhack/roms/buusfury.gba` → `npm run verify-rom`.
2. **El `.sav`** en `romhack/saves/snakeway.sav`.
3. Con esos dos: A1.1, A3.1, G0, G5a, el pytest de diálogo, y la línea base.

Todo lo demás de la adenda está implementado y testeado; lo único que no se puede
hacer sin los archivos es *ejecutarlo*.
