# ROM canónica de este proyecto

Registro de procedencia y verificación de la imagen sobre la que se trabaja.
Sin esta ficha, el archivo no existe documentalmente.

## Imagen en uso — MAESTRO

| campo | valor |
|---|---|
| nombre original | `Dragon_Ball_Buu.GBA` |
| ubicación canónica | `romhack/roms/buusfury.gba` |
| procedencia | commiteada por el usuario en la raíz de la rama `arena/93423f63-buu-fury`; recuperada con `git checkout origin/… -- Dragon_Ball_Buu.GBA` |
| fecha de ingreso | 2026-12-06 |
| tamaño | 8 388 608 B (8 MiB exactos) |
| **CRC-32** | `DCF23468` |
| **SHA-1** | `e65738e9d67688309f09811a54f495523ec9aada` |
| **SHA-256** | `15df2fbbe072cc5d28a699ae9af9c56657e290cdb47c92e57d6ce14a01be4b64` |
| título de cabecera | `DBZBUUSFURY` |
| código | `BG3E` |
| revisión | 0 |
| checksum de cabecera | cierra |
| **veredicto** | **NO es `f1c4b075`. Por B1.1, el maestro pasa a ser `e65738e9`.** |

`roms/` está en `.gitignore`: la imagen no se publica ni se redistribuye. Lo único
publicable es un `.bps`, que son diferencias contra este archivo.

## Por qué el maestro es este y no `f1c4b075`

La adenda 2 previó exactamente este caso (§B1.1, rama `e65738e9`) y ordenó que, al
detectarlo, el maestro pase a ser esta imagen. Las consecuencias se aplicaron:

- `docs/ROM_CANON.md` (este archivo) lo registra con la razón.
- **A1.1 se saltea**: hay una sola imagen, no hay dos que comparar.
- `tools/mrsatan.mjs` vuelve a ser código usable, no referencia.
- Los valores medidos acá se etiquetan `E657` en los reportes.

## Lo que NO se cumplió de lo previsto

La adenda anticipó que `dialogue_presentation.py` **rechazaría** esta imagen. No la
rechaza: **pasa los 5 tests**, y el contrato se cumple entero.

```
dialogue_presentation {'records': 224, 'no_record_codes': 32, 'bytes': 3598,
 'max_width': 13, 'space_width': 3, 'with_ink': 150,
 'advance_histogram': {2:5, 3:11, 4:86, 5:7, 6:42, 7:5, 8:37, 9:13, 10:11, 11:2, 12:2, 13:1, 14:2},
 'layouts': ((4,144,8,15), (2,128,16,30)), 'portrait_slots': 155}
```

y `pytest tools/research/test_dialogue_presentation.py` → `5 passed`.

Consecuencia: **la región de presentación de diálogo es idéntica en los dos dumps**.
Fuente (`0x6E05C`, 3598 B, hash `95e97071…`), descriptor (`0x6EE6C`), registros de
estilo y layout (`0x71720`, `0x71730`, `0x71744`), y el arreglo de retratos
(`0x6F393C`, 155 slots) están donde el disasm dice, también acá.

Eso convierte varias filas de §4 en hechos verificados **sobre esta imagen** y no
solo en hipótesis heredadas. Es la primera vez que tenemos un verificador externo
aprobando esta imagen para una familia de datos concreta.

## Diferencias conocidas respecto de `f1c4b075`

No se midieron: A1.1 se saltea por decisión de la adenda. Lo único medido hasta
ahora es que la región de diálogo y la base de la tabla de sprites coinciden
(`0x6B6BDC`, 297 entradas, anclajes Airship 1 y Android 18 resuelven).

| zona | estado |
|---|---|
| fuente, layouts, retratos (`0x6E05C`…`0x6F393C`) | **idéntica** (`BYTES` + contrato del disasm) |
| tabla de sprites (`0x6B6BDC`) | **idéntica** (`BYTES`, anclajes A3.1) |
| resto | **NO ESTABLECIDO** |

## Reglas que salen de esto

1. Todo offset nuevo se mide sobre `e65738e9` y se escribe en `tools/` solo después
   de medirlo. Nada se hereda de `f1c4b075` por parecido.
2. Cuando un valor coincide con lo que documenta la comunidad, se anota **cómo** se
   verificó (offset, clase `BYTES`/`CODE`/`RUNTIME`, o el contrato del disasm).
3. `npm run verify-rom` es el gate. Si alguien reemplaza la imagen por otra, el
   comando falla y el reporte lo dice en la primera línea.
