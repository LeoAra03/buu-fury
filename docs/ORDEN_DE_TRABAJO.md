# ORDEN DE TRABAJO COMPLETA — Buu's Fury: Motor de Arcos (GT / Super / AF / Heroes)

> **Versión de repo, corregida el 2026-12-13** según las aclaraciones del
> comité: cadena de multiplicadores de la PARTE 6.1 (añadido Ultra Ego,
> corregidos SSG/SSB/UI Presagio) y brecha de enemigos de la PARTE 6.4 anclada
> al tramo post-Kid Buu. Las aclaraciones y su aplicación quedan al final.

Documento de ejecución autónoma. Todo lo que no esté aquí debe deducirse del repositorio o medirse; nada se asume. Al final hay una cola de tareas numeradas, que es la que se ejecuta en orden.

---

## PARTE 0 — Contrato de ejecución

**0.1 Rol.** Se ejecuta sobre el repo `buu-fury.xml` (pipeline de contenido + desensamblado de referencia). Se construye un hack de cuatro arcos, un `.bps` por arco, jugable en mGBA y hardware.

_[Nota de edición 2026-12-13: el repo es `LeoAra03/buu-fury` (este repositorio);
`buu-fury.xml` es su pack de repomix. El desensamblado de referencia es
[`siruiusamory-cmyk/buusfury-disasm`](https://github.com/siruiusamory-cmyk/buusfury-disasm),
clonado en `work/buusfury-disasm`.]_

**0.2 Reglas duras.**

1. Ningún commit que no pase su gate. Gate rojo = rama parada, entrada en el registro de riesgos, se sigue con otra tarea desbloqueada.
2. Toda cifra que se afirme va a `state/` con su procedencia (`file:line` de la herramienta que la midió). Cifra sin procedencia es una hipótesis, y una hipótesis no habilita escritura.
3. Escritura de bytes solo en rangos que `freespace` reportó libres y que ningún puntero alcanza.
4. Nada de edición manual del ROM en hexadecimal sin dejar el script que la reproduce.
5. Determinismo: cero timestamps, cero rutas absolutas, cero aleatoriedad sin semilla fija en `state/seed`.
6. Prohibido `git push` a `main`. Una rama por fase, PR con el gate adjunto.
7. Si un gate no se puede correr por falta de entorno (Windows, ADS 1.2, emulador), la fase se marca `BLOCKED` y **no** se declara completada.
8. Los archivos MPL-2.0 que se modifiquen conservan cabecera y licencia. Se distribuye `.bps`, nunca el ROM.

**0.3 Criterio de "hecho".** El de la PARTE 12. Nada más cuenta como hecho. Una zona sin `bootcheck`, `playthrough` y `art:check` en verde está en progreso, no en "casi".

---

## PARTE 1 — Línea base y entorno

**1.1 ROM base única:** `Dragon Ball Z: Buu's Fury (USA)`, sha1 `f1c4b07554d2a3b1ad2f325307051e775ce68087`. Es la revisión que el desensamblado reconstruye byte a byte. Se guarda como `baserom.gba`, ignorado por git.

**1.2 Problema conocido y su resolución.** El repo trae 13 offsets verificados sobre otra revisión (`e65738e9…`). **No se mezclan.** Se toman esos 13 como *semillas de búsqueda* (los patrones de bytes son los mismos, las direcciones se desplazan) y se re-derivan todos con `romscan` sobre `f1c4b075`. `state/offsets.json` debe quedar 13/13 con `verified: true`, `sha1`, `method` y `file:line`, antes de escribir un byte de contenido. Si alguno no aparece: fase bloqueada, se reporta.

_[Nota de edición 2026-12-13: `state/offsets.json` ya declara base
`f1c4b075…`, pero la evidencia de sus 13 entradas proviene de herramientas de
comunidad y `mrsatan.mjs` aún ancla `e65738e9…`; por eso la re-derivación de A3
sigue siendo obligatoria antes de escribir contenido.]_

**1.3 Entorno.** Windows 11 con Build Tools 2022 (C++), Python 3.12 + `pytest` + `capstone`, Node 20, `grit`, ARM Developer Suite 1.2, `mgba` CLI, `mgba-sdl` con script de entrada, `VBA-M` para contraste, `flasher` para cartucho de prueba, `ipsandbits`/`flips` para `.bps`.

**1.4 Layout que se añade al repo.**

```
content/
  hub/                       nido del tiempo
  arcs/gt|super|af|heroes/   zones/ enemies/ bosses/ items/ cutscenes/ music/
  strings/es.json            todo el texto, por clave
  actors/<id>/               sheet.png, poses.json, palettes.json, anchors.json
state/                       offsets, freespace, riesgos, cobertura, seed
tools/                       las herramientas de la PARTE 3
docs/                        este documento + ADRs
work/                        artefactos, ignorado
```

**1.5 Orden de lectura para el agente.** PARTE 2 (límites) → PARTE 3 (herramientas) → PARTE 4 (expansión) → PARTE 5 (esquemas) → PARTE 6 (sistemas) → PARTE 7 (contenido) → PARTE 11 (QA). No se escribe contenido antes de la PARTE 4 en verde.

---

## PARTE 2 — Hechos del motor y límites

Todo lo de esta parte es **restricción**, no sugerencia. Su incumplimiento es la causa número uno de crash y de "se siente ajeno".

| Hecho | Valor | Consecuencia |
|---|---|---|
| Pantalla | 240×160, 4bpp | Nada se diseña fuera de marco |
| Colores por actor | 15 (+ transparente) | Paleta única por actor, merge obligatorio al insertar |
| OAM | 128 totales, **32 por scanline** | Presupuesto por actor: ≤14 piezas; medido por línea, no por total |
| VRAM | 96 KiB | Techo por zona: 62 KiB de tiles + 16 KiB de mapas |
| RAM | 288 KiB EWRAM / 32 KiB IWRAM | Sin alloc dinámico nuevo; bancos estáticos |
| Compresión | `webfoot_lz` (propietaria) | Todo asset insertado se re-comprime; el tamaño en ROM ≠ tamaño en VRAM |
| VM de guiones | 31 opcodes, `0x01`–`0x1F`; dos call banks de 283 | Opcodes de cámara/actor: **hipótesis hasta verificar** (T19) |
| Expansión | `0x0F` en cabecera + relleno exacto hasta 32 MiB | Invalida toda `add rX, base, #imm24` |
| Canarios | `0x09000000`, `0x09800000`, `0x09F00000` | Si los tres fallan, se vuelve a 8 MiB |
| Tabla BGM | `0x3BB78C`, 53 × 20 B | Extenderla obliga a repuntar `PlayBGM` **y su cota** |
| Instrumentos | `0x36D18C`, 79 × 12 B | Índice fuera de rango = silencio o basura |
| Notas | `0x7B6724`, temperamento igual, nota 60 = `0x4000` | Nota válida 12–111 |
| Samples | PCM 8 bits con signo; 26 one-shot, 66 loop, 9 ping-pong | Loop mal marcado = clic audible |
| Mezcla | 15.978 Hz, 8 canales melódicos (máx. visto 13) | Presupuesto de canales por cue |
| Tempo / speed | 65–140 / 3–6 | Fuera de rango suena a juguete |
| Guardado | 1 bit por evento, checksum propio | Presupuesto de flags cerrado: 512 bits |
| Fuente | ASCII sin acentos | Añadir `áéíóúÁÉÍÓÚñÑü¿¡` antes de cualquier texto |

**2.1 Regla de oro del arte.** Ningún sprite se dibuja "a mano libre". Todo actor nuevo se deriva de un **donante** existente por relleno de pose y cambio de paleta. Si un actor nuevo tiene menos del 70 % de su silueta en común con su donante, se rechaza y se rebusca donante.

---

## PARTE 3 — Especificación de herramientas

Todas: Node ESM, `--help`, salida JSON a `state/`, exit code ≠ 0 en fallo, deterministas. Sin dependencias que no estén ya en el repo.

**T1 `expand.mjs`** — `--in --out --mib 32`. Aplica `0x0F` en `0x080001BC`, rellena a 32 MiB con `0xFF`, reescribe checksum de cabecera, corre `canary --self-test` y falla si algún canario revienta. Acepta `--mib 8` como camino de repliegue.

**T2 `canary.mjs`** — `--rom --self-test`. Tres sondas en `0x09000000`, `0x09800000`, `0x09F00000`: escribe patrón, salta con `add`/`ldr`, verifica lectura, y ejecuta una sonda de `bl` a 24 bits. Reporta por sonda `PASS|FAIL` con la instrucción que falló. **Cualquier FAIL bloquea la expansión de esa dirección.**

**T3 `freespace.mjs`** — `--rom --min 4096 --report state/freespace.json`. Mapea todo byte referenciado por `ldr`/puntero literal/entrada de tabla, marca el resto como libre, y emite corridas con inicio, fin, tamaño y **referencias entrantes = 0**. Sin este reporte no se escribe.

**T4 `sprite-insert.mjs`** — `--sheet --actor --pose --anchor --oam-budget 14`. Cuantiza a 15 colores con merge de paleta, exige ancla declarada, cuenta piezas OAM por scanline y falla si supera presupuesto, comprime, inserta, actualiza tabla de sprites y OAM. Emite `state/oam/<actor>.json` con el peor caso por línea.

**T5 `script-compile.mjs`** — `--src --out --bank`. Texto → bytecode de la VM. **Criterio de aceptación: los 283 × 2 call banks compilan y re-desensamblan idénticos.** Hasta que eso pase, la tabla de opcodes es hipótesis y ninguna cinemática se da por buena.

**T6 `text-insert.mjs`** — `--rom --src strings/es.json --font-patch`. Parchea los 16 glifos faltantes en la fuente, y codifica con tabla explícita. Rechaza caracteres fuera de tabla con nombre de clave. **Gate: round-trip sobre 200 cadenas que incluyan los 16 glifos y los 3 límites de ancho de línea.**

**T7 `webfoot-compile.mjs`** — `--song song.json --out bin/ --insert`. Emite patrones, lista de orden con `0xFF`, y entrada de 20 B; relocaliza la tabla BGM a espacio libre, la extiende, repunta `PlayBGM` **y su comparación de cota**. Valida: canales ≤8, notas 12–111, instrumentos <79, tempo 65–140, speed 3–6. **Gate: render propio contra mGBA, similitud coseno de croma ≥0,99** (mismo umbral que la herramienta de referencia). Fallback documentado: si un cue no llega a 0,99, se reescribe con menos canales y sin efectos 7/8.

**T8 `map-compile.mjs`** — `--zone zone.json --out`. Compila colisión, capas, spawns, waypoints y triggers; valida conectividad (todo warp tiene llegada), que ningún spawn caiga en sólido, y techo de VRAM. Emite mapa de calor de OAM por pantalla.

**T9 `bootcheck.mjs`** — 900 frames en mGBA headless, aborta en PC fuera de `0x08000000–0x09FFFFFF`, en vector IRQ corrupto, o en watchdog.

**T10 `playthrough.mjs`** — inyecta una secuencia de entradas por zona, recorre el camino crítico, guarda savestate cada 60 s, valida que el objetivo de la zona se alcance.

**T11 `fuzz.mjs`** — 10 000 frames de entradas pseudoaleatorias con semilla fija; asserts de OAM >128, VRAM >96 KiB, escritura fuera de EWRAM, y PC inválido.

**T12 `art-check.mjs`** — valida 15 colores, anclas, presupuesto OAM y que cada actor nuevo tenga donante declarado con ≥70 % de silueta común.

---

## PARTE 4 — Expansión y asignación de espacio

**4.1** `expand --mib 32` → `canary --self-test` con 3/3 PASS → `freespace --min 4096`. Si falla un canario, se reasigna a 8 MiB y el arco Heroes baja a 4 zonas (ver riesgo R3).

**4.2 Mapa de regiones (32 MiB).** Nada se asigna sin entrada aquí y sin actualizar `state/regions.json`.

| Rango | Uso |
|---|---|
| `0x08800000–0x0887FFFF` | Canarios y sondas |
| `0x08880000–0x08FFFFFF` | Sprites nuevos y edits |
| `0x09000000–0x093FFFFF` | Mapas y colisión |
| `0x09400000–0x095FFFFF` | Guiones y cinemáticas |
| `0x09600000–0x097FFFFF` | Texto |
| `0x09800000–0x099FFFFF` | Audio (patrones, instrumentos, samples) |
| `0x09A00000–0x09AFFFFF` | Tablas repuntadas (BGM, sprites, waypoints, arcos) |
| `0x09B00000–0x09EFFFFF` | Reserva por arco (1 MiB cada uno) |
| `0x09F00000–0x09FFFFFF` | Sondas finales y guardia |

**4.3 Protocolo `imm24`.** Por cada `add rX, base, #imm` o `ldr` con offset > 24 bits detectado: convertir a `movw/movt` o a carga desde pool literal, y dejar la instrucción original en comentario. Todo cambio va con test de `bootcheck` inmediato y entrada en `state/imm24.json`.

---

## PARTE 5 — Esquemas de contenido

Campos obligatorios; el compilador rechaza lo que falte.

```json
// zone
{ "id":"gt-04","name":"Arena de Don Kee","size":[32,28],"arc":"gt",
  "music":"gt_arena","ambient":"polvo","entry_waypoints":["gt-03b"],
  "exits":["gt-05"],"enemies":[{"id":"imecka_bruto","count":4,"spawns":[...]}],
  "boss":"ledgic","cutscenes":["gt_c04_in","gt_c05_out"],
  "items":["guante_ledgic"],"vr_kib":58,"oam_peak":29 }

// enemy
{ "id":"imecka_bruto","hp":420,"atk":38,"def":22,"xp":70,"zenny":35,
  "windup":0.55,"kb_resist":0.3,"attacks":["swing","charge"],
  "drops":[{"item":"capsula_ki","p":0.18}],"donor":"retail_mercenary","oam":9 }

// boss
{ "id":"ledgic","phases":[{"hp":0.6,"patterns":["carga","rafaga3"]},
  {"hp":0.4,"patterns":["barrido","carga","rafaga3"]}],
  "telegraph_min":0.6,"oam_cap":14,"arena":"gt-04","cutscene_in":"gt_c04_in" }

// cutscene
{ "id":"gt_c04_in","bank":1,"beats":[{"cam":"pan_left","t":1.2},
  {"actor":"ledgic","op":"pose","pose":"guard"},{"line":"ledgic","text":"gt.ledgic.01"}] }
```

**5.1 Prohibiciones de esquema.** Enemigo sin `windup`; jefe con patrón sin telegrafía; zona con warp sin llegada; actor sin `donor`; línea de más de 3 × 36 caracteres.

---

## PARTE 6 — Trabajo de sistemas

**6.1 Transformaciones.** Se reutiliza la máquina de estados existente. Se añade una tabla de niveles; cada fila: `id`, set de sprites, multiplicador, drenaje de ki/s, flag de desbloqueo, condición de reversión.

**Cadena de poder (vinculante, corregida 2026-12-13):**
`Ultra Ego (Vegeta) = UI Dominado (Goku) > UI Presagio ≥ SSJ5 > SSB Kaio-ken > SSB > SSG > SSJ4 > SSJ3 > SSJ2 > SSJ1`

Tabla cerrada, ordenada por poder:

| Nivel | Mult. | Drenaje | Duración | Gate |
|---|---|---|---|---|
| SSJ | 1,6 | 2/s | ∞ | GT-04 |
| SSJ2 | 2,1 | 2,5/s | ∞ | Super-04 |
| SSJ3 | 2,8 | 3/s | ∞ | Super-07 |
| SSJ4 | 3,2 | 2/s, +0,4 kb | ∞ | GT-08 |
| SSG (Dios) | 3,8 | 0 | 12 s | Super-01 |
| SSB (Blue) | 4,3 | 4/s | ∞ | Super-03 |
| SSB Kaio-ken | 4,7 | 8/s | 8 s | Super-09 |
| SSJ5 | 5,0 | 3/s | ∞ | AF-02 |
| UI Presagio | 5,2 | 4/s | 10 s | Super-09 |
| UI Dominado | 6,0 | 5/s, esquiva perfecta | ∞ | Epílogo |
| Ultra Ego (Vegeta) | 6,0 | 5/s, daño recibido escala | ∞ | Epílogo |

Notas de la corrección (2026-12-13):

1. La tabla anterior (1,6 · 2,1 · 2,8 · 3,0 Dios · 3,4 Blue · 4,2 Blue KK · 3,6 SSJ4 · 3,8 UI-P · 5,0 UI-D · 4,6 SSJ5) violaba la cadena en tres puntos: SSG < SSJ4, SSB < SSJ4 y UI Presagio < SSJ5. Se renumeró para respetarla.
2. Ultra Ego (Vegeta) no existía en la tabla; entra al mismo nivel que UI Dominado.
3. Blue Kaio-ken no aparece en la cadena del comité; se sitúa entre SSJ5 y SSB por ser SSB potenciado. Si se decide otra posición, solo se mueve esa fila.
4. UI Presagio ≥ SSJ5 se juega con la duración: UI Presagio es ráfaga de 10 s por encima; SSJ5 es la forma sostenida del arco AF. Así el desbloqueo de Super-09 no deja sin uso al SSJ5 de AF-02.

Reversión automática al llegar a 0 de ki; el ki no se regenera en transformación. **Sin transformación no hay jefe de arco ganable**: cada jefe exige un nivel mínimo declarado en su esquema.

**6.2 Fusiones.** Danza (Gotenks, Gogeta SSJ4) y Pothala (Vegetto Blue) reutilizan el sistema nativo. Duración 90 s, cooldown 3 combates, stats = suma × 1,15, sprite propio derivado del donante más alto.

**6.3 Hub.** Nido del Tiempo, 3 pantallas: anillo de portales (4), pad de senzu, muñeco de entrenamiento (respec y curva de prueba), tienda, pad de guardado, Biblioteca (repetición de cinemáticas ya vistas). Se construye con el sistema de waypoints documentado. El hub no tiene combate salvo el muñeco.

**6.4 Curva de niveles.** Hub 1–9 (3 combates de tutorial), GT 10–18, Super 20–34, AF 36–50, Heroes 52–70, Epílogo 72–80. Tope 80.

Anclas de stat (`HP = 12·lvl^1,35`, `ATK = 3·lvl^1,15`, `DEF = 2·lvl^1,1`, `XP = 4·lvl^1,2`), recalibradas contra el enemigo mediano de la zona retail equivalente y ancladas arriba al enemigo mediano post-Kid Buu:

| Nivel | HP | ATK | DEF | XP |
|---|---|---|---|---|
| 10 | 269 | 42 | 25 | 63 |
| 18 | 594 | 83 | 48 | 126 |
| 34 | 1 404 | 173 | 97 | 265 |
| 50 | 2 352 | 270 | 148 | 411 |
| 70 | 3 708 | 396 | 214 | 604 |
| 80 | 4 452 | 462 | 248 | 705 |

Factor de arco sobre retail: GT 0,9 · Super 1,1 · AF 1,3 · Heroes 1,6 · Epílogo 1,8. Jefe: ×6 HP, ×1,4 ATK, 2–4 fases.

**Brecha de enemigos (vinculante, aclaración del comité 2026-12-13).** La escalada de dificultad entre enemigos —el salto de zona a zona y de arco a arco— se calibra tomando en cuenta el nivel de los enemigos del final de Buu's Fury, es decir los del tramo post-Kid Buu. Procedimiento: medir niveles y stats de esos enemigos con los extractores del desensamblado sobre `baserom.gba`, registrarlos en `state/retail-enemies.json` con procedencia `file:line` (regla 0.2.2) y escalar esa pendiente a la curva 1–80 con los factores de arco. Hasta que la medición exista, los anclas de esta sección son hipótesis y no habilitan escritura de contenido (tarea A3b).

**6.5 Guardado.** 512 flags, mapa de bits por evento en `state/flags.json`, checksum recalculado, versión de save 3. Los saves retail no migran y se avisa en el README.

---

## PARTE 7 — Contenido

**Reglas de historia para los cuatro arcos.** Tres actos por arco. Cada zona lleva un beat de historia y al menos un NPC con nombre. Ningún personaje actúa fuera de carácter (PARTE 10). El arco cierra su conflicto; el epílogo solo cose.

### ARCO GT — "El año de las Esferas de Estrella Negra"

Tema: el tiempo perdido. Goku vuelve a ser niño y no puede arreglarlo con fuerza.

Acto I: Pilaf invoca a Shenron y pide por error; Goku encoge; las esferas se dispersan; quedan 365 días (contador en HUD). Pan se cuela en la nave, Trunks pilota, Giru se une.
Acto II: Imecka, Gelbo, M-2. Myuu y su proyecto de sustituir la vida.
Acto III: Baby infecta la Tierra, SSJ4, Super 17, los Dragones.

| Zona | Tamaño | Función | Enemigos | Jefe | Objetos | Cinemáticas |
|---|---|---|---|---|---|---|
| gt-01 Puerto de Imecka | 40×30 | Llegada, mercado, primer warp | 2 tipos | — | senzu, capsula_ki | c01, c02 |
| gt-02 Desguaces | 24×40 | Vertical, combate en repisas | 4 tipos | — | chaleco_cuero | — |
| gt-03 Alcantarillas | 36×24 | Laberinto, emboscada | 3 tipos | — | mapa_imecka | c03 |
| gt-04 Arena de Don Kee | 32×28 | Jefe | 2 tipos | **Ledgic** | guante_ledgic | c04, c05 |
| gt-05 Gelbo | 30×32 | Colmena, origen de Giru | 4 tipos | — | miel_gelbo | c06 |
| gt-06 M-2 | 38×30 | Fábrica, tres pisos | 5 tipos | **Rilldo** | nucleo_metal | c07, c08 |
| gt-07 Culto Luud | 28×26 | Secta, arena ritual | 3 tipos | **Luud** | sello_luud | c09 |
| gt-08 Tierra-Baby | 40×32 | Ciudad tomada | 5 tipos | **Baby Vegeta** | cola_saiyan | c10, c11 |
| gt-09 Super 17 | 30×30 | Ciudad en ruinas, jefe | 3 tipos | **Super 17** | — | c12 |
| gt-10 Dragones | 44×34 | Siete nichos, Omega | 6 tipos | **Omega Shenron** | esfera_4 | c13, c14 |

**Enemigos (14):** matón_de_puerto, cobrador, buitre_de_desguace, chatarra_viva, saqueador, rata_de_alcantarilla, guardia_de_don_kee, toro_de_arena, larva_de_gelbo, obrero_m2, dron_rilldo, monje_de_luud, infectado_baby, dragon_menor.

**Jefes y sus patrones:** Ledgic (carga, ráfaga de 3, barrido) · Rilldo (puñetazo_metal, lanzamiento, fase 2 escudo que exige romper con SSJ) · Luud (pisotón, láser, invocación de monjes) · Baby Vegeta (robo de ki, ráfaga, fase 2 control de Pan) · Super 17 (absorbe ki a distancia: obliga a melee, contraataque de 0,4 s) · Omega Shenron (4 fases, un elemento por fase, inmunidad rotativa).

**Desbloqueos:** SSJ4 en gt-08 tras vencer al Gran Mono Dorado (pelea de 3 fases en la que se pierde el control 8 s cada 20 s). Gogeta SSJ4 invocable en gt-10.

### ARCO SUPER — "Dioses, mortales y el Torneo del Poder"

Tema: techo propio. Goku busca rival y descubre que el universo tiene límite.

Acto I: Beerus; ritual SSJ Dios; entrenamiento de Whis; Golden Freeza y su talón de Aquiles de resistencia.
Acto II: Torneo U6; Hit y su salto temporal.
Acto III: Goku Black, Zamasu, el Torneo del Poder, Jiren, UI.

| Zona | Tamaño | Función | Jefe | Objetos | Cinemáticas |
|---|---|---|---|---|---|
| sp-01 Colina de Beerus | 34×28 | Llegada, pelea perdible | **Beerus** | pudin | c01, c02 |
| sp-02 Sala de Whis | 30×30 | Entrenamiento, gravedad | — | báculo | c03 |
| sp-03 Ciudad del Norte | 38×30 | Freeza dorado, destrucción | **Golden Freeza** | armadura_whis | c04, c05 |
| sp-04 Torneo U6 | 40×28 | Combates 1v1 encadenados | **Hit** | — | c06 |
| sp-05 Ciudad Futura | 36×32 | Ruinas, resistencia | **Goku Black** | espada_trunks | c07 |
| sp-06 Templo de Zamasu | 28×28 | Fase fusión | **Zamasu Fundido** | pendiente_kai | c08, c09 |
| sp-07 Arena del ToP | 46×34 | Guantelete de 8 rivales | **Jiren** | — | c10, c11 |
| sp-08 Foso de Jiren | 30×30 | Jefe final, UI | **Jiren (desatado)** | — | c12, c13 |

Enemigos (16): feligrés_de_beerus, guerrero_u6, frost_soldado, cabba_amistoso, metal_cooler_menor, black_clon, resistencia_futura, kaioshin_caido, luchador_u2, namekiano_u6, kefla_eco, dyspo_eco, toppo_eco, anilaza_eco, ribrianne_eco, pride_trooper.

Reglas de jefe: Beerus se pierde por guion y no consume objetos. Golden Freeza pierde DEF un 4 % por segundo tras 40 s. Hit: ventana de esquiva de 0,35 s tras cada salto. Jiren: solo dañable en las 2 s posteriores a su ráfaga; con UI se abre a 4 s.

### ARCO AF — "El quinto nivel"

Tema: herencia. Un hijo que Goku no crió.

Acto I: Xicor cae sobre el Reino de los Kaioshin; Goku entrena en el Otro Mundo; tres pruebas (velocidad, resistencia, control).
Acto II: laboratorio de Zaiko; clones imperfectos; el costo de ganar rápido.
Acto III: Xicor, la Kaioshin del Oeste, el Mundo Sagrado colapsando.

| Zona | Tamaño | Función | Jefe | Objetos | Cinemáticas |
|---|---|---|---|---|---|
| af-01 Reino de los Kaioshin | 32×30 | Llegada, derrota inicial | **Xicor** | — | c01, c02 |
| af-02 Planeta del Gran Kai | 34×28 | Tres pruebas | **Gran Kai** | banda_kaio | c03 |
| af-03 Laboratorio Zaiko | 30×30 | Bioingeniería | **Zaiko** | aguja_bio | c04 |
| af-04 Cámaras de clones | 36×28 | Horda, límite de tiempo | — | tanque_nutriente | c05 |
| af-05 Meseta de Xicor | 32×32 | Jefe medio | **Xicor II** | — | c06 |
| af-06 Mundo Sagrado en ruinas | 40×32 | Plataformas que caen | **Kaioshin del Oeste** | pendiente_kaioshin | c07, c08 |
| af-07 Grieta del Mundo | 28×28 | Final, 5 fases | **Xicor final** | — | c09, c10 |

Enemigos (14): espectro_kai, centinela_sagrado, bio_soldado, clon_goku, clon_vegeta, clon_gohan, clon_trunks, enzima, guardián_de_zaiko, larva_bio, kaioshin_poseído, guardia_del_oeste, esquirla_de_mundo, heraldo_de_xicor.

**SSJ5** en af-02 tras las tres pruebas: el sprite usa el donante de SSJ3 más cola y pelo claro; el aura es un efecto nuevo de 3 frames. Xicor final: 5 fases con cambio de arena por fase (la plataforma se rompe y hay que reposicionarse).

### ARCO HEROES — "Patrulla del Tiempo"

Tema: deuda. Corregir el pasado cobra intereses.

Acto I: Conton City; reclutamiento; primera grieta; Planeta Prisión.
Acto II: Reino Demoníaco; Towa, Mira, Dabura, las Esferas Oscuras.
Acto III: el experimento de Fu, Mechikabura absorbiendo tiempo.

| Zona | Tamaño | Función | Jefe | Objetos | Cinemáticas |
|---|---|---|---|---|---|
| hr-01 Conton City | 40×30 | Hub secundario, encargos | — | placa_patrulla | c01 |
| hr-02 Primera grieta | 30×28 | Tutorial de distorsión | **Mira** | — | c02, c03 |
| hr-03 Planeta Prisión | 38×32 | Arena circular | **Cumber** | grillete | c04 |
| hr-04 Reino Demoníaco | 34×30 | Puertas, trampas | **Dabura** | sello_demonio | c05 |
| hr-05 Laboratorio de Towa | 30×28 | Jefe doble | **Towa y Mira** | esfera_oscura | c06, c07 |
| hr-06 Experimento de Fu | 32×30 | Reloj de arena, límite | **Fu** | engranaje_tiempo | c08 |
| hr-07 Trono de Mechikabura | 30×32 | Final, absorción de tiempo | **Mechikabura** | — | c09, c10 |

Enemigos (16): patrullero_corrupto, espectro_de_grieta, preso_1, preso_2, saiyan_oscuro, guardia_demonio, sabueso_towa, sombra_de_mira, cultista_demonio, engendro_de_fu, relojero, esquirla_temporal, caballero_oscuro, heraldo_de_mechikabura, devorador_de_edad, eco_de_towa.

Mecánica de arco: cada 25 s en hr-04 a hr-07 el escenario "envejece" (paleta + velocidad de enemigos +25 %) hasta que se rompe un reloj de la zona. Mechikabura: 3 fases; en fase 3 el HUD muestra el tiempo restante y si llega a cero se pierde.

### EPÍLOGO — Grieta del Tiempo
3 zonas, 80 niveles, UI Dominado, cierre con los cuatro portales sellados. Sin jefe nuevo: guantelete de los cuatro jefes finales con stats de epílogo.

---

## PARTE 8 — Arte

**8.1 Donantes obligatorios.** Goku base/SSJ/SSJ3, Vegeta, Gohan, Piccolo, Trunks, Goten y los fusions ya existen. Asignación:

| Actor nuevo | Donante | Nota |
|---|---|---|
| Pan | Goten | Altura y complexión; relleno de pelo |
| Giru | ninguno | 9 piezas, sin poses de combate |
| SSJ4 Goku | Goku SSJ3 | Cola y pelo; paleta roja |
| SSJ5 Goku | Goku SSJ3 | Pelo claro, aura de 3 frames |
| Xicor | Goku base + pelo Kaioshin | Silueta 82 % |
| Zaiko | Goku SSJ + Gohan | Cicatrices y brazo |
| Baby Vegeta | Vegeta | Paleta y marcas |
| Rilldo / Luud / Super 17 / Omega | Vegeta, Piccolo, Trunks, Goku SSJ3 | Volumen + piezas |
| Beerus / Whis / Hit / Jiren / Freeza dorado | Piccolo, Whis←Trunks, Hit←Piccolo, Jiren←Gohan, Freeza←Freeza retail | Paletas propias |
| Cumber / Towa / Mira / Fu / Mechikabura | Broly-like←Goku SSJ3, Towa←Pan, Mira←Piccolo, Fu←Goten, Mechi←Piccolo | — |

**8.2 Presupuesto.** ≤14 piezas OAM por actor; peor caso por scanline registrado; ningún frame con más de 3 actores en la misma línea horizontal. Si se pasa: se reduce a 12 piezas o se separa la formación.

**8.3 Estilo.** Contorno de 1 px, 3 tonos de sombra por material, luz desde arriba-izquierda, misma densidad de detalle que el retail. El retrato de diálogo reutiliza el formato existente y se deriva del mismo donante.

---

## PARTE 9 — Música

**9.1** Se usa `webfoot-compile`. Cada cue: ≤8 canales, tempo y speed en rango, instrumentos del banco existente (79), samples nuevos solo si el banco se queda corto, y en ese caso se añaden con loop correcto (ping-pong donde corresponda).

**9.2 Cue sheet (12 por arco; el resto son reprisas con tempo −10 % o pan invertido).**

GT: `gt_puerto` 104/4 · `gt_desguace` 118/3 · `gt_alcantarilla` 92/5 · `gt_arena` 132/4 · `gt_huida` 140/3 · `gt_gelbo` 88/4 · `gt_m2` 126/4 · `gt_culto` 76/6 · `gt_baby` 134/4 · `gt_ciudad_ruinas` 110/4 · `gt_dragon` 138/3 · `gt_victoria` 126/4.

Super: `sp_colina` 100/4 · `sp_whis` 84/5 · `sp_ciudad` 122/3 · `sp_torneo` 130/4 · `sp_futuro` 96/4 · `sp_zamasu` 128/3 · `sp_top` 136/3 · `sp_jiren` 140/3 · `sp_ui` 118/4 · `sp_derrota` 78/6.

AF: `af_kaioshin` 94/4 · `af_prueba` 124/3 · `af_lab` 112/4 · `af_clones` 132/3 · `af_xicor` 138/3 · `af_ruinas` 86/5 · `af_final` 140/2 · `af_quinto` 108/4.

Heroes: `hr_contón` 102/4 · `hr_grieta` 120/3 · `hr_prision` 134/3 · `hr_demonio` 98/5 · `hr_towa` 128/3 · `hr_fu` 136/3 · `hr_mechi` 140/2 · `hr_epilogo` 90/5.

Hub: `hub_nido` 72/6 · `hub_biblioteca` 66/6.

**9.3 Reglas.** Victoria y derrota son cues de 8 compases. El jefe cambia de tema en la fase 2. Nada de silencio en zona de combate. Reprisa distinta por arco para el mismo concepto, para que los arcos no suenen iguales.

---

## PARTE 10 — Texto

**10.1** Español neutro de LatAm, sin voseo ni modismos regionales. Registro del anime doblado: frases cortas, apodos canónicos (Kakarotto, abuelo, insecto). **Nunca** se traduce un nombre propio.

**10.2 Voz por personaje.** Goku: entusiasta, olvida nombres, pregunta por comida. Vegeta: seco, orgulloso, jamás admite miedo. Piccolo: instrucciones, sin adornos. Gohan: preciso, incómodo con la violencia. Pan: impulsiva, reta a todos. Trunks: formal, culpa. Beerus: caprichoso, se distrae con comida. Whis: cortés y letal. Freeza: cortesía de gerente. Xicor: reclamo, no amenaza. Baby: rencor histórico. Omega: desprecio. Towa: condescendencia. Mechikabura: calma de cosa vieja.

**10.3 Límites.** 3 líneas × 36 caracteres por caja. Un beat de diálogo no supera 5 líneas encadenadas. Los términos dudosos van al glosario de `strings/es.json` y no se improvisan dos veces.

---

## PARTE 11 — QA y clases de crash

**11.1 Por zona (bloqueante):** `bootcheck` 900 f · `playthrough` · `fuzz` 10 000 f · `art-check` · conteo OAM · VRAM ≤96 KiB · conectividad de warps.

**11.2 Por arco:** `gate` en verde · 4 h de partida continua sin crash · los 4 jefes ganables y perdibles · todos los desbloqueos disparan · 0 strings fuera de tabla · revisión de las 16 clases de crash:

`imm24` mal parcheado · OAM >128 · OAM >32 por línea · VRAM >96 KiB · puntero a byte comprimido · warp sin llegada · spawn en sólido · flag sin bit reservado · checksum de save · índice de instrumento >78 · nota fuera de 12–111 · loop de sample mal marcado · opcode desconocido · retorno de call bank fuera de rango · apilar sin restaurar en IRQ · lectura de tabla BGM fuera de cota.

**11.3 Humano.** 5 testers por arco, planilla de telemetría, reporte con savestate + frame + zona. Un tester que no es del equipo de desarrollo por cada 10 h jugadas.

**11.4 Emuladores.** mGBA (principal), VBA-M (contraste), hardware en flashcart antes de publicar cada arco.

---

## PARTE 12 — Definición de hecho y entrega

Un arco está hecho cuando: sus 7–10 zonas y sus jefes están en verde en 11.1, la PARTE 11.2 está completa, los 5 testers firmaron, el texto está 100 % en español y sin glifos faltantes, el cue sheet está insertado y suena, y existe `.bps` con CRC de origen y destino contra `f1c4b075`.

Entrega: `gt.bps`, `super.bps`, `af.bps`, `heroes.bps`, `master.bps` (los cuatro), `README.md` con orden recomendado, `CREDITS.md`, `CHANGELOG.md`. Sin ROM.

---

## PARTE 13 — Riesgos

| ID | Riesgo | Prob. | Plan |
|---|---|---|---|
| R1 | Canarios fallan | Media | `expand --mib 8`; recortar a 2 arcos + epílogo; el resto como parches separados incompatibles entre sí |
| R2 | Opcodes de cámara no se identifican | Media | Cinemáticas a 2 opcodes (diálogo + pose) y cámara fija |
| R3 | Compilador de audio no llega a 0,99 | Media | Quedan 6 temas retail reutilizados por arco + 4 nuevos |
| R4 | OAM por línea revienta | Alta | Máx. 3 actores por línea; enemigos de 12 piezas; separar oleadas |
| R5 | VRAM por zona revienta | Media | Tileset compartido por arco; 3 variantes de paleta |
| R6 | ADS 1.2 no disponible | Baja | Solo pipeline de parches; sin cambios de código, solo datos |
| R7 | Curva de niveles desbalanceada | Alta | `state/balance.csv` recalibrado cada 10 h de test humano y anclado a `state/retail-enemies.json` (A3b) |
| R8 | Sprites "ajenos" | Media | Donante obligatorio + revisión de 3 personas + rechazo por silueta <70 % |
| R9 | ROM efímeras: `romhack/roms/` no persiste entre sesiones y las derivaciones las necesitan | Alta | `roms.sha1` versionado en la raíz (contrato de hashes); derivaciones reproducidas por script (`romscan.mjs --confirm` + `state/a3-confirmations.json`); el usuario re-sube a `romhack/roms/` (o commit efímero en el branch, fuera del historial final) |

---

## PARTE 14 — Cola de tareas

**Fase A — Base (bloquea todo)**
A1 clonar y construir el desensamblado · A2 verificar sha1 y `gate.py` en verde · A3 `romscan` y re-derivar los 13 offsets · **A3b medir niveles y stats de los enemigos post-Kid Buu → `state/retail-enemies.json` con procedencia `file:line` (ancla de la brecha de 6.4)** · A4 `expand` 32 MiB · A5 `canary` 3/3 · A6 `freespace` · A7 `state/regions.json` · A8 `bootcheck` sobre ROM expandida sin contenido.

**Fase B — Herramientas (bloquea contenido)**
B1 `freespace` con reporte de referencias · B2 `script-compile` + opcodes verificados en 40 blobs · B3 `text-insert` + 16 glifos + round-trip 200 cadenas · B4 `webfoot-compile` + gate 0,99 en 3 cues de prueba · B5 `sprite-insert` con conteo OAM · B6 `map-compile` · B7 `bootcheck`/`playthrough`/`fuzz`/`art-check` automatizados en CI local.

**Fase C — Sistemas**
C1 tabla de transformaciones · C2 fusiones · C3 hub y waypoints · C4 flags de guardado y versión · C5 curva y anclas · C6 HUD (barra de jefe, contador de días, reloj de Heroes).

**Fase D — Contenido, en orden GT → Super → AF → Heroes → Epílogo**
Por zona: D-x1 mapa y colisión · D-x2 enemigos · D-x3 objetos · D-x4 cinemáticas · D-x5 música · D-x6 texto · D-x7 los cinco gates.
Por arco: D-y1 jefe y fases · D-y2 desbloqueo de transformación · D-y3 test humano · D-y4 `.bps`.

**Fase E — Cierre**
E1 epílogo · E2 `master.bps` · E3 README, créditos, changelog · E4 prueba en hardware · E5 publicación.

---

## Aclaraciones vinculantes del comité (2026-12-13)

> "los multiplicadores deben respetar lo siguiente, corrigeme si me equivoque
> ULTRAEGO (VEGETA) = UI DOMINADO (GOKU) > UI PRESAGIO >= SSJ5 > SSB > SSG >
> SSJ4 > SSJ3 > SSJ2 > SSJ1"
>
> "La brecha de los enemigos debe escalar tomando en cuenta el nivel de los
> enemigos del final de buu fury es decir post kid buu."

Aplicación:

1. **Multiplicadores.** La cadena es consistente; el error estaba en la tabla de
   la PARTE 6.1, que la violaba en tres puntos (SSG < SSJ4, SSB < SSJ4,
   UI Presagio < SSJ5) y no incluía Ultra Ego. Corregida y renumerada (notas de
   6.1). Único punto abierto: la posición de Blue Kaio-ken, ausente de la
   cadena, colocada entre SSJ5 y SSB.
2. **Brecha de enemigos.** Añadida como regla vinculante en 6.4 y como tarea de
   medición A3b en la cola. Los números concretos quedan pendientes de medición:
   sin `file:line` en `state/` no habilitan escritura (0.2.2).

---

**Nota final para el ejecutor.** Si algo de este documento choca con lo medido, gana lo medido y se actualiza el documento con la evidencia. Lo que no se puede permitir es un arco "casi terminado": fans de la saga perdonan una curva floja, no perdonan un crash en la cinemática del SSJ4.
