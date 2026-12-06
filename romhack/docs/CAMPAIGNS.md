# Campañas temáticas sobre Buu's Fury — especificación y límites reales

Este documento responde a un pedido concreto: **tres campañas jugables completas en inglés**
(una de Dragon Ball GT, una de Dragon Ball Super y una de Dragon Ball AF, con contenido de
Dragon Ball Heroes), todas **dentro del motor de Buu's Fury**, hechas "sin margen de error".

La parte incómoda primero, porque de eso depende todo lo demás.

---

## 1. Lo que el pedido asume y no es cierto

Tres supuestos del pedido no se sostienen con lo verificado en este repositorio. Van con la
prueba, no con la opinión.

### 1.1 "Un ROM completo de The Legacy of Goku"

**No es el mismo juego.** The Legacy of Goku (2002) y Buu's Fury (2004) son motores distintos:
distinto formato de mapa, distinto formato de sprite, distinto intérprete de guiones. Nada de
lo que este repositorio decodifica (tabla de sprites `0x006B6BDC`, tilebanks `0x00179764`,
pool de eventos `0x0079B704`, VM de guiones `0x08004038`) existe igual en LoG.

Y no tenemos LoG. Este repo tiene **un** dump: Buu's Fury USA, SHA-1
`e65738e9d67688309f09811a54f495523ec9aada`. Todo el pipeline (`tools/rom.mjs`,
`tools/bps.mjs`, los tests) se **niega a correr** sobre cualquier otro archivo — a propósito.

Hay dos lecturas posibles del pedido:

- **(a)** Campañas *con la estructura narrativa* de Legacy of Goku (mundo abierto, misiones,
  viaje entre zonas) corriendo sobre Buu's Fury. **Es viable.** Es lo que propongo.
- **(b)** Un juego con el motor y los recursos de Legacy of Goku. **No es viable** sin ese ROM
  y sin meses de reversing de un motor distinto.

### 1.2 "Tres ROM completos"

Con los límites medidos en el dump:

| recurso | medido | lo que consume una campaña |
|---|---|---|
| ROM total | 8 388 608 B, de los cuales **no hay ninguna región libre grande** | ver nota |
| definiciones de sprite | 297 (`0x006B6BDC`) | cada personaje y NPC nuevo necesita definición propia |
| tilebanks | 187 (`0x00179764`) | el arte nuevo entra acá |
| registros de NPC | 191 | el motor los indexa por mapa |
| niveles de experiencia | 150 | techo duro del motor |

La nota importa: en una sesión anterior se midió que la región `0x7B89B0..0x7FFFFF` que
circula como "libre" está **casi 100 % ocupada** en este dump, y el único hueco confirmado
como cero son 1840 bytes (`0x75C509`). O sea: **no hay lugar para tres juegos completos de
arte nuevo dentro de este archivo.**

Lo que sí entra, y entra bien: **una ROM con las tres campañas seleccionables desde el mismo
menú**, compartiendo atlas de sprites y reusando el arte del juego donde alcance, más el
contenido nuevo donde de verdad se note (personajes, retratos, diálogos, jefes, transformaciones).
Es una ROM, tres campañas. Es además como se hacen los hacks grandes de GBA en la práctica:
no se triplica el arte, se comparte.

### 1.3 "Sin margen de error" y "perfecto"

No puedo prometer `perfecto`, y quien lo prometa sobre un hack de un juego comercial está
adivinando. Lo que **sí** puedo garantizar es algo más útil y verificable:

> Ninguna campaña se declara terminada sin pasar por un gate automático, y todo lo que
> el gate no pueda probar queda escrito como *no verificado* en el manifiesto.

Eso es un estándar comprobable. "Perfecto" no lo es.

### 1.4 El límite legal, dicho una vez y sin sermón

Buu's Fury es propiedad de Bandai/Namco y Toei. Este repositorio **no distribuye la ROM**:
`roms/` está en `.gitignore` y lo único publicable es un `.bps`, que son diferencias contra un
archivo que el usuario ya tiene. Es la misma línea que ya sigue el proyecto y no se mueve.
Lo que sigue está escrito para que vos, que tenés el dump, puedas construir y jugar tu hack.

---

## 2. Lo que hay que tener para empezar

Nada de esto es opcional. El punto 1 es el que hoy bloquea todo.

| # | Insumo | Estado |
|---|---|---|
| 1 | **La ROM de Buu's Fury USA** en `romhack/roms/buusfury.gba`, SHA-1 `e65738e9…` | **falta**: el sandbox actual no la tiene, y sin ella no se puede verificar nada |
| 2 | Decisiones de diseño de las tres campañas (§4) | a definir por vos |
| 3 | Un `.sav` o save state **en el Camino de la Serpiente** | falta: desbloquea el problema abierto del cargador de NPC (§5) |
| 4 | Si querés sprites propios: PNGs de 16 colores con la paleta del juego | opcional, define cuánto arte nuevo entra |
| 5 | Tu criterio de "terminado" por campaña | falta: §4.3 propone uno, hay que confirmarlo |

---

## 3. El techo técnico, con nombre y apellido

Esto es lo que el motor permite hoy con evidencia. Lo que no está acá, no está probado.

| capacidad | estado | evidencia |
|---|---|---|
| Leer y validar el ROM | **hecho** | `tools/rom.mjs`, 22 revisiones aceptadas |
| Descomprimir contenedores LZ del juego | **hecho** | `tools/decompress.mjs`, `vendor/webfoot_lz.py` |
| Extraer y reinsertar arte de tiles | **hecho** | `tools/tiles.mjs`, `tools/sprite-convert.mjs` |
| Crear y aplicar `.bps` verificados | **hecho** | `tools/bps.mjs` |
| Desensamblar los guiones del juego | **hecho** | `tools/script-vm.mjs`, intérprete `0x08004038` |
| Escribir contenido nuevo aditivo | **hecho** | `tools/mrsatan.mjs`, 1840 B de hueco |
| Correr el juego headless y jugarlo | **hecho** | `tools/playthrough.mjs` + mGBA-WASM |
| **Insertar un NPC que el juego cargue** | **abierto** | el cargador no lee el arreglo de punteros que creíamos |
| **Mostrar texto nuevo en un diálogo** | **abierto** | faltan los 5 argumentos de `ShowMessage` (`callA 96`) |
| Cambiar el nivel de un personaje | **parcial** | rutina `callA 243` identificada; el rostro del HUD congela el juego si se toca mal |
| Mapas nuevos | **no probado** | hay decodificación de mapas, no hay inserción |
| Reemplazar el motor de sprites | **no probado** | riesgo alto: ya rompí el arranque cambiando un id de sprite |

**Consecuencia honesta:** con el estado de hoy se puede producir un hack de *contenido* (diálogos,
personajes, retratos, stats, jefes, orden de capítulos). Un hack de *motor y mapas nuevos* exige
cerrar antes las dos filas abiertas. Esas dos filas son trabajo de reversing, no de diseño, y no
tienen fecha hasta tener la ROM y un save en la zona (§5).

---

## 4. El diseño de las tres campañas

### 4.1 Arco compartido

Una sola ROM, un menú que elige campaña, guardado por campaña. Las tres arrancan desde el mismo
prólogo y divergen en el segundo capítulo.

| | **GT** | **Super** | **AF** |
|---|---|---|---|
| premisa | Goku niño, la Tierra tras Buu | los Dioses de la Destrucción | el futuro no canon de los fanáticos |
| villano central | Baby | Zamasu / Goku Black | Xicor |
| forma final | Super Saiyan 4 | Ultra Instinct | Super Saiyan 5 |
| tono | aventura, viaje | escala cósmica | oscuro, alto riesgo |
| contenido de Heroes | fusiónes y formas de Heroes como *extras*, no como canon | ídem | ídem |

**Dragon Ball Heroes entra como capa de extras**, no como cuarta campaña: es el lugar natural
para las transformaciones raras, los jefes alternativos y el contenido desbloqueable. Metido
como campaña propia, competiría por el mismo presupuesto de sprites y saldría pobre.

### 4.2 Regla de contenido

Todo lo que se agregue tiene que pasar estas tres pruebas o no entra:

1. **Cabe en el motor** — ids de sprite dentro de 297, niveles dentro de 150, texto ASCII en la
   fuente existente.
2. **Se ve en pantalla** — no alcanza con que el byte esté escrito; tiene que haber captura.
3. **No rompe el original** — el parche es aditivo o está declarado como sobrescritura.

### 4.3 Definición de "terminado" (propuesta, para que la confirmes)

Una campaña está terminada cuando, sobre la ROM parcheada:

- [ ] arranca y llega al menú sin crashes (`npm run boot`, 900 frames);
- [ ] se puede seleccionar la campaña y entrar al primer capítulo;
- [ ] cada capítulo tiene su NPC o trigger y **se llega caminando hasta él**;
- [ ] cada diálogo declarado en el manifiesto **se lee en pantalla** (captura archivada);
- [ ] el cierre del capítulo deja al jugador en el mapa siguiente;
- [ ] `npm run mods` valida el manifiesto sin errores;
- [ ] `npm test` pasa completo;
- [ ] el `.bps` se aplica sobre una copia limpia y produce el mismo SHA-1 que el build.

**Lo que no cubre:** que sea divertido. Eso no tiene gate automático y no voy a fingir que sí.

---

## 5. La pregunta abierta que frenó el trabajo anterior

El NPC de Mr. Satan está en la ROM pero **el juego no lo levanta**. Los tres NPC vivos del
primer mapa (`0x074CC0`, `0x074CE4`, `0x074D08`) están ahí, pero **ningún puntero del archivo
apunta a ellos**: el cargador los encuentra por otra vía (probablemente un arreglo de offsets
relativos, no de direcciones absolutas).

Para cerrarlo hace falta **un save state en el mapa donde quieras el NPC**. Con eso se compara
la RAM antes y después de entrar al mapa y se ve exactamente qué estructuras cambian. Es un
problema de una tarde con el dato correcto, y de ninguna manera sin él.

---

## 6. El prompt rediseñado

Esto es lo que pido a cambio: el pedido reescrito como objetivo ejecutable. Copialo tal cual
cuando quieras arrancar una etapa.

> **Objetivo.** Producir, sobre el motor de *Dragon Ball Z: Buu's Fury* (USA, SHA-1
> `e65738e9d67688309f09811a54f495523ec9aada`), **una ROM de GBA en inglés** que ofrezca tres
> campañas jugables seleccionables —GT, Super y AF— más una capa de extras de Dragon Ball
> Heroes, con narrativa original, personajes y diálogos nuevos, y sin romper ninguna función
> del juego original.
>
> **Alcance cerrado.** Una ROM, tres campañas, arte compartido. El contenido nuevo se limita a
> lo que el motor puede cargar y mostrar, según `docs/CAMPAIGNS.md` §3. No se agregan mapas ni
> motores nuevos hasta cerrar las dos filas abiertas de esa tabla.
>
> **Entregables.** (1) el `.bps` reproducible; (2) un manifiesto por campaña validado por
> `npm run mods`; (3) capturas de cada criterio de aceptación; (4) `docs/CAMPAIGNS.md`
> actualizado con qué quedó verificado y qué no.
>
> **Definición de terminado.** Los ocho puntos de §4.3, sin excepciones. Nada se declara
> terminado porque "debería andar": o hay captura y test, o está en la lista de no verificado.
>
> **Fuera de alcance explícito.** El motor de Legacy of Goku; mapas nuevos; cualquier función
> del juego original que se rompa; distribuir la ROM base.

---

## 7. Qué haría yo ahora, en orden

1. Vos ponés la ROM en `romhack/roms/buusfury.gba` y corrés `npm run rom`. Si valida, el resto
   del pipeline está disponible.
2. Me pasás **un save en el Camino de la Serpiente**. Cierro el cargador de NPC y el `ShowMessage`,
   que son las dos filas abiertas y lo que separa "hay bytes escritos" de "se ve en el juego".
3. Confirmás §4.3 y elegís por qué campaña empezamos. Recomiendo **GT**: es la más reconocible y
   la que menos arte nuevo necesita.
4. Se hace un capítulo completo de punta a punta, con todos los gates. Ese capítulo es la prueba
   de que el resto es repetible; si no cierra, no se escala a los otros dos.

El paso 2 es el único que no puedo hacer sin vos, y es el que desbloquea todo lo demás.
