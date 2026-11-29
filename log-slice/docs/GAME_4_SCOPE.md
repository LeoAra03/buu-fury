# Qué falta para un LOG 4 con calidad de producción

Este documento responde a la pregunta "¿qué se necesita de verdad para hacer un *Legacy of Goku 4*?"
sin humo: separa lo que **ya está resuelto en el repo**, lo que **se resuelve con trabajo** y lo que
**solo tú puedes aportar** porque depende de derechos, dinero o hardware.

Léelo con `docs/ART_CONTRACT.md` al lado: ese es el contrato verificable del arte.

---

## 0. Estado real hoy

| Área | Estado |
|---|---|
| Motor de juego (movimiento, combate, ki, stats, guardado) | ✅ vertical slice jugable |
| Convenciones del original (32×64, sombra horneada, hitboxes, crecimiento de stats) | ✅ documentadas en `docs/KNOWLEDGE.md` con archivo+línea |
| Arte | ✅ **original y generado por código**, con puerta de calidad automática |
| Pipeline de assets | ✅ `npm run assets` + `npm run art:check` |
| Música / SFX | ⚠️ SFX procedurales; música no existe |
| Contenido (mapa, sagas, diálogos) | ❌ un solo valle, un jefe |
| Datos del juego original (ROM) | ❌ no van en el repo, nunca |

Un slice no es un juego. Lo que sigue es la distancia entre ambos.

---

## 1. Lo que ya resuelve este repo (no lo vuelvas a comprar)

- **Rejilla y anclaje**: 32×64 con sombra horneada, baseline fijo, pivote estable.
  Verificado, no opinado.
- **Puerta de calidad de arte** (`tools/artcheck.mjs`): detecta celdas vacías, miembros flotando,
  huecos donde se ve el fondo, clipping de bordes, paletas fuera de rango, tiles con transparencia.
  Falla el build. Cero "arte deforme" por accidente.
- **Tests de píxeles** (`test/pixels.test.js`): los tres bugs que ya rompieron una hoja
  (spill entre celdas, espejado con stride equivocado, huecos encerrados) tienen test de regresión.
- **Harness de capturas** (`npm run smoke`): 9 escenas renderizadas con el renderer real, falla si
  una escena queda vacía.

---

## 2. Lo que se resuelve con trabajo (semanas, no compras)

### 2.1 Contenido de una saga completa
Un LOG tiene 5–8 zonas, 3–5 jefes y ~2 h de juego. Con el pipeline actual:

| Pieza | Coste real |
|---|---|
| 1 zona nueva (tileset + 20–40 pantallas) | 2–3 días de tiles + 1–2 días de layout |
| 1 enemigo nuevo (5 estados × 2 direcciones) | 1 día de rig + 0.5 día de balance |
| 1 jefe (patrones + telegrafía) | 2–3 días |
| 1 bloque de diálogo con retratos | 0.5 día |
| Música de una zona | 1 día (si hay músico) |

### 2.2 Animación con peso
El rig actual genera poses correctas pero **mecánicas**. Falta:
- anticipación de 2–3 frames antes de cada ataque (cuando el jugador ya lo nota);
- recuperación y *hitstop* de 3–5 frames en el impacto;
- interpolación de cámara en los golpes fuertes;
- un ciclo de daño con retroceso real, no solo un frame de dolor.

### 2.3 Audio
- **Música**: no se puede generar. Necesita un músico o una licencia. 8–12 temas (zona, jefe,
  victoria, mapa, menú).
- **SFX**: los actuales son procedurales vía WebAudio; sirven de placeholder, no de producto final.
  Formato GBA de origen: `.sappy`/`.gsf` en el original; para el nuestro, OGG cortos en `public/audio/`.

---

## 3. Lo que solo tú puedes aportar

Esto no es una lista de deseos, es lo que **bloquea** el proyecto si falta:

1. **Referencia visual del original.** El repo no tiene capturas de LOG2/LOG3 ni footage de la serie.
   Sin referencia, "calidad de producción" es una opinión. Hacen falta capturas o clips de las
   animaciones de referencia (de tu propia copia legal, para estudio interno, **no** para el repo).
2. **Tu ROM USA** de LOG2 si vas por la ruta del hack. El repo solo lleva parches y código.
   Los parches se aplican localmente; nada de datos propietarios versionados.
3. **Decisión de ruta** (ver §4). Es la decisión que más cambia el coste total y no la puedo tomar
   por ti.
4. **Presupuesto de arte y audio.** Si el arte va a ser dibujado a mano, necesitas alguien que
   dibuje 10 estados × 3 direcciones × 4 frames por personaje y lo pase por `art:check`.
5. **Créditos y permisos.** Cada aporte de la comunidad va a `CREDITS.md` con handle, canal y fecha,
   y con licencia declarada (MPL-2.0 en Postboy Advance y los disassemblies, MIT en DragonByteZ).

---

## 4. Las tres rutas, con su coste honesto

| Ruta | Qué es | Pro | Contra |
|---|---|---|---|
| **A. ROM hack de LOG2** | Parche sobre Postboy Advance + disasm | Físicas, mapas y arte del original gratis | Techo legal bajo; el motor no es tuyo; cada mejora compite con el original |
| **B. Recompilación nativa** | Recompilar el binario a código nativo (estilo `lgoku2-recomp`) | Fidelidad exacta + 60 fps + mods | Requiere ROM para ejecutar; el código generado no es arte limpio |
| **C. Motor propio** (este repo) | Reimplementar mecánicas documentadas, arte original | Publicable, legal, sin ataduras | Todo el contenido hay que producirlo |

**Recomendación honesta:** C para el proyecto público + A/B como banco de pruebas privado
para medir fidelidad. Es lo que ya está montado: el slice es C, y `docs/KNOWLEDGE.md` es la
evidencia tomada del original.

---

## 5. Definición de "terminado" para una zona de producción

Una zona no está terminada hasta que:

- [ ] `npm run art:check` pasa sin excepciones
- [ ] `npm test` pasa (incluye los tests de píxeles)
- [ ] `npm run smoke` produce capturas donde se ve el suelo, el jugador y el HUD
- [ ] se puede entrar, pelear, guardar y salir sin tocar el menú de depuración
- [ ] la zona se completa en 8–15 minutos sin bloqueos
- [ ] todos los aportes externos están en `CREDITS.md` con handle, canal y fecha
- [ ] no entra ni un byte de datos propietarios (`git grep` de ROMs/sprites/audio del original)

Ese último punto se puede automatizar como pre-commit; es la diferencia entre un fan project
que sobrevive y uno que recibe un DMCA.
