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

## Verificado contra una ROM real (2026-11-29)

Se corrió `npm run rom` y `npm run scan` sobre un dump USA de 8 MiB. Resultados que
**confirman** los offsets documentados por la comunidad:

| Offset | Qué es | Cómo se confirmó |
|---|---|---|
| `0x006B6BD8` | tabla de punteros de definiciones de sprite | el escáner encontró 298 punteros consecutivos (297 sprites + fin) |
| `0x00179764` | tabla de 187 bancos de tiles | run de exactamente 187 punteros válidos |
| `0x0079B704` | pool de eventos | run de 522 punteros |
| `0x05652C` | paleta `sprite.pal` | paleta de 256 entradas, blanco en idx 1, negro en idx 0 |
| `0x05632C` | paleta `bg.pal` | ídem, con otra rampa |

Ojo con el detalle del byte: `0x05652C` apunta al **último** color de la paleta anterior; la
paleta real empieza en `0x05652E` (índice 0 = negro, índice 1 = blanco). El byte de más hace
que todo quede corrido un índice, que es exactamente el tipo de error que produce sprites con
los colores "casi" bien. Ver `tools/romscan.mjs`.

### Revisión de la ROM, no solo el nombre

El dump disponible para estas pruebas arranca bien en mGBA (858 frames, título limpio, 163
colores) pero **no** es la revisión que esperan las herramientas de la comunidad:

| | SHA-1 | SHA-256 |
|---|---|---|
| Dump de pruebas | `e65738e9d67688309f09811a54f495523ec9aada` | `15df2fbbe0…` |
| Esperado por `generate_assets.py` | — | `940ad5f01db4…` |

Los offsets de tabla **sí** coinciden (por eso el escáner los encontró donde dice la doc), pero
un dump de otra revisión puede diferir en los gráficos comprimidos. Por eso el pipeline
**deriva** los offsets con `romscan` en vez de hardcodearlos.

## Descompresión: resuelto y verificado

El formato de compresión del motor está implementado por la comunidad en
`buusfury-disasm/tools/webfoot/webfoot_lz.py` (MPL-2.0). Se vendorizó sin cambios en
`vendor/` y se envuelve desde `tools/decompress.mjs`.

Sobre el dump real:

| Métrica | Resultado |
|---|---|
| Contenedores válidos | **24 285** en 8 MiB |
| Tamaños más comunes | 2048 (×4153), 1024 (×3435), 512 (×2916), 4096 (×1105) |
| Modo estricto (marcador de fin) | >100 contenedores validan completos |
| Imagen de licencia `0x55620` | 240×160, 38400 bytes, 2980 comprimidos |

La prueba visual está en `docs/boot/decompressed-intro.png`: es el texto legal del
juego (BIRD STUDIO / SHUEISHA / TOEI ANIMATION), descomprimido y renderizado con la
paleta `0x05652E`. Una imagen de texto que se lee perfecta es la mejor confirmación
posible de que el descompresor y la paleta están alineados.

Reproducir:

```bash
npm run decompress                       # lista contenedores
node tools/decompress.mjs image roms/buusfury.gba 0x55620 0x05652e
```

Lo que falta de esta capa: **recomprimir** (`webfoot_lz.pack`) para escribir gráficos
modificados de vuelta, y el ensamblado de las definiciones OAM (`0x006B6BD8` → piezas).
El decodificador es la mitad fácil; el compresor tiene que producir streams byte-válidos
que el motor acepte, y eso se prueba con round-trip sobre contenedores conocidos.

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
