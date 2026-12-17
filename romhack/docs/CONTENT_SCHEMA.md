# Esquema de contenido

Formato de autoría para arcos, zonas, enemigos y guiones. El objetivo es que
un arco nuevo sea **rellenar campos**, no diseñar un formato nuevo. Los archivos
de `templates/` son copias vacías de este esquema.

Regla de oro: el contenido **no contiene offsets**. Nombra estructuras por
símbolo (`sprite.defs`, `events.pool`, `script:intro`) y deja que
`tools/offsets.mjs` resuelva la dirección. Un offset escrito a mano en un JSON
es el mismo error que uno escrito a mano en código.

## 1. Sobre común

Todo documento lleva:

| Campo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `schema` | string | sí | `log4-arc/v1`, `log4-zone/v1`, `log4-enemy/v1`, `log4-script/v1`, `log4-report/v1` |
| `id` | string | sí | Único dentro del tipo; `snake_case` |
| `_comment` | string | no | Explicación para humanos; el parser lo ignora |

## 2. Arco (`log4-arc/v1`)

Un arco es un hito jugable: contenido nuevo + criterio de aceptación.

| Campo | Tipo | Notas |
|---|---|---|
| `title` | string | Nombre visible en el informe; no en la ROM. |
| `code` | string | Etiqueta interna (`GT`, `SUPER`, `AF`). |
| `zones` | array | IDs de zonas, en orden de juego. |
| `enemies` | array | IDs de enemigos nuevos. |
| `scripts` | array | IDs de guiones nuevos. |
| `acceptance` | array | Criterios ejecutables: `npm test`, captura, boot 900 frames, etc. |

Ejemplo mínimo:

```json
{
  "schema": "log4-arc/v1",
  "id": "af_01",
  "title": "Arco AF — primera incursión",
  "code": "AF",
  "zones": ["af_01_entrada", "af_01_sala"],
  "enemies": ["foe_af_fanatic"],
  "scripts": ["af_01_intro"],
  "acceptance": [
    "npm run verify",
    "boot 900 frames con captura en romhack/docs/boot/"
  ]
}
```

## 3. Zona (`log4-zone/v1`)

| Campo | Tipo | Notas |
|---|---|---|
| `name` | string | Nombre legible. |
| `map` | string | Referencia al mapa/tileset, no un offset. |
| `width` / `height` | integer | En celdas de tile, no píxeles. |
| `tileset` | string | Referencia al tileset del juego o `new`. |
| `spawn` | object | `{ "x": 0, "y": 0 }` en coordenadas de tile. |
| `exits` | array | `{ "to": "<zone-id>", "x": 0, "y": 0 }`. |
| `events` | array | IDs de guiones que disparan en la zona. |

## 4. Enemigo (`log4-enemy/v1`)

| Campo | Tipo | Notas |
|---|---|---|
| `name` | string | Nombre de autoría. |
| `sprite` | string | Referencia a un contenedor `log4-sprite/v1`. |
| `palette` | string | `rom` (por defecto) o referencia explícita. |
| `hp` | integer | > 0. |
| `stats` | object | `{ "atk": 0, "def": 0, "speed": 0 }`. |
| `moves` | array | `{ "id": "...", "opcode": "...", "args": [], "cooldown": 0 }`. |
| `loot` | object | `{ "xp": 0, "items": [] }`. |

`moves.opcode` se refiere a un opcode documentado en `script-vm.mjs`; no es un
byte suelto. Si el opcode no existe, el compilador lo rechaza.

## 5. Guion (`log4-script/v1`)

| Campo | Tipo | Notas |
|---|---|---|
| `zone` | string | ID de zona donde se dispara. |
| `trigger` | object | `{ "type": "enter|event|npc", "event": "..." }`. |
| `lines` | array | `{ "speaker": "...", "text": "...", "wait": 0 }`. |
| `calls` | array | `{ "routine": "...", "args": [] }`. |

El texto se guarda como UTF-16LE con terminador `0000`; el límite lo fija el
hueco disponible, no una estimación. `text-insert.mjs` usa la tabla de anchos
reales del font y falla si el texto no cabe.

## 6. Reporte de fase (`log4-report/v1`)

No es contenido de juego; es el contrato para que cada commit deje evidencia.

| Campo | Tipo | Notas |
|---|---|---|
| `phase` | string | `F0`, `F1`, … |
| `task` | string | ID de `TASKS.md`. |
| `summary` | string | Qué se hizo y por qué. |
| `verified` | array | Comandos ejecutados y su salida relevante. |
| `known_gaps` | array | Lo que queda rojo a propósito. |
| `next` | array | Las siguientes tareas, en orden. |

## 7. Reglas de validación

- IDs únicos dentro de cada tipo; las referencias (`zones`, `enemies`,
  `scripts`, `exits`, `events`) deben resolver.
- Campos obligatorios no vacíos; arrays vacíos solo si el tipo lo permite.
- Sin offsets numéricos ni direcciones de ROM en contenido.
- Texto UTF-16LE, sin truncar; si el hueco no alcanza, el compilador falla.
- Un arco no se toma hasta que cierran sus dependencias (ver `TASKS.md`).