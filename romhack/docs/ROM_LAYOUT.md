# ROM_LAYOUT

Generado desde `state/offsets.json` por `node tools/state.mjs`. No editar a
mano: si un offset se mueve, se actualiza el registro y este documento se
regenera.

13 entradas · 13 con confianza `verified` · 0 pendientes o desconocidas

| ID | Dirección | Tipo | Conteo | Stride | Método | Confianza | Evidencia |
|---|---|---|---|---|---|---|---|
| `art.licenseImage` | 0x055620 | image | 38400 | — | romscan | verified | romhack/docs/ECOSYSTEM.md |
| `pal.bg` | 0x05632C | palette | 256 | — | romscan | verified | romhack/docs/ECOSYSTEM.md |
| `pal.sprite` | 0x05652E | palette | 256 | — | romscan | verified | romhack/docs/ECOSYSTEM.md |
| `mrsatan.entityArray` | 0x074350 | table | 3 | 4 | manual | verified | romhack/docs/MR_SATAN.md |
| `tiles.banks` | 0x00179764 | table | 187 | 4 | romscan | verified | romhack/docs/ECOSYSTEM.md |
| `sprite.defs` | 0x006B6BD8 | table | 298 | 4 | romscan | verified | romhack/docs/ECOSYSTEM.md |
| `table.xp` | 0x06B7084 | table | 151 | — | romscan | verified | romhack/docs/MR_SATAN.md |
| `mrsatan.scratch` | 0x075C509 | scratch | 1840 | — | manual | verified | romhack/docs/MR_SATAN.md |
| `events.pool` | 0x0079B704 | table | 522 | 4 | romscan | verified | romhack/docs/ECOSYSTEM.md |
| `vm.interp` | 0x08004038 | code | — | — | disasm | verified | romhack/docs/MR_SATAN.md |
| `vm.callbank.a` | 0x08055098 | table | 283 | 4 | disasm | verified | romhack/docs/MR_SATAN.md |
| `vm.callbank.b` | 0x08055478 | table | 283 | 4 | disasm | verified | romhack/docs/MR_SATAN.md |
| `vm.opcodes` | 0x080554C0 | code | 31 | — | disasm | verified | romhack/docs/MR_SATAN.md |

## Bancos candidatos

Los bancos no son entradas de contenido: son ranuras de expansión.
Su estado lo decide el canario, no una suposición.

| ID | Dirección | Usable | Método | Confianza | Nota |
|---|---|---|---|---|---|
| `bank.09000000` | 0x09000000 | sin evaluar | pending | unknown | Candidato de expansión; se evalúa con el canario antes de escribir contenido. |
| `bank.09800000` | 0x09800000 | sin evaluar | pending | unknown | Candidato de expansión; se evalúa con el canario antes de escribir contenido. |
| `bank.09F00000` | 0x09F00000 | sin evaluar | pending | unknown | Candidato de expansión; se evalúa con el canario antes de escribir contenido. |
