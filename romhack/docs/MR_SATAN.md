# Mr. Satan al inicio del juego

Este documento registra el parche que inserta a Mr. Satan (llamado **Hercule** en la
versión USA) al principio del juego. Todo se derivó de los bytes del dump del
usuario; lo que todavía no está probado está marcado como tal al final.

## Por qué este parche existe

Es la prueba de control: hasta acá el repositorio sabía **leer** el ROM (validarlo,
descomprimir contenedores, convertir arte, aplicar un `.bps`). Este parche
demuestra la otra mitad, que es **escribir** contenido nuevo que el juego original
ejecuta, sobre una base que se puede verificar corriendo el ROM.

## Lo que el parche escribe

Es **aditivo**: no borra ni reescribe nada del juego original. Usa un hueco de
1840 bytes que ya era todo cero y agrega:

| estructura | offset de archivo | tamaño | qué es |
|---|---|---|---|
| guion | `0x075C509` | 7 B | bytecode de la VM del juego |
| `"Mr. Satan"` | `0x075C549` | 20 B | UTF-16LE + terminador |
| pista hablada | `0x075C55D` | 74 B | UTF-16LE + terminador |
| `event_pool_record` | `0x075C5B8` | 20 B | cabecera que apunta al guion |
| `SiblingObjectRecord` | `0x075C5CC` | 36 B | el NPC: actor, sprite, posición, evento |
| puntero de mapa | `0x07435C` | 4 B | entrada nueva en el arreglo de entidades |

## Cómo se derivó, y cómo rehacerlo

### 1. El intérprete de guiones

- Entrada `0x08004038`; tabla de despacho de **31 handlers** en `0x080554C0`.
- Los punteros de esa tabla traen el **bit 0 puesto** (modo Thumb): hay que
  limpiarlo antes de desensamblar o se lee basura. Ese detalle costó dos intentos.
- Es una VM de pila de enteros sobre un flujo de bytes; `0x11` es el terminador.
- Los operandos son `byte` fijo o `varint` de siete bits por byte con el bit alto
  como continuación, codificado como `(magnitud<<1)|signo`.

### 2. Los dos bancos de `call`

Los handlers `0x02`/`0x03` y `0x15`…`0x1a` indexan **dos tablas de 283 entradas**:

| tabla | dirección | rol |
|---|---|---|
| A | `0x08055098` | produce un valor (lo empuja a la pila) |
| B | `0x08055478` | ejecuta una acción y consume la pila |

Las rutinas A relevantes, identificadas por su cuerpo desensamblado:

| índice | dirección | qué hace | evidencia |
|---|---|---|---|
| **115** | `0x080020EC` | `ShowMessage`, 5 argumentos | los diálogos del juego la invocan como `02 73` |
| **200** | `0x080006FE` | empuja el nivel del miembro activo | lee `[actor+0x14]`, `*0x68`, `+0x9F*8`, llama a `0x080135D2` |
| **233** | `0x08001E00` | suma XP al miembro activo | escribe el campo `+0x24` del registro de stats |
| **243** | `0x08003B48` | **pone el nivel de un miembro del party** | llama a `Stats_GetLevel`, `Stats_AwardXp` y `SetLevel` |

`0x080135BC` (`SetLevel`) hace `[record+0x24] = umbral[level-1]`. El nivel *es* el
nivel de la tabla de experiencia, y la tabla está en `0x06B7084`: 151 entradas
estrictamente crecientes, de `0` (nivel 1) a `50 410 227` (nivel 150).

### 3. El registro del NPC (36 bytes)

La palabra de fábrica `0x08017DA3` está en el **offset `+0x08`**, no en `+0x00`.
Eso era lo que hacía fracasar los intentos previos de "registros imposibles".
Layout confirmado sobre los tres NPC del primer mapa, leídos también desde la
RAM en vivo:

| offset | campo | valor observado |
|---|---|---|
| `+0x00` | **desconocido** (hipótesis: función de actor) | `0x0800A223` |
| `+0x04` | `(actor_id<<16) \| 0x0032` | `0x00030032` |
| `+0x08` | fábrica `0x08017DA3` | constante |
| `+0x0C` | `(sprite_id<<16) \| 2` | `0x00020002` |
| `+0x10` | `(y<<16) \| x` | `0x00C00050` = x 80, y 192 |
| `+0x14` | puntero al evento | `0x0878068C` |
| `+0x18` | parámetro por NPC | `0xA1`, `0x28`, `0x87` |
| `+0x1C` | `1` | |
| `+0x20` | **la propia dirección del registro** | `0x08074CC0` |

> **Advertencia de método (adenda 1).** Los 36 B son la extensión de la instancia;
> el paso entre hermanos que usa el disasm (`0x1C`) **no** es el tamaño. Los campos
> `event`/`dialogue`/`path` de la wiki son **hipótesis de posición** hasta que un
> diff de RAM las confirme. Todo lo medido en el dump `e65738e9` se etiqueta
> `E657` y no se usa sobre el maestro sin confirmación.

El auto-puntero de `+0x20` se cumple en los tres registros, y es lo que permitió
confirmar que el registro mide 36 bytes y que el arreglo del mapa termina ahí.

### 4. El registro de evento

| offset | campo |
|---|---|
| `+0x00` | puntero al guion |
| `+0x04` | segundo puntero (0 si no hay) |
| `+0x08` | cantidad de fragmentos |
| `+0x0C` | `1` |
| `+0x10` | `0` |

Los guiones de diálogo del juego se ven así (ejemplo real, `0x077F3EC`):
`01 00 00 1B 02 D5 00 81 02 D5 05 13 00 04 00 02 11`, que el desensamblador
lee como `pushvar 0` → `aux_push` → `callA 213` ×2 → `or` → `jump_if_false 4`
→ `push8 0` → `callA 2` → `end`.

## Cómo se aplica

```bash
node tools/mrsatan.mjs roms/buusfury.gba out/buusfury-mrsatan.gba
node tools/playthrough.mjs out/buusfury-mrsatan.gba docs/boot
```

La herramienta se **niega** a correr sobre cualquier ROM cuyo SHA-1 no sea
`e65738e9d67688309f09811a54f495523ec9aada`, y recalcula el checksum de cabecera.

## Qué está verificado

Ejecutando el ROM parcheado en mGBA (WASM, headless) con entradas inyectadas:

- el ROM parcheado **arranca idéntico al original**: logos, título, menú,
  selección de partida y prólogo;
- la partida nueva llega al mundo jugable, el personaje se mueve y el menú de
  Status responde (GOKU, LVL 80, HP 135/135, XP 2300);
- el parche solo modifica bytes dentro del hueco y del arreglo de entidades
  (hay un test que compara byte a byte);
- el guion nuevo se desensambla entero con la VM, sin opcodes desconocidos.

## Qué falta

- **Que el NPC aparezca en la zona inicial.** El arreglo de entidades que el
  primer mapa usa de verdad no está identificado: los registros de los tres NPC
  vivos (`0x074CC0`, `0x074CE4`, `0x074D08`) están en el ROM pero **ningún puntero
  del ROM apunta a ellos**, así que el cargador los encuentra por otra vía
  (probablemente un arreglo de offsets calculado, no de punteros absolutos).
  El parche hoy engancha el NPC en `0x074350`, que resultó no ser ese arreglo.
- **Que la conversación aplique el nivel.** El guion todavía no arma los cinco
  argumentos que `ShowMessage` consume; el prefijo correcto hay que copiarlo de un
  registro de diálogo que muestre texto de verdad.
- Nada de esto se puede cerrar "a ojo": la forma que ya funcionó es cargar el
  mundo, volcar el estado con `core.saveState()` y buscar en la RAM la estructura
  cargada; ahí sí aparecen los punteros reales.
