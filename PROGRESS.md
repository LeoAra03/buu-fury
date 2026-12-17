# PROGRESS.md — 36 zonas del alcance (estado por zona)

Estados: `pendiente` · `en curso` · `gate verde` · `publicada`.
Regla: un hito no cierra sin gates de zona verdes + `.bps` + `KNOWN_ISSUES.md` al día.

## Estado por hito

| hito | alcance | estado |
| --- | --- | --- |
| A3 | re-derivación 13 offsets sobre f1c4b075, 0 saltos | en curso (ROM ausente) |
| A3b | balance retail medido (balance_retail.csv) | pendiente |
| B1..B6 | correcciones de andamio (4 = bootcheck rework) | B1, B2, B3, B5 aplicadas; B4 pendiente; B6 verificada |
| M1 | hub + gt-01 | pendiente |
| M2 | GT-I: gt-02..04, Ledgic, Pan, SSJ4 arte | pendiente |
| M3 | GT-II: gt-05..07, Rilldo, Luud | pendiente |
| M4 | GT-III: gt-08..10, Baby Vegeta, Super 17, Omega, Gogeta SSJ4, gt.bps | pendiente |
| M5 | Super-I: sp-01..03, Dios/Blue | pendiente |
| M6 | Super-II: sp-04..06, Zamasu Fundido, Vegetto Blue | pendiente |
| M7 | Super-III: sp-07..08, ToP, Jiren, UI, super.bps | pendiente |
| M8 | AF: SSJ5, Xicor, af.bps | pendiente |
| M9 | Heroes-I/II: hr-01..05 | pendiente |
| M10 | Heroes-III: hr-06..07, Fu, Mechikabura, heroes.bps | pendiente |
| M11 | epílogo + balance 80 niveles + QA | pendiente |
| M12 | publicación: master.bps + CRC + README/CREDITS/CHANGELOG + hardware | pendiente |

## Estado por zona (36)

| # | zona | hito | estado |
| --- | --- | --- | --- |
| 1 | hub pantalla 1 | M1 | en curso (andamio A3) |
| 2 | hub pantalla 2 | M1 | pendiente |
| 3 | hub pantalla 3 | M1 | pendiente |
| 4 | gt-01 | M1 | pendiente |
| 5 | gt-02 | M2 | pendiente |
| 6 | gt-03 | M2 | pendiente |
| 7 | gt-04 | M2 | pendiente |
| 8 | gt-05 | M3 | pendiente |
| 9 | gt-06 | M3 | pendiente |
| 10 | gt-07 | M3 | pendiente |
| 11 | gt-08 | M4 | pendiente |
| 12 | gt-09 | M4 | pendiente |
| 13 | gt-10 | M4 | pendiente |
| 14 | sp-01 | M5 | pendiente |
| 15 | sp-02 | M5 | pendiente |
| 16 | sp-03 | M5 | pendiente |
| 17 | sp-04 | M6 | pendiente |
| 18 | sp-05 | M6 | pendiente |
| 19 | sp-06 | M6 | pendiente |
| 20 | sp-07 | M7 | pendiente |
| 21 | sp-08 | M7 | pendiente |
| 22 | af-01 | M8 | pendiente |
| 23 | af-02 | M8 | pendiente |
| 24 | af-03 | M8 | pendiente |
| 25 | af-04 | M8 | pendiente |
| 26 | af-05 | M8 | pendiente |
| 27 | af-06 | M8 | pendiente |
| 28 | af-07 | M8 | pendiente |
| 29 | hr-01 | M9 | pendiente |
| 30 | hr-02 | M9 | pendiente |
| 31 | hr-03 | M9 | pendiente |
| 32 | hr-04 | M9 | pendiente |
| 33 | hr-05 | M9 | pendiente |
| 34 | hr-06 | M10 | pendiente |
| 35 | hr-07 | M10 | pendiente |
| 36 | epílogo (3 pantallas) | M11 | pendiente |

## Conteo de personajes y contenido (contrato)

- Jugables 10/10 definidos en schema (Goku, Vegeta, Gohan, Piccolo, Trunks,
  Goten, Pan, Uub, Beat, Note) + 4 fusiones (Gotenks, Vegetto, Gogeta SSJ4,
  Gogeta Blue) — `states` y `forms` en docs/CONTENT_SCHEMA.md y
  docs/DEFINITION_OF_DONE.md.
- Transformaciones 10/10 con cadena de multiplicadores §6.1 verificada.
- Zonas 36/36 registradas arriba · jefes 24 · enemigos 60 · cinemáticas 50 ·
  objetos 24 · cues 48 — a poblar por hito (M1 empieza con Ledgic/Pan en gt-02).
