# Contrato de arte — LOG 4 (proyecto fan)

Este documento existe para que **ningún sprite deforme ni código fantasma** llegue al juego.
No es una guía de estilo: es una especificación que se puede verificar con `npm run art:check`
y que falla el build si algo no cuadra.

El arte actual de `public/assets/` es **generado por código** (`tools/assets.mjs`), así que
cumple el contrato por construcción. Cuando entre arte dibujado a mano, lo tiene que cumplir
igual o no entra.

---

## 1. Rejilla y tamaños

| Hoja | Celda | Rejilla | Estados | Direcciones | Frames |
|---|---|---|---|---|---|
| `hero_*.png` | 32×64 | 12 col × 10 fil | 10 | 3 (`side`, `front`, `back`) | 4 c/u |
| `foe_*.png` | 32×64 | 8 col × 5 fil | 5 | 2 (`side`, `front`) | 4 c/u |
| `boss_*.png` | 48×80 | 8 col × 5 fil | 5 | 2 | 4 c/u |
| `tiles.png` | 16×16 | 8 col × 2 fil | — | — | 16 tiles |
| `fx.png` | 16×16 | — | — | — | — |
| `ui.png`, `font.png` | ver manifiesto | — | — | — | — |

Reglas duras:

- **La celda es la unidad.** Nada se dibuja fuera de su celda (el generador lo garantiza con
  `subSurface` recortado; un pipeline manual debe usar el mismo recorte).
- Orden de estados del héroe: `stand, walk, fly, dash, attack1, attack2, attack3, hurt, charge, ko`.
- Orden de direcciones: `side`, `front`, `back`. Las celdas `side` a la izquierda 4 columnas
  se **espejan** desde las 4 primeras; no se dibujan dos veces.
- Si cambias un tamaño, actualizas `public/assets/assets.json` y `docs/ASSETS_NEEDED.md`
  en el mismo commit.

## 2. Anclaje (lo que evita el "flotar")

- **Baseline**: los pies tocan `y = cellH - 4` (dejando 3 px para la sombra horneada y 1 de margen).
  Todas las poses de un mismo personaje comparten baseline; si no, el personaje tiembla al animar.
- **Anclaje horizontal**: el centro del cuerpo cae en `cellW / 2 ± 2`. El pivote no se mueve
  entre frames (nada de "deslizar" el sprite para simular un paso).
- **Sombra horneada** (convención LOG2 documentada en el Discord): elipse centrada en el pivote,
  semiejes ≈ `8.5 × 2` px, color `rgb(18,14,24)` al 40 % de opacidad.
- **Headroom**: 2 px libres en el borde superior. El pelo nunca toca el borde de la celda.

## 3. Silueta y color

- Un personaje = **una sola silueta conectada** (máximo 3 islas, y solo por accesorios sueltos).
- **Cero huecos encerrados**: si se ve el fondo a través del cuerpo, es un bug. El pipeline los
  rellena con `fillEnclosedHoles()` después del contorno.
- Contorno: 1 px, color `#1a1626`, pintado **por fuera** de la silueta, y nunca encima de
  píxeles semitransparentes (aura, brillo).
- Densidad de la silueta (cuerpo sin sombra) entre **0.30 y 0.92**. Por debajo es un palo; por
  encima es un ladrillo.
- Paleta: **≤ 40 colores por celda** (≤ 48 en el jefe). Es una restricción de era GBA, y además
  es lo que hace que el sprite lea a 240×160.
- Nada de antialiasing en los sprites. Semitransparencia **solo** para aura, ki y sombra.

## 4. Lo que la herramienta verifica sola

`npm run art:check` recorre todas las celdas y falla con nombre y apellido:

```
foe_brute: attack1/side#2: 1 enclosed hole(s) — background bleeding through the body
```

Chequeos implementados en `tools/artcheck.mjs`:

1. celda vacía
2. no llega al baseline / pierde contacto con el suelo
3. toca los bordes superior, izquierdo o derecho (poses `stand/walk/attack/charge/dash/fly` estrictas;
   `hurt` y `ko` son laxas porque el knockback y la caída van al borde a propósito)
4. islas desconectadas (miembros flotando)
5. huecos encerrados
6. exceso de colores
7. densidad de silueta fuera de rango
8. tiles de suelo con píxeles transparentes
9. tiles con más de 16 colores

## 5. Lo que ninguna herramienta puede verificar (y por eso es revisión humana)

- Que el personaje **se reconozca** como quien es.
- Que la animación tenga peso: anticipación, contacto, recuperación.
- Que las poses de ataque se lean en **un solo frame** (silueta reconocible a 1×).
- Que la paleta del personaje no se confunda con la del fondo.
- Que la lectura a 240×160 (sin zoom) siga funcionando. Regla práctica: mira el sprite al 100 %
  durante 3 segundos; si no sabes qué es, vuelve al tablero.

## 6. Cómo meter arte dibujado a mano

1. Exporta **PNG-RGBA de 8 bits**, sin indexar, sin antialiasing, rejilla exacta del manifiesto.
2. Colócalo en `public/assets/local/` (ignorado por Git) o en tu rama bajo `public/assets/`.
3. Ajusta `assets.json` si cambian dimensiones o el número de estados/direcciones.
4. `npm run art:check` hasta que pase **sin excepciones**.
5. `npm run smoke` y revisa `docs/screenshots/` a ojo.
6. Solo entonces se abre PR. Sin `art:check` en verde no hay merge.

## 7. Presupuesto de rendimiento

- Máximo 12 sprites simultáneos en pantalla (el smoke test lo verifica: `sprites ≤ 12`).
- ≤ 220 tiles visibles por frame.
- Un spritesheet de personaje ≤ 384×640 px (héroe) — el actual.

## 8. Referencias legales

No se admite arte extraído del juego original, de la serie animada ni de otros fan games sin
permiso escrito del autor. Todo lo que entre se acredita en `CREDITS.md` con handle, canal y fecha,
y queda bajo la licencia que el autor indique. El arte generado por código de este repo es
original y reproducible desde `tools/assets.mjs`.
