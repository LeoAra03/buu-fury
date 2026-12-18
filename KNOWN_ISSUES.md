# KNOWN_ISSUES.md — problemas abiertos con dueño

Cada entrada: qué falla, dueño (tarea que lo cierra), y estado. Un hito no cierra
con issues sin dueño.

| # | problema | dueño | estado |
| --- | --- | --- | --- |
| K1 | `state/offsets.json`: 13/13 entradas siguen `verified:false` y `base_sha1=e65738e9…`; `offsets:check` las rechaza contra `baserom.sha1=f1c4b075…` | A3 | abierto |
| K2 | `bootcheck --frames=900` devuelve 858 frames; el runner temporal espera por reloj y no asegura 900/900 | B4 (rework de bootcheck) | abierto |
| K3 | 2 tests de `mrsatan` siguen saltados con etiqueta `A3-reanchor`; criterio de cierre A3: 0 saltos | A3 | abierto |
| K4 | Los tests no encontraban las ROMs porque las copias están directamente en `romhack/`, no en `romhack/roms/` | agente (resuelto: `findRom` usa los nombres originales in situ) | cerrado |
| K5 | `test/playthrough.test.js` requiere lectura manual (`JUEGA_AQUI.md`) | M11 QA | abierto |
| K6 | PC por frame, vector IRQ y SHA-256 del frame final no están implementados; D2 no satisface la aceptación vigente | B4 | abierto |
| K7 | Tres ROM comerciales están trackeadas en el commit base `77bad40`; la base original es la excepción configurada, pero las dos ROM de referencia quedan fuera de excepción. `assert` falla 2/3. No borrar, mover ni desindexar ROMs | decisión/usuario; agente conserva las copias | abierto |
| K8 | Las 13 semillas aún no tienen tres pruebas independientes sobre f1c4b075…; no hay estrategias ciegas completas para ellas. La exploración estructural BGM se registra aparte y no reduce el 0/13 de A3 | A3 | bloqueado |

## Delta y puertas medidas (2026-12-17)

- `roms:check`: verde, 3/3 SHA-1 correctos; archivos usados en sus rutas originales.
- `npm test`: exit 0 — 103 pasaron, 0 fallaron, 2 saltados (`A3-reanchor ×2`).
- `state:check --strict`: verde después de regenerar `ROM_STATE.md` y `ROM_LAYOUT.md`.
- `art:check`: verde; no hay assets en `fixtures/golden`.
- `disasmRefs()` corregido: filtro de extensión y split LF/CRLF; test confirma xref de código, no label ni README.
- `offsets:check`: rojo por diseño, 13/13; `base_sha1=e65738e9…` no coincide con `baserom.sha1=f1c4b075…`, `verified:false` y sin las tres confirmaciones.
- `assert`: rojo con 2/3 problemas: las dos ROM de referencia históricas siguen trackeadas fuera de la excepción de la base; informa deuda `A3-reanchor ×2`. No se añade ni elimina ROM del índice.
- A3: `state/a3-confirmations.json` registra 0/13; las 13 están `BLOCKED` porque sus semillas siguen ancladas a e65738e9… y aún no existe evidencia ciega, triple e independiente en f1c4b075…. `state/bgm-discovery.json` conserva la búsqueda estructural BGM aparte; no cuenta como A3 ni como confirmación de paleta o de NPC.
- Boot de la base, comando `npm run boot -- --out=/tmp/log4-a3-boot`: 858/900, 163 colores, hash actual `cea73cf3` (no es SHA-256). No se considera gate verde.
- No hay `.bps`: A3 no cerró y no se escribió contenido.
