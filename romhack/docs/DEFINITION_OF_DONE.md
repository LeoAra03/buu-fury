# Definición de terminado — puertas por fase

"Terminado" no significa "el código existe". Significa que la puerta
correspondiente falla si se rompe y que el repo deja evidencia de lo verificado.
Cada fase cierra con `npm run verify` verde (o con la excepción explícita que
declare este documento) y con un reporte `log4-report/v1`.

## F0 — Andamio (sin ROM)

**Objetivo:** el repo es operable por un agente sin que improvise.

Listo cuando:

1. `npm run assert` pasa: no hay `.gba`/`.sav`/`.gsf` versionados, todo tool tiene
   test y toda entrada de `state/offsets.json` tiene procedencia.
2. `npm test` pasa sin ROM comercial; los tests que necesitan ROM se saltan con
   un mensaje claro, no se omiten en silencio.
3. `npm run art:check` pasa (en vacío, si no hay assets, lo dice).
4. `npm run offsets:check` pasa: 13 entradas con método y confianza `verified`.
5. `npm run state:check` pasa: `ROM_STATE.md` y `ROM_LAYOUT.md` están
   regenerados.
6. `.github/workflows/ci.yml` corre en Node 20 con `npm ci` y sin ROM.
7. `AGENTS.md` describe el mapa, las invariantes, las puertas y lo prohibido.

F0 **no** requiere ROM ni contenido de juego. Si un test necesita una ROM, se
marca `skip` y se documenta; no se inventa un dump.

## F1 — Expansión

Listo cuando:

1. `expand.mjs` produce una ROM de 32 MiB exactos con `0x0A0 = 0x0F`.
2. El complement check (`0x0BD`) y el checksum global son correctos.
3. `bootcheck` arranca 900 frames y deja captura en `romhack/docs/boot/`.
4. Los tres canarios (`0x09000000`, `0x09800000`, `0x09F00000`) dejan cada
   banco `usable` o `broken` en `state/offsets.json`, con evidencia.
5. `state/rom.json` registra la cadena base → expandida → parcheada.

Si un canario falla, el banco queda `broken` y se excluye del allocator. Si los
tres fallan, la expansión no se usa: se vuelve a 8 MiB con parches por saga.

## F2 — Escritura de gráficos

Listo cuando:

1. `webfoot-pack.mjs` hace round-trip byte-exacto en 200 contenedores reales
   (SHA-256 del payload idéntico; el test empieza con 20).
2. `sprite-insert.mjs` inserta un sprite, arranca 900 frames y deja una captura
   con el sprite visible en el spawn.
3. `art:check` pasa sobre el contenedor insertado.

## F3 — Espacio

Listo cuando `freespace.mjs` reporta corridas ≥ 4 KiB con referencias y total;
**nada se escribe** hasta tener el reporte. El mapa no decide, informa.

## F4 — Guiones y texto

Listo cuando:

1. `script-compile.mjs` compila→desensambla idéntico en los 283 × 2 call banks.
2. `text-insert.mjs` usa la tabla de anchos reales y falla si el texto no cabe.

## F5 — Zona

Listo cuando una zona de 12 pantallas es jugable en menos de 10 minutos sin
debug, con guardado verificado. "Jugable" significa entrar, moverse, combatir,
salir y volver a cargar sin crash.

## F6 — Contenido

Listo cuando el primer arco AF tiene 2 zonas, 1 jefe y diálogos, y pasa las
puertas de F1–F5. Un arco sin jefe no cierra F6.

## Lo que rompe una fase

- Un `.gba`/`.sav`/`.gsf` versionado.
- Un offset sin procedencia.
- Un test que se salta sin explicación.
- Un cambio que "arregla" un test cambiando la expectativa sin justificación.
- Un commit sin captura cuando la fase escribe en el ROM.
- Un byte de color aproximado en silencio.

Si una fase no cierra, se dice en el reporte y se deja el resto en rojo. No se
declara verde lo que solo "parece andar".