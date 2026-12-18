# NEXT.md — A3 BLOQUEADO: 13 semillas sin evidencia en la base activa; no se reancló ningún offset.

> Agente en frío: lee este archivo entero. No toques contenido de arcos. Mantén
> el branch `arena/cfde3ab9-buu-fury` (base `77bad401ed9b1639c5b733e80a31bcdc9fd93bba`).

## Estado medido — 2026-12-17

- ROM destino correcta presente **en su ruta original**:
  `romhack/Dragon Ball Z - Buu's Fury (USA).gba`, SHA-1
  `f1c4b07554d2a3b1ad2f325307051e775ce68087`, cabecera `BG3E`.
- También están presentes, sin mover ni renombrar:
  `romhack/Dragon Ball Z - The Legacy of Goku II (USA).gba` (USA) y
  `romhack/Dragon Ball Z - The Legacy of Goku (Europe) (En,Fr,De,Es,It).gba`
  (Europa; referencia, fuera de alcance).
- **Bloqueo A3**: las 13 semillas conservan `base_sha1=e65738e9d67688309f09811a54f495523ec9aada` y `verified:false`; ninguna tiene evidencia independiente en la base activa. `state/a3-confirmations.json` registra 0/13 verificadas y 13 `BLOCKED`. El hallazgo BGM de `0x3BB78C` se guarda en `state/bgm-discovery.json` como exploración separada y no cuenta como una de esas 13 semillas. No reutilizar firmas de otra ROM ni usar ROMs sintéticas; la evidencia A3 debe derivarse de la base configurada.
- `work/buusfury-disasm/` clonado; `baserom.sha1` coincide con f1c4b075 pero falta `baserom.gba`. Solo se usa como referencia textual; metadata SHA-1 no prueba identidad de bytes y no se ejecuta su toolchain Windows aquí.
- `roms:check`: verde, 3/3 hashes. `state:check --strict`: verde. `art:check`: verde, sin fixtures.
- `npm test`: exit 0 — 103 pasaron, 0 fallaron, 2 saltados (`A3-reanchor ×2`). `disasmRefs()` limita las referencias a instrucciones de `asm/`; tests de xref de código excluyen definiciones, comentarios y documentación.
- `offsets:check`: rojo por diseño: 13/13 base_sha1 e65738e9, `verified:false`, sin confirmaciones A3.
- `npm run assert`: rojo con 2/3 problemas. La base configurada usa su ruta original y queda como única excepción; las dos ROM de referencia siguen trackeadas fuera de excepción en el commit base `77bad40`. **No borrar, mover, desindexar ni añadir ROMs al índice**; mantener el fallo visible.
- Deuda de skips detectada correctamente: `A3-reanchor ×2`.
- Boot actual: `npm run boot -- --out=/tmp/log4-a3-boot` → 858/900, 163 colores, firma de captura `cea73cf3`. No es el SHA-256 de frame ni un gate verde.

## Secuencia vinculante

`A3 → A3b → B1 → B2 → B3 → B4 → B5 → B6 → M1`.
No iniciar una fase posterior con la anterior roja. M1 es hub de 3 pantallas +
`gt-01` jugable punta a punta y warp ida/vuelta, después de B5/B6. Luego siguen
M2–M12 en el orden de `PROGRESS.md`.

## Reglas de hito y aceptación final

- No recortar ni agregar alcance. Cada hito requiere gates verdes, su `.bps`,
  delta de `KNOWN_ISSUES.md` y commit en este branch. No publicar arcos hasta
  tener sus cinco gates de zona, matriz completa de las 16 clases de crash y
  cinco firmas de testers humanos por arco.
- Aceptación final: cuatro arcos completos y probados en hardware; `master.bps`
  con CRC de origen y destino; `verify` sin skips; cero issues abiertos entre
  las 16 clases de crash; `PROGRESS.md` 36/36 `publicada`; cinco testers por arco.
- M1, después de B5/B6: hub de 3 pantallas con 4 portales, senzu, dummy, shop,
  Library y guardado; `gt-01` de punta a punta sin sprites nuevos, incluidos los
  warps de ida y vuelta. Orden de puesta en marcha: expand → canary 3/3 →
  freespace; luego map-compile → text-insert → script-compile → webfoot-compile.
  Cada herramienta se termina contra su primer asset real, no especulativamente.

### A3 — rederivación ciega sobre la base configurada (incompleto)

1. Las 13 direcciones heredadas de e65738e9 son solo semillas; mantienen
   `verified:false` y no constituyen evidencia para f1c4b075. No copiar ventanas,
   firmas ni bytes de otra ROM y no usar ROMs sintéticas como sustituto.
2. La comprobación diagnóstica actual es:

   ```bash
   node romhack/tools/romscan.mjs --confirm \
     "romhack/Dragon Ball Z - Buu's Fury (USA).gba" state/offsets.json \
     --disasm=work/buusfury-disasm
   ```

   Guarda `state/a3-confirmations.json`; con las estrategias actuales debe seguir
   en 0/13 y salir `BLOCKED` (exit 2). El BGM blind-search se conserva aparte en
   `state/bgm-discovery.json`; no pertenece a las 13 semillas.
3. Implementar y probar estrategias ciegas por tipo usando solo la base activa.
   Cada entrada requiere tres comprobaciones independientes (patrón descubierto
   en esa base, referencia entrante relevante, estructura) y un round-trip único
   de bytes; si falta estrategia, evidencia o desempate, queda `PENDING/BLOCKED`.
   No crear la firma a partir de la misma dirección candidata para fingir un
   round-trip.
4. Solo con evidencia completa: actualizar la entrada y su perfil con
   `base_sha1=f1c4b075…`, medidas y descartes. `mrsatan.mjs` sigue bloqueado al
   SHA-1 e65738e9; no reanclarlo a f1c4 ni retirar los skips sin verificar su
   comportamiento real. Gates A3: 13/13 × 3 confirmaciones y cero skips.
5. Bootcheck sigue separado: exactamente 900 frames, PC/IRQ por frame y SHA-256
   del último frame. El último resultado conocido es 858/900; `cea73cf3` es solo
   una firma perceptual. No declarar A3 verde mientras estos gates estén rojos.
   La secuencia coloca B4 después de A3b; resolver sin reordenar hitos o pedir
   decisión explícita. D2 no es aceptación vigente.

### Después de A3

- **A3b**: medir las últimas tres zonas retail (mediana HP/ATK/DEF/XP, windup por
  ataque, conteo OAM por actor, tasa de drop), con procedencia en
  `state/balance_retail.csv`; derivar §6.4 de esas medidas. Antes de cerrar,
  resolver/documentar la discrepancia entre ese artifact y `state/retail-enemies.json`,
  fuente de `docs/ORDEN_DE_TRABAJO.md` (registrar `file:line`; no elegir en silencio).
- **B1..B6** en orden: freespace → script-compile → text-insert →
  webfoot-compile → sprite-insert → map-compile. Cada herramienta se termina
  solo al necesitarla para su primer asset real.
- No empezar M1 hasta B5/B6 verdes. No crear `.bps` sin cerrar el hito y no
  declarar un arco publicado antes de sus cinco gates, 16 clases de crash y cinco
  firmas humanas.

## Bloqueos que requieren resolución

1. Las estrategias ciegas para las 13 semillas aún no están completas. Derivar
   solo desde la base configurada; no descargar ni reutilizar firmas de otra ROM.
2. `assert` no puede pasar con tres `.gba` históricos trackeados fuera de la
   excepción y la copia configurada de la base sin versionar. Conservar las copias
   sin borrar/mover y no añadir ROMs al índice; una decisión distinta corresponde
   al usuario. `*.gba` protege archivos nuevos, no desindexa los existentes.
3. Bootcheck 858/900 y falta de PC/IRQ/hash SHA-256 final; B4 aún no está verde.

No hay `.bps` ni hito cerrado en este estado. `KNOWN_ISSUES.md`, `PROGRESS.md`,
`docs/DOWNGRADES.md` y `romhack/docs/RISK_REGISTER.md` reflejan el bloqueo actual.
