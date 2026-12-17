# Límites de plataforma — GBA

Números duros del hardware. No son preferencias de estilo: una fila violada se
rechaza en `npm run art:check` o en `npm run assert`, no en una revisión manual.

| Recurso | Límite | Regla |
|---|---|---|
| Pantalla | 240×160 | Nada mayor. El render de referencia es 240×160 sin escalado. |
| Color | BGR555, 15 bits | Sin RGBA8888. Un color es `(b << 10) \| (g << 5) \| r`, 5 bits por canal. |
| Profundidad | 4bpp | 15 colores usables por sub-paleta; el índice 0 es transparente. |
| Sub-paletas OBJ | 16 × 16 | Un actor ≤ 15 colores. La paleta del ROM se comparte; no inventes una. |
| Paleta del ROM | `0x05652E` | Fuente única para sprites. Fuera de ella = fallo y se lista el color. |
| Celda de actor | 32×64, baseline fijo, sombra horneada | La celda es la unidad de dibujo; nada se dibuja fuera de ella. |
| Pieza OAM | 8×8, compuesto ≤ 64×64 | Dedupe obligatorio de tiles repetidos. |
| OAM total | 128 entradas | Contado en el insertador; `art:check` avisa por encima. |
| OAM por scanline | 32 entradas | El insertador falla por encima; no es un warning. |
| Tile BG | 8×8, 4bpp | Mapa ≤ 512×512 px. |
| VRAM | 96 KiB (64 BG + 32 OBJ) | Presupuesto por zona; no se reserva de más por comodidad. |
| ROM | 32 MiB declarados, 24 MiB útiles | Colchón de 8 MiB. Ver la sección de cabecera abajo. |
| Save | Flash 1 Mbit | Flags con presupuesto; cuenta los libres antes del primer arco. |
| CPU | ARM7TDMI, 16,78 MHz | Sin bucles por píxel en la lógica de juego. |

## Cabecera y expansión

El byte `0x0A0` del header GBA no es un tamaño arbitrario: codifica
`log2(tamaño en KiB)`. Los valores posibles son potencias de dos:

| Byte 0x0A0 | Tamaño declarado |
|---:|---:|
| `0x0D` | 8 MiB |
| `0x0E` | 16 MiB |
| `0x0F` | 32 MiB |

No existe un valor para 24 MiB. La estrategia acordada es declarar **32 MiB**
(`0x0F`) y rellenar el archivo hasta **32 MiB exactos**: 24 MiB de contenido
real y 8 MiB de colchón. Un archivo de 24 MiB con una cabecera de 32 MiB confunde
a mGBA en la detección de tamaño y puede fallar en flashcarts.

Cambiar `0x0A0` obliga a recalcular:

- el **complement check** del header (`0x0BD`), que es la suma de `0x0A0–0x0BC`
  con complemento a uno;
- el **checksum global** de la ROM (si la build lo publica).

La decisión y su mitigación viven en
[`docs/decisions/ADR-0001-expansion-32mib.md`](decisions/ADR-0001-expansion-32mib.md).

## Paletas

`0x05652E` es la paleta de sprites: 256 entradas BGR555 (512 bytes). El byte
`0x05652C` es el **último color de la paleta anterior**; usarlo como inicio
corre todos los índices uno y produce sprites con los colores "casi" bien. La
paleta de fondo está en `0x05632C`.

Un color que no existe en `0x05652E` no se aproxima. `mapPaletteToRomNearest`
solo acepta cercanía si se pasa un umbral explícito y devuelve la distancia real;
el default de `sprite-convert.mjs` es igualdad exacta.

## OAM

El hardware tiene 128 entradas OAM y admite 32 sprites por scanline. Contarlas
no es una estimación: cada pieza OAM de 8×8 cubre 8 filas, así que una celda
con muchas piezas puede superar el límite aunque el total quede bajo. `art:check`
y `sprite-insert.mjs` lo miden; el insertador no avisa y falla.

## VRAM

96 KiB en total: 64 KiB para tiles/mapas de fondo y 32 KiB para OBJ. El
presupuesto por zona se decide antes de dibujar, no cuando el mapa ya está
armado. Un tileset nuevo compite con el anterior: si no se libera nada, no se
agrega nada.