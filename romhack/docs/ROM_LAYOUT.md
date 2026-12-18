# ROM_LAYOUT

Generado desde `state/offsets.json` por `node tools/state.mjs`. No editar a
mano: si un offset se mueve, se actualiza el registro y este documento se
regenera.

13 entradas · 0 con confianza `verified` · 13 pendientes o desconocidas

| ID | Dirección | Tipo | Conteo | Stride | Método | Confianza | A3 | Evidencia |
|---|---|---|---|---|---|---|---|---|
| `art.licenseImage` | 0x055620 | image | 38400 | — | romscan | candidate | pendiente | Semilla heredada para A3 (base_sha1 e65738e9d67688309f09811a54f495523ec9aada); no revalidada en la base activa f1c4b075554d2a3b1ad2f325307051e775ce68087. |
| `pal.bg` | 0x05632C | palette | 256 | — | romscan | candidate | pendiente | Semilla heredada para A3 (base_sha1 e65738e9d67688309f09811a54f495523ec9aada); no revalidada en la base activa f1c4b075554d2a3b1ad2f325307051e775ce68087. |
| `pal.sprite` | 0x05652E | palette | 256 | — | romscan | candidate | pendiente | Semilla heredada para A3 (base_sha1 e65738e9d67688309f09811a54f495523ec9aada); no revalidada en la base activa f1c4b075554d2a3b1ad2f325307051e775ce68087. |
| `mrsatan.entityArray` | 0x074350 | table | 3 | 4 | manual | candidate | pendiente | Semilla heredada para A3 (base_sha1 e65738e9d67688309f09811a54f495523ec9aada); no revalidada en la base activa f1c4b075554d2a3b1ad2f325307051e775ce68087. |
| `tiles.banks` | 0x00179764 | table | 187 | 4 | romscan | candidate | pendiente | Semilla heredada para A3 (base_sha1 e65738e9d67688309f09811a54f495523ec9aada); no revalidada en la base activa f1c4b075554d2a3b1ad2f325307051e775ce68087. |
| `sprite.defs` | 0x006B6BD8 | table | 298 | 4 | romscan | candidate | pendiente | Semilla heredada para A3 (base_sha1 e65738e9d67688309f09811a54f495523ec9aada); no revalidada en la base activa f1c4b075554d2a3b1ad2f325307051e775ce68087. |
| `table.xp` | 0x06B7084 | table | 151 | — | romscan | candidate | pendiente | Semilla heredada para A3 (base_sha1 e65738e9d67688309f09811a54f495523ec9aada); no revalidada en la base activa f1c4b075554d2a3b1ad2f325307051e775ce68087. |
| `mrsatan.scratch` | 0x075C509 | scratch | 1840 | — | manual | candidate | pendiente | Semilla heredada para A3 (base_sha1 e65738e9d67688309f09811a54f495523ec9aada); no revalidada en la base activa f1c4b075554d2a3b1ad2f325307051e775ce68087. |
| `events.pool` | 0x0079B704 | table | 522 | 4 | romscan | candidate | pendiente | Semilla heredada para A3 (base_sha1 e65738e9d67688309f09811a54f495523ec9aada); no revalidada en la base activa f1c4b075554d2a3b1ad2f325307051e775ce68087. |
| `vm.interp` | 0x08004038 | code | — | — | disasm | candidate | pendiente | Semilla heredada para A3 (base_sha1 e65738e9d67688309f09811a54f495523ec9aada); no revalidada en la base activa f1c4b075554d2a3b1ad2f325307051e775ce68087. |
| `vm.callbank.a` | 0x08055098 | table | 283 | 4 | disasm | candidate | pendiente | Semilla heredada para A3 (base_sha1 e65738e9d67688309f09811a54f495523ec9aada); no revalidada en la base activa f1c4b075554d2a3b1ad2f325307051e775ce68087. |
| `vm.callbank.b` | 0x08055478 | table | 283 | 4 | disasm | candidate | pendiente | Semilla heredada para A3 (base_sha1 e65738e9d67688309f09811a54f495523ec9aada); no revalidada en la base activa f1c4b075554d2a3b1ad2f325307051e775ce68087. |
| `vm.opcodes` | 0x080554C0 | code | 31 | — | disasm | candidate | pendiente | Semilla heredada para A3 (base_sha1 e65738e9d67688309f09811a54f495523ec9aada); no revalidada en la base activa f1c4b075554d2a3b1ad2f325307051e775ce68087. |

## Bancos candidatos

Los bancos no son entradas de contenido: son ranuras de expansión.
Su estado lo decide el canario, no una suposición.

| ID | Dirección | Usable | Método | Confianza | Nota |
|---|---|---|---|---|---|
| `bank.09000000` | 0x09000000 | sin evaluar | pending | unknown | Candidato de expansión; se evalúa con el canario antes de escribir contenido. |
| `bank.09800000` | 0x09800000 | sin evaluar | pending | unknown | Candidato de expansión; se evalúa con el canario antes de escribir contenido. |
| `bank.09F00000` | 0x09F00000 | sin evaluar | pending | unknown | Candidato de expansión; se evalúa con el canario antes de escribir contenido. |
