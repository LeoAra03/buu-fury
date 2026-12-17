# AGENTS.md — contrato de ingeniería

Hackrom de *Dragon Ball Z: Buu's Fury* (GBA, Webfoot, 2004) para sostener arcos
de GT, Super y Heroes/AF. Producto: ROM jugable **solo en emulador** (mGBA es
la referencia). No se redistribuye ni se incluye la ROM comercial.

Este archivo es el contrato para agentes y colaboradores. Si algo aquí dice
"no", no es negociable sin un ADR en `romhack/docs/decisions/`.

## Mapa

- `romhack/tools/` — pipeline de ROM. Es el único lugar donde se escribe binario.
- `romhack/test/` — tests. Todo tool nuevo entra con un test que primero falla.
- `romhack/docs/` — límites de plataforma, contratos de assets/contenido y
  evidencia de boot (`boot/`).
- `log-slice/` — banco de pruebas de balance en web. **NO se porta su motor** al
  hack; sirve para medir sensación, no para resolver problemas de la ROM.
- `state/offsets.json` — fuente única de offsets. Nada de literales de offset en
  código ni en tests.
- `state/rom.json` — cadena de hashes del ROM (base → expandida → parcheada).
- `templates/` — plantillas de contenido. Un arco nuevo es rellenar campos.
- `.github/workflows/` — `ci.yml` corre `npm run verify` sin ROM; `repomix.yml`
  empaqueta el repo con repomix y publica `pack/` como artefacto descargable.
- `docs/ORDEN_DE_TRABAJO.md` — especificación de ejecución y cola vigente
  (PARTE 14). Sus reglas duras (PARTE 0.2) se suman a estos invariantes; sus
  aclaraciones del comité tienen el mismo peso.
- `work/` — artefactos de trabajo (clon del desensamblado, salidas),
  gitignored. `work/buusfury-disasm` es la referencia byte-exacta
  (`siruiusamory-cmyk/buusfury-disasm`, MPL-2.0).
- `roms/` (dentro de `romhack/`) — ROM local, gitignored. Nunca se versiona.

## Invariantes

1. **La ROM nunca se commitea.** Se publica solo `build/*.bps`; un parche
   describe diferencias contra una ROM que el usuario ya tiene.
2. **Ningún offset de contenido se escribe literal.** Se importa de
   `state/offsets.json` vía `tools/offsets.mjs`. Si falta, se deriva con
   `tools/romscan.mjs` y se registra con método, fecha, evidencia y confianza.
   Un offset sin evidencia no compila. Los offsets estructurales del header GBA
   (`0xA0`–`0xBD`, formato de cartucho) viven en `rom.mjs`/`bps.mjs`; no son
   direcciones de contenido.
3. **Toda escritura sigue el mismo orden:** `rom.mjs` → `expand/canary` si
   aplica → escribir → `bootcheck` 900 frames → captura en
   `romhack/docs/boot/` → commit. Sin captura no hay commit.
4. **Los writers comprueban el ROM.** `state/rom.json` debe coincidir con el
   archivo de origen; si no, se niegan a escribir.
5. **Cambiar el tamaño de la ROM** exige reparar complement check y checksum,
   arrancar 900 frames y, si no, revertir. La expansión 24→32 MiB vive en
   `ADR-0001-expansion-32mib.md`.
6. **Cero datos propietarios fuera de `romhack/roms/`.** Sin `.gba`, `.sav`,
   `.gsf` ni rips versionados.
7. **Nunca aproximar color.** Fuera de `0x05652E` se falla y se lista el color
   y el más cercano. `0x05652C` es el último color de la paleta anterior, no el
   inicio de la paleta de sprites.
8. **`npm run verify` verde en cada commit** que toque el pipeline.

## Puertas

`npm run verify` encadena, en este orden:

1. `assert` — `tools/assert-invariants.mjs`;
2. `test` — `node --test test/*.test.js`;
3. `art:check` — `tools/artcheck.mjs`;
4. `offsets:check` — `tools/offsets.mjs --check`;
5. `state:check` — `tools/state.mjs --check`;
6. `boot:ifrom` — solo si existe `romhack/roms/buusfury.gba`; si no, se omite
   con un mensaje explícito.

Las puertas que **no** corren sin ROM (emulación, capturas) se documentan como
tales; no se omiten en silencio.

## Límites de plataforma

`romhack/docs/PLATFORM_LIMITS.md` es la tabla de números duros: pantalla
240×160, BGR555, 4bpp, 16×16 sub-paletas OBJ, 32×64 de actor, OAM 128/32,
VRAM 96 KiB, ROM 32 MiB declarados / 24 MiB útiles, save flash 1 Mbit, ARM7TDMI a
16,78 MHz. Se cumplen sin excepción.

## Entrega

- Commits en español, imperativo, explicando el **porqué**, no solo el qué.
- Co-authored-by: `arena-agent <297053741+arena-agent@users.noreply.github.com>`.
- Cada fase deja un reporte (`log4-report/v1`) con lo verificado y lo que falta.
- Si una fase no cierra, se dice. No se declara verde lo que solo "parece andar".

## Prohibido

- Commitear `.gba`, `.sav`, `.gsf`, `.srm` ni rips.
- Escribir en un banco marcado `broken` en `state/offsets.json`.
- Añadir una dependencia sin ADR.
- "Arreglar" un test cambiando la expectativa sin justificación.
- Tocar `log-slice/` para resolver un problema del hack.
- Usar `0x05652C` como inicio de la paleta de sprites.