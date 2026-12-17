# Especificación de assets — pipeline de ROM

Este documento extiende [`log-slice/docs/ART_CONTRACT.md`](../../log-slice/docs/ART_CONTRACT.md):
comparten la rejilla, el anclaje y las reglas de silueta; aquí se añaden las
restricciones del cartucho (paleta real, tiles, OAM y contenedor) que sí aplican
a una ROM de GBA.

## 1. Qué se hereda del contrato de arte

- Celda de actor **32×64**, baseline fijo, sombra horneada.
- Una sola silueta conectada (máximo 3 islas por accesorios sueltos).
- Cero huecos encerrados: si se ve el fondo a través del cuerpo, es un bug.
- Sin antialiasing. Semitransparencia solo para aura, ki y sombra.
- ≤ 40 colores por celda (≤ 48 en el jefe), densidad de silueta 0.30–0.92.
- Headroom de 2 px: el pelo no toca el borde superior.

## 2. Paleta: la del ROM, no la del PNG

La paleta de sprites vive en `0x05652E` (256 entradas BGR555, 512 bytes). Es la
única fuente de color. `0x05652C` es el último color de la paleta anterior: usarlo
como inicio corre todos los índices uno.

Reglas:

1. **Igualdad exacta por defecto.** `sprite-convert.mjs` reindexa contra la
   paleta real y falla si un color no existe.
2. **Cercanía solo con umbral explícito.** `mapPaletteToRomNearest` acepta el
   color más cercano si `maxDistance` se pasa a propósito y reporta la distancia
   real. Nunca se usa en silencio.
3. **Índice 0 = transparente.** No se usa como color negro opaco.
4. **Un actor ≤ 15 colores** por sub-paleta OBJ (límite de 4bpp). El límite de
   40/48 colores de la celda es una restricción visual adicional, no un
   permiso para exceder los 15 del actor.

Un color fuera de `0x05652E` no se "arregla" redondeando: se falla y se lista
`rgb(…)`, el más cercano y la distancia. Aproximar es exactamente lo que produce
los artefactos de color en los hacks mal hechos.

## 3. Contenedor `log4-sprite/v1`

El JSON que emite `tools/sprite-convert.mjs` es la entrada de
`sprite-insert.mjs`. Es una descripción de piezas, no una imagen ya renderizada:

```json
{
  "format": "log4-sprite/v1",
  "cell": [32, 64],
  "romSha1": "f1c4b07554d2a3b1ad2f325307051e775ce68087",
  "cells": [
    {
      "col": 0,
      "row": 0,
      "pieces": [
        { "dx": -16, "dy": -63, "w": 8, "h": 8, "tile": 0, "hflip": false, "vflip": false }
      ],
      "tiles": "<base64 de los tiles 8bpp de esta celda>"
    }
  ]
}
```

Campos:

- `cell`: `[ancho, alto]` en píxeles. El estándar es `[32, 64]`.
- `cells`: una entrada por celda de la hoja; `col`/`row` son las coordenadas de
  la rejilla, no offsets de ROM.
- `pieces`: una pieza OAM por bloque de 8×8 no vacío. `dx`/`dy` son relativos
  al pivote del sprite (centro-abajo en `[16,63]` para una celda 32×64). Un
  valor negativo es normal: describe la parte superior/izquierda del sprite.
- `tiles`: base64 de los tiles 8bpp de esa celda, 64 bytes por tile (8 filas de
  8 píxeles, fila por fila). El índice 0 es transparente. Para 4bpp serían 32
  bytes; el contenedor actual usa 8bpp.
- `romSha1`: hash del ROM contra el que se reindexó. Un contenedor sin esta
  referencia no debe insertarse: podría venir de una revisión distinta.

`tools/artcheck.mjs` valida la estructura y, cuando puede reconstruir la celda,
los límites de silueta y OAM.

## 4. Tiles

- 8×8, 8bpp: 64 bytes por tile, orden de fila (izquierda→derecha, arriba→abajo).
- 4bpp: 32 bytes por tile, dos píxeles por byte, el de la izquierda en el
  nibble bajo. Solo se usa si el actor cabe en 15 colores.
- Dedupe obligatorio: dos bloques idénticos comparten tile. `sprite-convert.mjs`
  lo hace al construir el contenedor; el insertador no debe reintroducir
  duplicados.

## 5. OAM

- Máximo **128 entradas OAM** en total.
- Máximo **32 entradas por scanline**. No es un promedio: se cuenta por fila.
- Una pieza de 8×8 cubre 8 scanlines; una celda con 8 piezas puede saturar una
  línea aunque el total sea bajo.
- El insertador falla por encima de ambos límites. `art:check` también avisa.

## 6. Puertas de verificación

`npm run art:check` recorre `fixtures/golden/` y falla, nombrando celda y pieza,
si:

1. la celda queda vacía;
2. hay islas desconectadas (miembro flotando);
3. hay huecos encerrados (fondo atravesando el cuerpo);
4. hay píxeles recortados en el borde;
5. se usan más de 40 índices distintos en una celda;
6. hay más de 128 piezas o más de 32 por scanline.

Lo que ninguna herramienta puede verificar —que el personaje se reconozca, que
la animación tenga peso, que la pose se lea en un frame— sigue siendo revisión
humana. El gate no sustituye eso; evita que el error sea estructural.

## 7. Prohibido

- Arte extraído del juego original, de la serie animada o de otros fan games sin
  permiso escrito.
- Reposicionar píxeles para "quedar bien" sin actualizar el contenedor.
- Aproximar color sin umbral ni reporte.
- Mezclar paletas de dos revisiones del ROM.
- Insertar un contenedor cuyo `romSha1` no coincida con el ROM de destino.