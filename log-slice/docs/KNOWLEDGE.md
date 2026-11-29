# KNOWLEDGE.md — qué sabemos del original, con fuente

Regla del repo: **nada de este archivo es folclore**. Cada afirmación lleva canal, fecha y cita. Si algo
no está aquí, es una decisión nuestra y va marcada como tal (`[DECISIÓN]`).

El archivo fuente está en la raíz del repo, exportado con DiscordChatExporter:

```
Legacy of Goku Fan Server - 🎮Fangames - ・fan-game-chat [1478150801154113861].txt
```

Los números `L:` son líneas de ese archivo, para que cualquiera pueda verificarlo con
`sed -n '874p' "…fan-game-chat….txt"`.

---

## 1. Formato de sprite

| # | Hecho | Fuente | Uso en el código |
|---|-------|--------|------------------|
| S1 | Los frames de personaje se guardan en celdas de **32x64**, y la sombra viene incluida en el sprite | `dragonrefuge`, 10-03-2026 — *"Just keep the 32x64 rect for each frame."* · `L:883` | `tools/assets.mjs` (`cell [32,64]`), `manifest.sheets[*].cell` |
| S2 | En LOG2 la sombra estaba horneada en el sprite; en Buu's Fury era un elemento aparte | `theredheadhenry`, 09-03-2026 — *"LOG2 Sprites had shadows. Buus Fury Shadow Seperate element"* · `L:729` | sombra dibujada dentro de la celda (`s.ellipse(cx, groundY…)`) |
| S3 | Si mantienes el rectángulo exacto del extractor, la sombra queda sola a los pies | `dragonrefuge`, 10-03-2026 · `L:852` | anclaje del sprite: origen en los pies, `dy = y - ch` |
| S4 | Los tiles del motor de la comunidad son **16x16** (no 8x8) | `spyntsu`, 06-05-2026 — *"c'est que des cubes de 16x16 ajustable"* · `L:6515`; y *"those tiles is for ariku engine… only on 16x16, not 8x8"* · `L:5603` | `CONFIG.tile = 16`, `tools/assets.mjs` (TILE = 16) |
| S5 | El rip de tiles del mapa se hace sacando las 8x8 únicas de una captura | `fan-game-chat`, mar-2026 · `L:368`, `L:457` | `[DECISIÓN]` usamos un tileset propio de 16x16 (ver §5) |

## 2. Combate

| # | Hecho | Fuente | Uso |
|---|-------|--------|-----|
| C1 | **No existe knockback diagonal**: si te pegan, salís recto | `ariuku.`, 06-05-2026 — *"Ah, there is no diagonal knockback"* · `L:5244` | `sim.js`: `facing` es siempre axis-aligned; el knockback usa `p.facing` |
| C2 | El hitbox de ataque solo cubre **la dirección a la que mirás** | `spyntsu`, 06-05-2026 — *"if his looking up, no trigger box in the right & left"* · `L:5240` | `playerAttackHitbox()` usa un solo eje |
| C3 | Los inputs de dirección en el mapa del mundo son los mismos que pegar/ki (A/B) | `fan-game-chat`, 2026 — *"on log 2 / bf, to go down or up on the world map, it's the button A or B of the gba"* · `L:8501` | `[DECISIÓN]` no aplica al slice (no hay mapa de mundo todavía) |
| C4 | Un **diálogo congela el tiempo del juego**; los NPC pasan a idle y retoman al cerrar | `spyntsu` / `ariuku.`, 22-04-2026 · `L:4251`, `L:4267` | `sim.js`: con `ui.dialogue` activo `step()` solo avanza el texto |
| C5 | Los jefes tienen ~4 patrones y telegrafían antes de atacar | `0ff__white`, 11-04-2026 (Super Buu: ki blast, brazos, candy beam, deflect) · `L:3665`-`L:3675` | `CONFIG.boss.patterns`: dash / volley / slam, con `windup` largo |

## 3. Progresión

| # | Hecho | Fuente | Uso |
|---|-------|--------|-----|
| P1 | El sistema de stats de **LOG2 es automático**; el de Buu's Fury es manual y se rompe fácil | `easton0576` + `0ff__white`, 10-04-2026 — *"Custom stats + the right equipments = broken af"* · `L:3549`-`L:3599` | `CONFIG.growth` + `gainExp()` reparten stats solos |
| P2 | Buu's Fury daba 3 puntos por nivel y el sombrero de Goku 4; los hacks lo bajan a 2 | `the_llamachicken`, `0ff__white`, 10-04-2026 · `L:3561`, `L:3599` | `[DECISIÓN]` no hay puntos manuales, así que no aplica |
| P3 | Las **puertas de nivel** son polémicas: dan pistas de progresión pero pueden forzar grind | hilo del 10-05-2026 · `L:7020`-`L:7061` | `gate.requiredLevel = 3`, con aviso "LEVEL N REQUIRED" y sin matar al jugador |
| P4 | Las puertas deben ser legibles: *"mi Piccolo es nivel 13 y la puerta pide 15"* | `spyntsu` · `L:7061` | la puerta muestra `LV 3` encima |

## 4. Herramientas y cadena de producción (contexto, no código)

| # | Hecho | Fuente |
|---|-------|--------|
| T1 | Existe un devkit comunitario (DragonByte Z / Webfoot SDK) para editar LOG | `find-games-here`: *"Dragonbyte Z (Webfoot Devkit) — Lead Dev: @Postboy"* |
| T2 | Las herramientas de la comunidad para LOG son en Python | `gh0stboyyy`, 10-03-2026 — *"My tools for log is python"* |
| T3 | Hay un motor maker abierto para fan games de LOG | `find-games-here`: *"Legacy of Goku Maker Engine — Lead Dev: @ariku."* |
| T4 | El catálogo comunitario de proyectos vive fuera de Discord | `announcements`, 2026: `https://legacyofgokuhub.com/` |

## 5. Decisiones nuestras (no son canon)

`[DECISIÓN]` **Arte propio, 100% procedural.** Los PNG del archivo de Discord son punteros LFS
(`version https://git-lfs.github.com/spec/v1`) y este checkout no tiene el endpoint LFS ni git-lfs
instalado, así que ni siquiera son legibles. Además, meter sprites de Toei en el repo es justo lo que
`CREDITS.md` prohíbe. Todo lo que dibuja el juego sale de `tools/assets.mjs`.

`[DECISIÓN]` **Chibi sobre 32x64.** Un cuerpo "realista" de 34 px no deja lugar para detalle legible.
Se usan proporciones de ~2.6 cabezas y un solo contorno de silueta (`outlineCell`), que es como leen
los sprites de GBA.

`[DECISIÓN]` **Sin diagonal en el movimiento.** El original permite caminar en diagonal pero no mirar
ni pegar en diagonal (C1/C2). Se implementa exactamente así.

`[DECISIÓN]` **Vida/Ki regeneran en el santuario (pad)**, no por tiempo. El Ki sí tiene un goteo pasivo
(1.5/s) para que el juego no se trabe si te quedás sin Ki.

`[DECISIÓN]` **Boss con 3 patrones y fase 2 al 50%**, siguiendo C5 pero sin copiar a ningún jefe real.
