# Legacy of Goku — Vertical Slice

Un slice jugable construido **sobre las convenciones documentadas por la comunidad** del Legacy of Goku
Fan Server: celdas de 32x64 con sombra horneada, combate sin knockback diagonal, hitbox solo al frente,
stats automáticos al estilo LOG2, diálogos que congelan el tiempo.

- Arte **100% original y procedural** (`tools/assets.mjs`). Cero assets de Toei en el repo.
- Simulación **headless** y determinista: 14 tests corren sin navegador.
- Cada número raro del balance tiene su fuente en [`docs/KNOWLEDGE.md`](docs/KNOWLEDGE.md).

![Combate](docs/screenshots/04-combat.png)

| | |
|---|---|
| ![Ki blast](docs/screenshots/03-kiblast.png) | ![Carga de Ki](docs/screenshots/05-charge.png) |
| ![Jefe](docs/screenshots/08-boss-telegraph.png) | ![Pausa](docs/screenshots/06-pause.png) |

## Correr

```bash
cd log-slice
npm install
npm run dev        # http://localhost:5173
npm run verify     # arte + legal + tests + build (lo que debe pasar antes de un PR)
npm test           # 23 casos headless
npm run smoke      # renderiza y guarda docs/screenshots/ (headless)
npm run build      # dist/ estático
npm run assets     # regenera todo el arte desde código
npm run art:check  # puerta de calidad del arte (ver docs/ART_CONTRACT.md)
npm run legal      # rechaza ROMs, saves y rips en el árbol
```

## Calidad

El arte no se revisa "a ojo": `npm run art:check` recorre las 400 celdas de sprite y falla el
build si una pierde el contacto con el suelo, toca el borde de la celda, tiene un miembro flotando,
deja ver el fondo a través del cuerpo o rompe la paleta. Las reglas están en
[`docs/ART_CONTRACT.md`](docs/ART_CONTRACT.md).

Qué falta para un juego completo (y qué depende de ti) está en
[`docs/GAME_4_SCOPE.md`](docs/GAME_4_SCOPE.md).

## Controles

| Acción | Teclado | Touch |
|--------|---------|-------|
| Mover | WASD / flechas | D-pad |
| Ataque (combo de 3) | J / Espacio | J |
| Ki blast | K / X | KI |
| Cargar Ki | L / C | CH |
| Dash (i-frames) | Shift / Z | DS |
| Guardar / curar | E | SV |
| Pausa | Esc / P | — |

## Lo que hay

- **Combate**: combo de 3 con ventana de encadenado, hitstop, i-frames, telegraphs legibles en enemigos.
- **Ki**: gasto por blast, carga, goteo pasivo mientras no cargás.
- **Progresión**: XP automática por nivel, estilo LOG2 (no puntos manuales, que la comunidad considera
  rotos).
- **Mundo**: una sala de 40x30 tiles, río, puente, aldea, pad de guardado y una **puerta de nivel**.
- **Jefe**: FROSTREIGN, 3 patrones (dash / volley / slam) y fase 2 al 50% de vida.
- **Persistencia**: `localStorage`, con round-trip probado.

## Lo que no hay (a propósito)

Mapa de mundo, transformaciones, vuelo, inventario, diálogos de NPC con ramas, música. Nada de eso
entra hasta que un arco lo pida; ver [`docs/PLAN.md`](docs/PLAN.md).

## Créditos y licencia

Ver [`CREDITS.md`](CREDITS.md). Dragon Ball Z y Legacy of Goku pertenecen a Toei Animation, Bird Studio /
Shueisha y Bandai Namco. Este repo no distribuye material del juego original.
