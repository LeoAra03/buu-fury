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
npm test           # 14 casos headless
npm run smoke      # renderiza y guarda docs/screenshots/ (headless)
npm run build      # dist/ estático
npm run assets     # regenera todo el arte desde código
```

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
