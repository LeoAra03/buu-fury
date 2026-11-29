# Código de terceros

## webfoot_lz.py

- **Origen:** [`siruiusamory-cmyk/buusfury-disasm`](https://github.com/siruiusamory-cmyk/buusfury-disasm), `tools/webfoot/`.
- **Licencia:** MPL-2.0 (ver `LICENSE-webfoot_lz.txt`).
- **Por qué está vendorizado y no reimplementado:** es el formato de compresión
  propietario del motor Webfoot. Reimplementarlo a ciegas produce decodificadores
  que "casi" funcionan; usar el que ya está probado por la comunidad y citarlo
  es más honesto y más rápido.
- **Sin cambios:** el archivo es una copia literal. Cualquier adaptación vive en
  `tools/decompress.mjs`, que lo invoca como proceso, no lo modifica.

Nada de este directorio contiene datos del juego.
