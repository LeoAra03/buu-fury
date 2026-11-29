# Ecosistema verificado para Buu's Fury (a fecha de este commit)

Antes de escribir una línea de código conviene saber **qué existe ya** y **qué es cierto**.
Todo lo de abajo se verificó contra la API de GitHub o contra las fuentes citadas, no de memoria.

## Herramientas que existen

| Proyecto | Estado real (verificado) | Qué sirve de verdad |
|---|---|---|
| [`siruiusamory-cmyk/buusfury-disasm`](https://github.com/siruiusamory-cmyk/buusfury-disasm) | 3.3 MB, Assembly, 2★, activo (nov 2026) | Desensamblado byte-exacto. **Es la base real**: sus `tools/` tienen los extractores de paletas, tilebanks, mapas, sprites y eventos |
| [`Iro007/dbz-buus-fury-studio`](https://github.com/Iro007/dbz-buus-fury-studio) | 3 MB, 3.067 archivos, 0★, creado 2026-10-31 | Editor visual **real**: `editor/server.py` (62 KB) + `editor/index.html` (77 KB). El trabajo pesado está en los scripts `tools/**/*.py` (117 archivos Python), no en el HTML |
| [`2genkidev/buusfury`](https://github.com/2genkidev/buusfury) | 101 KB, C++, 12★, activo | Herramientas de C++ para el ROM; el más "establecido" por antigüedad y estrellas |
| [`prof64/buus-fury-decomp`](https://github.com/prof64/buus-fury-decomp) | 145 MB, Rust | Reimplementación, no reverse engineering del binario. Útil como referencia de comportamiento, no de offsets |
| [`ghxstboyy/Sprite-Swapper…`](https://github.com/ghxstboyy/Sprite-Swapper-Image-Extractor-for-Buu-s-Fury-and-Legacy-Of-Goku) | 1 archivo en el repo: `README.md`. El binario está en Releases (`.rar`, v1.0.1, 2025-03-19) | Reinsertar `.bmp` indexados por offset de sprite. **No es un repo de código**: es un release |
| [Data Crystal — Buu's Fury](https://datacrystal.tcrf.net/wiki/Dragon_Ball_Z:_Buu%27s_Fury) | Wiki, curada | Mapa de ROM, cómo encontrar mensajes y áreas con breakpoints (`0x0801226A`, `0x08008A1C`), parches de ejemplo (halo, waypoint, recolorear) |

## Correcciones a lo que circula como "dato"

Se dijeron varias cosas que **no coinciden** con la fuente. Importa, porque de eso dependen
las decisiones de pipeline:

1. **"El editor es Python puro"** — no del todo. El repo es 82 % C++ y 16 % Python (GitHub
   `languages`). El editor web es JS; los extractores son Python. No cambia el plan, pero sí
   la expectativa: hay que mirar los scripts de `tools/`, no confiar en el HTML.

2. **"El Sprite Swapper es un repo"** — es un release de un solo archivo README. No hay fuente,
   no se puede auditar, y Windows puede marcar el `.exe`. Tratarlo como binario de terceros:
   ejecutar en una copia, nunca sobre la ROM buena.

3. **"El antipiratería de Buu's Fury se dispara en algunos emuladores"** — esta no la pude
   verificar. Data Crystal **no** documenta chequeo antipiratería para este título. mGBA es
   el emulador de referencia de la escena y es lo que usamos acá. Tomalo como rumor hasta
   tener una fuente primaria.

4. **"El `legal:check` estaba pensado para la ruta equivocada"** — cierto, y está corregido:
   ese gate vive en `log-slice/` y sigue siendo correcto **para ese proyecto** (un motor propio
   no necesita ROMs). En `romhack/` la regla es la opuesta y explícita: `roms/` va gitignoreado
   y el validador **exige** el SHA-1 correcto en vez de rechazar el archivo.

5. **"Los sprites se ven mal porque están pensados para un motor que los escala"** — es una
   explicación razonable pero incompleta. Cuando los revisé encontré tres bugs concretos y
   reproducibles (spill entre celdas al redondear, espejado con stride equivocado, `ox/oy`
   ignorados), corregidos en `log-slice/` con tests. La lección para el hack es la misma:
   el problema no era el estilo, era el pipeline sin verificación.

## Lo que hay que seguir verificando (no está en este repo)

- **Formato de compresión `webfoot_lz`**: el studio de Iro007 lo implementa en Python. Antes de
  confiar en él para escribir gráficos, hay que comparar su salida con datos del ROM
  (round-trip sobre un chunk conocido). Eso es la siguiente pieza grande.
- **Definición de sprites en `0x086B6BDC`** y **paleta `sprite.pal` en `0x05652C`**: los offsets
  aparecen en el README del studio y coinciden con el patrón de Data Crystal, pero no los validé
  contra un ROM porque **no tengo uno** (y no debo tenerlo en este entorno).
- **Chequeo antipiratería**: sin fuente primaria.

## Regla de oro para este proyecto

Nada se da por bueno porque "lo dijo un repo". Se da por bueno cuando:

1. el número/offset se puede reproducir con un script de este repo, o
2. el ROM parcheado arranca en mGBA y dibuja (`npm run boot`), o
3. hay una captura en `docs/boot/` que lo muestra.
