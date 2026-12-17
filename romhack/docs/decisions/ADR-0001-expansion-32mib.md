# ADR-0001 — Expandir a 32 MiB declarados para alojar 24 MiB de contenido

- **Estado:** aceptada, condicionada a que pasen los canarios de banco.
- **Fecha:** 2026-12-13.
- **Contexto:** los arcos GT, Super y Heroes/AF necesitan más espacio del que
  quedaba libre en los 8 MiB originales. El objetivo de trabajo es 24 MiB de
  contenido real.

## El problema

El header GBA no guarda un tamaño arbitrario. El byte `0x0A0` codifica
`log2(tamaño en KiB)`:

| Byte | Tamaño declarado |
|---:|---:|
| `0x0D` | 8 MiB |
| `0x0E` | 16 MiB |
| `0x0F` | 32 MiB |

No existe un valor para 24 MiB. Un archivo de 24 MiB con una cabecera que dice
32 MiB confunde a mGBA en la detección de tamaño y puede fallar en flashcarts.
Tampoco sirve declarar 16 MiB y sobrescribir: el motor leería fuera del tamaño
declarado y cualquier herramienta de validación lo rechazaría.

## Decisión

Declarar **32 MiB** (`0x0A0 = 0x0F`) y rellenar el archivo hasta **32 MiB
exactos**:

- 24 MiB de contenido real;
- 8 MiB de colchón al final.

El colchón no es "espacio libre" libre: es una zona de relleno controlada. Si
mañana se necesita más, el siguiente salto es 64 MiB (`0x10`) y se repite el
proceso; no se escribe en medio del colchón sin actualizar esta decisión.

Al cambiar `0x0A0` hay que recalcular:

1. el complement check del header (`0x0BD`), que es la suma de `0x0A0–0x0BC`
   con complemento a uno;
2. el checksum global, si la build lo publica.

`expand.mjs` hace las dos cosas; `verifyRomIntegrity` las comprueba antes de
boot.

## Consecuencias

- El archivo publica pesado (32 MiB) aunque el contenido útil sea 24 MiB.
- El SHA-1 cambia; todos los scripts que comparan contra el hash base deben
  leer `state/rom.json` y aceptar la cadena expandida.
- Los `.bps` se generan por arco, no uno global: un parche gigante es lento de
  aplicar y difícil de revisar.
- El header deja de coincidir con el dump original; `rom.mjs` debe distinguir
  "base" de "expandida" en lugar de fallar.

## Riesgo principal: el motor no lee por encima de `0x08FFFFFF`

Los punteros son de 32 bits, así que `0x09xxxxxx` es direccionable en teoría. El
riesgo no es el ancho del puntero: es que el código forme direcciones con
`add rX, base, #imm24`. Esa instrucción suma un desplazamiento de 24 bits; si el
resultado se calcula con un base bajo y el desplazamiento grande, puede desbordar
el rango útil. No se asume que el motor lo soporte: se prueba.

## Mitigación: canarios de banco

Antes de escribir contenido real por encima de `0x08FFFFFF` se ejecuta, en este
orden:

```bash
npm run canary -- --at=0x09000000
npm run canary -- --at=0x09800000
npm run canary -- --at=0x09F00000
```

Cada canario escribe 4 bytes mágicos + un puntero en el offset pedido, arranca
900 frames y comprueba que:

1. el valor mágico sobrevive (el motor no sobrescribe ni descarta la zona);
2. el puntero sigue siendo legible;
3. el juego no cae.

El resultado se registra en `state/offsets.json` como `confidence: "broken"` con
la evidencia (captura + log) cuando falla. Los bancos rotos se excluyen del
allocator. Si los tres fallan, la expansión no sirve y se vuelve a 8 MiB con
parches por saga.

## Regla de escritura

Contenido por encima de `0x08FFFFFF` solo se escribe después de que al menos un
canario haya pasado y que el banco concreto esté marcado `usable`. El resto del
sistema (tiles, sprites, guiones) no cambia: sigue usando los mismos offsets
simbólicos; solo cambia la dirección final que resuelve `offsets.mjs`.
