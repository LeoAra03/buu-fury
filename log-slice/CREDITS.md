# CREDITS

Este proyecto existe porque una comunidad documentó el motor de Legacy of Goku en Discord. Todo lo que
sabemos del original viene de ahí y está citado en `docs/KNOWLEDGE.md`.

## Comunidad — Legacy of Goku Fan Server

Datos tomados del archivo exportado de `#・fan-game-chat`, `#・fan-game-showcase`,
`#・official-assets` y `#・find-games-here`.

| Handle | Qué aportó | Dónde se usa |
|--------|------------|--------------|
| `dragonrefuge` | Celdas de 32x64 con la sombra a los pies; el rip conserva el rectángulo exacto | `tools/assets.mjs`, `docs/KNOWLEDGE.md` S1/S3 |
| `theredheadhenry` | Diferencia de sombras LOG2 vs. Buu's Fury; catálogo de assets oficiales; política del servidor | `docs/KNOWLEDGE.md` S2; contexto en `docs/PLAN.md` |
| `ariuku.` | No hay knockback diagonal; comportamiento del diálogo en cutscenes; motor maker abierto | `src/game/sim.js`, `docs/KNOWLEDGE.md` C1/C4 |
| `spyntsu` | Hitbox solo al frente; tiles de 16x16; puertas de nivel legibles; QA del motor | `src/game/sim.js`, `CONFIG.tile` |
| `0ff__white` | Patrones de jefes; por qué el sistema de stats manual se rompe | `CONFIG.boss.patterns`, `CONFIG.growth` |
| `easton0576` | Comparación Buu's Fury vs. LOG2 en progresión | `CONFIG.growth` |
| `the_llamachicken` | Puertas de nivel, puntos por nivel, contexto del servidor | `docs/KNOWLEDGE.md` P2/P3 |
| `kitkatstudios` | Diseño de jefes y puertas | `docs/KNOWLEDGE.md` P3 |
| `Postboy` / `gh0stboyyy` | DragonByte Z (Webfoot devkit); herramientas en Python; QA del motor | `docs/PLAN.md` (fase 1), `docs/KNOWLEDGE.md` T1/T2 |
| `gh0stboyyy`, `theredheadhenry`, `terrabunny`, `the_llamachicken` | Rips de sprites, sonido, música, paletas y tiles publicados en `#・official-assets` | no se usan en el repo (ver abajo) |

### Sobre los assets del servidor

Los rar/zip de sprites, sonido y paletas que están pinneados en `#・official-assets` **no se incluyen**
en este repositorio. Son material de Toei/Webfoot y de quienes los ripearon; redistribuirlos en un repo
público no es nuestro derecho. Si querés jugar con los rips reales, bajalos del servidor y usalos en
local. `docs/PLAN.md` explica cómo enchufarlos sin commitearlos.

## Fuentes externas citadas

- The Spriters Resource / Sprite Database — índices de sprites de los tres juegos (enlaces en
  `#・official-assets`).
- KHInsider — bandas sonoras oficiales.
- `legacyofgokuhub.com` — catálogo comunitario de proyectos.

## Este repositorio

- Código del slice (`src/`, `tools/`), arte procedural (`tools/assets.mjs`), diseño de la sala,
  balance y documentación: **Arena.ai / sesión de agente**, 2026, sobre el archivo del servidor.
- Nada de este repo se deriva de código de `postboy-advance`, `DragonByteZ`, `LOGExtractor` ni de los
  desensamblados citados en `docs/PLAN.md`. Si en el futuro se integra alguno, su licencia
  (MPL-2.0 / MIT) y su autor van acá **antes** del merge.

## Licencias de terceros que planeamos usar

| Proyecto | Autor | Licencia | Estado |
|----------|-------|----------|--------|
| postboy-advance | siruiusamory-cmyk | MPL-2.0 | no integrado |
| DragonByteZ | spicybung | MIT | no integrado |
| LOGExtractor | mainant | ver repo | no integrado |
| legacyofgoku2-disasm | siruiusamory-cmyk | MPL-2.0 | no integrado |
| Legacy-of-Goku-Maker-Engine | Arikuvfx | ver repo | referenciado, no integrado |

## Legal

Dragon Ball Z y Legacy of Goku son propiedad de Toei Animation, Bird Studio / Shueisha y Bandai Namco.
Este proyecto **no incluye ni distribuye ROMs, sprites, música ni texto del juego original**. Es una
demo técnica con arte original y nombres genéricos, hecha para aprender y para alimentar el debate
técnico de la comunidad.
