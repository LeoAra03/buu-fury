# ROM_STATE

Generado por `node tools/state.mjs`. No editar a mano: se regenera desde
`state/offsets.json` y `state/rom.json`.

| Campo | Valor |
|---|---|
| Esquema | `log4-rom-state/v1` |
| ROM | no encontrada |
| SHA-1 | — |
| Tamaño | — |
| Estado | sin ROM |
| Cadena | base f1c4b07554d2… (8388608 bytes) → expandida: no → parcheada: no |
| Bancos | 3 declarado · 0 usable · 0 broken · 3 sin evaluar |
| Espacio libre | no calculado (`freespace.mjs` aún no implementado) |
| Tests | no ejecutados por state.mjs; `npm test` |
| Boot | no verificado por state.mjs; `npm run boot` |
| Capturas | sin capturas de boot |

## Notas

- Sin `roms/buusfury.gba` no hay hash que reportar. Este estado es el esperado en CI; no es un fallo.
- Coloca una copia legal en `romhack/roms/` (gitignored) y vuelve a ejecutar `node tools/state.mjs`.
