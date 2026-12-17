# Plantillas de contenido

Cada carpeta contiene un `.template.json` vacío pero con la forma completa del
documento. Copia el archivo, rellena los campos y elimina `_comment` antes de
commitear. El esquema de referencia está en
`romhack/docs/CONTENT_SCHEMA.md`.

- `arc/` — `log4-arc/v1`: un hito jugable con zonas, enemigos y criterios de
  aceptación.
- `zone/` — `log4-zone/v1`: mapa, tileset, spawn y salidas.
- `enemy/` — `log4-enemy/v1`: sprite, stats, movimientos y botín.
- `script/` — `log4-script/v1`: disparador, diálogos y llamadas a rutinas.
- `commit/` — `log4-report/v1`: reporte de fase con evidencia y huecos.

No pongas offsets en estos archivos: los nombres (`sprite.defs`,
`events.pool`, `script:intro`) los resuelve `state/offsets.json`.
