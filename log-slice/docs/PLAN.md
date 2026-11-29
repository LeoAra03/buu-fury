# PLAN.md — de este slice a algo jugable

El punto de partida real: **ya existe una cadena de herramientas**. El servidor tiene un devkit
(DragonByte Z / Webfoot SDK, de `Postboy`), un motor maker (de `ariuku.`), rips catalogados y
desensamblados. No hay que inventar motor desde cero; hay que decidir sobre qué se construye.

## Qué hay hoy en el repo

```
log-slice/
├── index.html            canvas 240x160, controles teclado + touch
├── src/
│   ├── main.js           loop fijo de 60 Hz, audio procedural, guardado, pausa
│   ├── game/sim.js       simulación pura (sin DOM) — es lo único que importa para tests
│   ├── data/config.js    balance, todo lo que vino de la comunidad va citado
│   ├── data/rooms.js     la sala, sólidos, puertas, pads
│   ├── render.js         renderer (browser o Node, vía setSurfaceFactory)
│   └── input.js          teclado + pad táctil -> acciones abstractas
├── tools/assets.mjs      genera TODO el arte desde código (PNG encoder propio)
├── test/                 14 casos headless sobre la simulación
└── docs/                 este plan, KNOWLEDGE.md y CREDITS.md
```

Estado: el slice es jugable de punta a punta — caminar, combo de 3, ki blast, carga, dash, enemigos,
XP con stats automáticos al estilo LOG2, pad de guardado, puerta de nivel, y un jefe con 3 patrones.

## Fase 0 — Congelar la base (hecho en este PR)

- [x] `KNOWLEDGE.md` con cada dato del original y su línea en el archivo del servidor.
- [x] `CREDITS.md` desde el primer commit.
- [x] Arte propio; ni un byte de Toei en el repo.
- [x] Tests headless: `npm test` corre la simulación sin navegador (14 casos).

## Fase 1 — Elegir la rama técnica (decisión pendiente, tuya)

| Ruta | Qué te da | Costo real |
|------|-----------|-----------|
| **A. ROM hack de LOG2** (devkit + desensamblado) | "se siente igual" porque *es* el original | toolchain GBA, MPL-2.0 en archivos que toques, sin emulador en CI fácil |
| **B. Recomp nativo** | PC, widescreen, mods en C++ | heredás el estado de avance de otro repo |
| **C. Motor propio** (este slice) | control total, port a web/PC/móvil, iteración en minutos | es otro juego con estética LOG |

**Recomendación:** este slice (C) como **banco de pruebas de sensación** — medir combo, i-frames,
telegraphs, curva de XP — y después portar los números validados a la ruta A. Los valores de
`src/data/config.js` están aislados justo para eso: son un archivo de balance, no código de motor.

## Fase 2 — Tubería

- [x] `npm test` (23/23) + `npm run build` + `npm run smoke` (capturas headless) — todo local.
- [x] `npm run art:check`: puerta de calidad de arte sobre las 400 celdas (contrato en `docs/ART_CONTRACT.md`).
- [x] `npm run legal`: rechaza ROMs, saves, `.gsf` y blobs de parche en el árbol.
- [x] `npm run verify` = arte + legal + tests + build, como puerta única de PR.
- [ ] Mismo trío en GitHub Actions en cada PR, subiendo `docs/screenshots/` como artefacto, para que un
      PR se revise viendo el juego y no leyendo diffs.
- [ ] Regla dura: nadie commitea a `main`, solo ramas + PR.

## Fase 3 — Enchufar assets reales (local, nunca al repo)

1. Bajá los rips de `#・official-assets` (sprites 32x64 de LOG2/BF, paletas GPL, tiles).
2. Ponelos en `public/assets/local/` — esa carpeta está en `.gitignore`.
3. `tools/assets.mjs` acepta un `--from-rip <carpeta>` que respeta el rectángulo exacto (S1/S3):
   si el sprite viene 32x64 con la sombra abajo, el anclaje ya es correcto sin tocar código.
4. El manifest se regenera apuntando a esos archivos; el juego no cambia una línea.

## Fase 4 — Escalar por arcos, no por sistemas

Un arco = un hito con criterios de aceptación jugables:
1. mapa nuevo + 3 tipos de enemigo + 1 jefe,
2. una mecánica nueva como máximo (vuelo, transformación, o mapa de mundo),
3. el arco cierra con una escena de diálogo que congela el tiempo (C4).

No se agrega ningún sistema que no esté pedido por un arco concreto.

## Riesgos conocidos

- **El devkit comunitario está en WIP.** Si se integra, congelar un commit y trabajar sobre ese.
- **MPL-2.0 no es "haz lo que quieras"**: los archivos del devkit/desensamblado que modifiques siguen
  siendo MPL. El código nuevo va aparte.
- **Ningún repo trae el juego.** Hace falta tu propia ROM legal para la ruta A.
- **LFS**: los binarios del archivo del servidor son punteros. Sin `git lfs` y el endpoint, no hay
  imágenes; por eso el arte es procedural.
