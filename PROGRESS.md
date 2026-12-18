# PROGRESS.md — 36 zonas del alcance (estado por zona)

Estados de zona: `pendiente` · `en curso` · `gate verde` · `publicada`.
Regla: no se publica un arco sin gates de zona, matriz de las 16 clases de crash
y cinco testers humanos; el hito además requiere su `.bps`.

## Estado por hito

| hito | alcance | estado |
| --- | --- | --- |
| A3 | re-derivación de 13 offsets sobre f1c4b075; 3 confirmaciones por offset; re-anclaje de mrsatan; 0 saltos | bloqueado: falta ROM fuente e65738e9… |
| A3b | balance retail medido (tres últimas zonas y factores §6.4) | pendiente; no iniciar antes de A3 verde |
| B1 | freespace con mapa de referencias | pendiente |
| B2 | script-compile, opcodes y 283 × 2 call banks | pendiente |
| B3 | text-insert, glifos y round-trip | pendiente |
| B4 | webfoot-compile y bootcheck 900/900 con asserts por frame | pendiente; boot actual = 858/900 |
| B5 | sprite-insert y conteo OAM | pendiente |
| B6 | map-compile y conectividad | pendiente |
| M1 | hub (3 pantallas) + gt-01 jugable de punta a punta y warp ida/vuelta | pendiente |
| M2 | GT-I: gt-02..gt-04, Ledgic, Pan, SSJ4 como primer arte | pendiente |
| M3 | GT-II: gt-05..gt-07, Rilldo, Luud | pendiente |
| M4 | GT-III: gt-08..gt-10, Baby Vegeta, Super 17, Omega, SSJ4/Gogeta SSJ4, `gt.bps` | pendiente |
| M5 | Super-I: sp-01..sp-03, Dios/Blue | pendiente |
| M6 | Super-II: sp-04..sp-06, Zamasu Fundido, Vegetto Blue | pendiente |
| M7 | Super-III: sp-07..sp-08, ToP, Jiren, UI, `super.bps` | pendiente |
| M8 | AF: af-01..af-07, SSJ5, Xicor, `af.bps` | pendiente |
| M9 | Heroes-I/II: hr-01..hr-05, Cumber, Dabura, Towa y Mira | pendiente |
| M10 | Heroes-III: hr-06..hr-07, Fu, Mechikabura, `heroes.bps` | pendiente |
| M11 | epílogo, balance pass de 80 niveles y QA de cuatro arcos | pendiente |
| M12 | publicación, `master.bps`, docs, hardware y cuatro arcos de principio a fin | pendiente |

**Conteo actual:** 0/36 zonas en curso · 0/36 con gate verde · 0/36 publicadas.
Ningún arco está declarado publicado.

## Estado por zona (36)

| # | zona | hito | estado |
| --- | --- | --- | --- |
| 1 | hub pantalla 1 — Nido del Tiempo | M1 | pendiente |
| 2 | hub pantalla 2 — Nido del Tiempo | M1 | pendiente |
| 3 | hub pantalla 3 — Nido del Tiempo | M1 | pendiente |
| 4 | gt-01 — Puerto de Imecka | M1 | pendiente |
| 5 | gt-02 — Desguaces | M2 | pendiente |
| 6 | gt-03 — Alcantarillas | M2 | pendiente |
| 7 | gt-04 — Arena de Don Kee / Ledgic | M2 | pendiente |
| 8 | gt-05 — Gelbo | M3 | pendiente |
| 9 | gt-06 — M-2 / Rilldo | M3 | pendiente |
| 10 | gt-07 — Culto Luud | M3 | pendiente |
| 11 | gt-08 — Baby Vegeta | M4 | pendiente |
| 12 | gt-09 — Super 17 | M4 | pendiente |
| 13 | gt-10 — Omega Shenron | M4 | pendiente |
| 14 | sp-01 — Beerus | M5 | pendiente |
| 15 | sp-02 — Whis | M5 | pendiente |
| 16 | sp-03 — Golden Freeza | M5 | pendiente |
| 17 | sp-04 — Hit | M6 | pendiente |
| 18 | sp-05 — Ciudad Futura | M6 | pendiente |
| 19 | sp-06 — Zamasu Fundido | M6 | pendiente |
| 20 | sp-07 — Torneo del Poder | M7 | pendiente |
| 21 | sp-08 — Jiren | M7 | pendiente |
| 22 | af-01 — Xicor | M8 | pendiente |
| 23 | af-02 — Pruebas | M8 | pendiente |
| 24 | af-03 — Zaiko | M8 | pendiente |
| 25 | af-04 — Clones | M8 | pendiente |
| 26 | af-05 — Xicor II | M8 | pendiente |
| 27 | af-06 — Kaioshin del Oeste | M8 | pendiente |
| 28 | af-07 — Xicor final | M8 | pendiente |
| 29 | hr-01 — Conton | M9 | pendiente |
| 30 | hr-02 — Grieta | M9 | pendiente |
| 31 | hr-03 — Cumber | M9 | pendiente |
| 32 | hr-04 — Dabura | M9 | pendiente |
| 33 | hr-05 — Towa y Mira | M9 | pendiente |
| 34 | hr-06 — Fu | M10 | pendiente |
| 35 | hr-07 — Mechikabura | M10 | pendiente |
| 36 | Epílogo — 3 pantallas + guantelete final | M11 | pendiente |

## Conteo de personajes y contenido (contrato)

- Jugables 10/10: Goku, Vegeta, Gohan, Piccolo, Trunks, Goten, Pan, Uub, Beat,
  Note; más 4 fusiones: Gotenks, Vegetto, Gogeta SSJ4, Gogeta Blue.
- Transformaciones 10/10 definidas; jefes 24; enemigos 60; cinemáticas 50;
  objetos 24; cues 48. El conteo contractual no significa que estén producidos.
- Ningún contenido de arco está gate verde o publicado. El hub/gt-01 no ha
  empezado: espera A3 → A3b → B1..B6.
