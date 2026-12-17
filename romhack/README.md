# LOG4 sobre Buu's Fury — pipeline de hackrom

Todo lo que hay acá se puede ejecutar **hoy**, sin ROM comercial: los tests construyen
cartuchos sintéticos de 8 MiB con cabecera válida. La ROM de verdad solo hace falta para
trabajar sobre el juego real.

```
romhack/
├── tools/rom.mjs            valida SHA-1, tamaño, código y checksum de la ROM
├── tools/bootcheck.mjs      arranca el ROM en mGBA-WASM y detecta crashes + pantalla muerta
├── tools/bps.mjs            aplica/crea .bps y verifica integridad del resultado
├── tools/tiles.mjs          PNG indexado ↔ tiles 4bpp/8bpp, paleta GBA, ensamblado OAM
├── tools/sprite-convert.mjs hoja PNG → piezas OAM con la paleta REAL del ROM
├── tools/browser-shim.mjs   shims para correr mGBA-WASM en Node
└── test/                    tests headless (algunos se saltan sin ROM)
```

El contrato de agentes, las invariantes y las puertas viven en
`AGENTS.md` (raíz del repo). `state/offsets.json` es la fuente única de offsets;
ningún tool los escribe a mano.

## Puesta en marcha

```bash
cd romhack
npm install

# 1) el paso bloqueante: tener la ROM correcta
mkdir -p roms
cp "/ruta/a/Dragon Ball Z - Buu's Fury (USA).gba" roms/buusfury.gba
npm run rom            # valida tamaño, SHA-1, código BG3E y checksum

# 2) comprobar que arranca en mGBA
npm run boot -- roms/buusfury.gba --frames=900

# 3) trabajar, parchear y volver a verificar
npm run patch:create -- roms/buusfury.gba roms/mod.gba build/mod.bps
npm run patch:apply  -- roms/buusfury.gba build/mod.bps roms/prueba.gba
npm run boot -- roms/prueba.gba

# 4) gate completo: invariantes + tests + arte + offsets + estado (+ boot si hay ROM)
npm run verify
```

`roms/` está en `.gitignore`. Lo único que se publica es `build/*.bps`, que **no contiene
datos del juego**: un parche describe diferencias contra la ROM que el usuario ya tiene.

## ROM esperada

| Campo | Valor |
|---|---|
| Archivo | `Dragon Ball Z - Buu's Fury (USA).gba` |
| Tamaño | 8 388 608 bytes (8 MiB, sin recortar) |
| SHA-1 | `f1c4b07554d2a3b1ad2f325307051e775ce68087` |
| CRC32 | `01C1707F` |
| Código | `BG3E` |

`npm run rom` no se conforma con el nombre del archivo: lee la cabecera y calcula el SHA-1.
Si el dump es europeo, está recortado, sobredumpeado o ya parcheado, lo dice y **no deja seguir**.
Es a propósito: escribir en offsets equivocados produce un ROM que arranca y se rompe veinte
minutos después, que es el peor bug posible.

## El verificador de boot

`npm run boot` levanta mGBA compilado a WebAssembly (`@wasm-gaming/mgba-wasm`, MPL-2.0),
carga el ROM, corre N frames y reporta:

- **crashes del core** (`Illegal opcode`, `Jumped to invalid address`) — un evento aislado es
  aviso, un bucle es error;
- **frames ejecutados** — 0 significa que el core ni arrancó;
- **una captura** en `docs/boot/` con conteo de colores y hash, para comparar dos builds;
- **integridad estática**: tamaño, checksum de header, vector de entrada.

No reemplaza jugar la zona completa. Atrapa la clase de error que un parche mal aplicado
produce *siempre*, y lo hace en ~2 segundos en vez de "probá vos".

## Conversor de sprites

```bash
npm run sprite -- hoja.png salida.json --cell=32x64 --cols=12 --rows=10 --rom=roms/buusfury.gba
```

- Lee la paleta real del juego en `0x05652E` (512 bytes, BGR555). `0x05652C` es
  el último color de la paleta anterior; usarlo como inicio corre todos los
  índices uno.
- Reindexa cada píxel a esa paleta. **Si un color no existe ahí, falla y lo lista** — no lo
  aproxima. Aproximar es exactamente lo que produce los artefactos de color en los hacks mal hechos.
- Emite piezas OAM de 8×8 con `dx, dy, w, h, tile, hflip, vflip`, deduplicando tiles, en un
  JSON (`format: log4-sprite/v1`) que cualquier insertador puede consumir.

## Lo que este repo NO hace

- No incluye ni descarga ROMs, BIOS, sprites ni audio del juego.
- No distribuye el `.exe` del Sprite Swapper de terceros: se descarga de su release oficial.
- No implementa el formato propietario de compresión de gráficos del motor Webfoot desde cero;
  para eso está el trabajo de la comunidad (ver `docs/ECOSYSTEM.md`).
