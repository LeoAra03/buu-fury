# Cola de trabajo

> **Cola vigente: PARTE 14 de [`docs/ORDEN_DE_TRABAJO.md`](docs/ORDEN_DE_TRABAJO.md).**
> Esta cola F0–F6 cubrió el bootstrap (F0 cerrado el 2026-12-13) y queda como
> referencia: sus criterios de aceptación siguen aplicando a los tools
> equivalentes. Donde las dos colas se solapan, manda la PARTE 14.
>
> **Estado (2026-12-17):** saga local verificada en `romhack/roms/` (`state/roms.json`):
> Buu's Fury = `f1c4b075…` (base canónica de la PARTE 1.1), LOG2 USA y LOG1
> **Europa** (no USA). A1 «clonar» hecho (`work/buusfury-disasm`); bootcheck real
> en verde sobre la base (captura `boot-buusfury.png`). A1-construir y A2 siguen
> **BLOCKED** (sin toolchain Windows/ADS 1.2, regla 0.2.7); A3/A3b/A4–A8
> desbloqueados con la ROM. `mrsatan.mjs` queda anclado a `e65738e9…` hasta que
> A3 re-derive sus offsets (PARTE 1.2: no se mezclan revisiones). Siguiente
> línea: Fase B con gates reales.

Cada tarea tiene contexto, criterio de aceptación ejecutable y evidencia
exigida. **No se toma una tarea de fase N+1 con la fase N abierta.**

## F0 · Andamio (sin ROM)

- [x] **T0.1 `assert-invariants.mjs`** — falla si hay `.gba`/`.sav`/`.gsf` en git,
      si un tool no tiene test o si `state/offsets.json` tiene entradas sin
      procedencia. Criterio: los tres casos fallan en tests de funciones puras y
      pasan en el árbol real. Evidencia: `npm run assert`.
- [x] **T0.2 `offsets.mjs`** — resuelve direcciones y valida procedencia.
      Criterio: test de offset inexistente y de procedencia vacía/pending. Evidencia:
      `npm run offsets:check` (13/13 verificadas).
- [x] **T0.3 `state.mjs`** — genera `state/ROM_STATE.md` y
      `romhack/docs/ROM_LAYOUT.md`. Criterio: sin ROM, el estado dice "sin ROM"
      y no miente; `--check` falla si los archivos quedan desactualizados.
      Evidencia: `npm run state:check`.
- [x] **T0.4 `ci.yml`** — Node 20, `npm ci`, `npm run verify` sin ROM en push y
      pull request. Evidencia: workflow en `.github/workflows/ci.yml`.

## F1 · Expansión

- [ ] **T1.1 `expand.mjs`** — rellena a 32 MiB, fija `0x0F`, repara
      complement check + checksum. Criterio: header válido, complement correcto,
      boot 900 frames.
- [ ] **T1.2 `canary.mjs`** — en `0x09000000`, `0x09800000` y `0x09F00000`.
      Criterio: cada banco queda `usable` o `broken` en `offsets.json` con
      evidencia (captura + log).
- [ ] **T1.3 `state/rom.json`** — cadena de hashes base → expandida → parcheada;
      los writers lo exigen.

## F2 · Escritura de gráficos

- [ ] **T2.1 `webfoot-pack.mjs`** — round-trip byte-exacto, SHA-256 del payload
      idéntico en 200 contenedores reales (el test arranca con 20).
- [ ] **T2.2 `sprite-insert.mjs`** — allocator de tiles y conteo OAM por
      scanline. Criterio: un sprite insertado, boot 900 frames y captura visible
      en el spawn.

## F3 · Espacio

- [ ] **T3.1 `freespace.mjs`** — reporte de corridas ≥ 4 KiB con referencias.
      Criterio: total y mapa; nada se escribe hasta tener el reporte.

## F4 · Guiones y texto

- [ ] **T4.1 `script-compile.mjs`** — compilar→desensamblar idéntico en los
      283 × 2 call banks.
- [ ] **T4.2 `text-insert.mjs`** — tabla de anchos reales; falla si el texto no
      cabe, nunca lo recorta en silencio.

## F5 · Zona

- [ ] **T5.1** — formato de mapa + colisión + transición + guardado. Criterio:
      zona de 12 pantallas jugable en menos de 10 minutos sin debug.

## F6 · Contenido

- [ ] **T6.1** — arco AF: 2 zonas, 1 jefe y diálogos, pasando las puertas de F1–F5.

## Cierre del bootstrap (2026-12-13)

Al cierre de F0:

- `npm run verify` pasa sin ROM (assert → tests → art:check → offsets:check →
  state:check → boot omitido).
- `art:check` corre en vacío: no hay assets en `fixtures/golden/` todavía.
- `state:check` valida los dos archivos generados; sin ROM, `ROM_STATE.md` dice
  "no encontrada" en vez de inventar un hash.
- Quedan en verde por diseño: los stubs de `expand`, `canary`, `freespace`,
  `webfoot-pack`, `sprite-insert`, `script-compile` y `text-insert` devuelven
  `NOT_IMPLEMENTED` con exit 2. Sus tests verifican ese contrato; no los ocultan.

### Siguientes tres tareas

1. **T1.1 `expand.mjs`** — sin expansión no hay 24 MiB; es el cuello de botella.
2. **T1.2 `canary.mjs`** — decide si los bancos altos son escribibles.
3. **T1.3 `state/rom.json`** — sin la cadena de hashes, los writers de la F1/F2
   no pueden distinguir base, expandida y parcheada.