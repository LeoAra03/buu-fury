# DOWNGRADES.md — recortes visibles de alcance

Regla del contrato (0.2.x): todo recorte se anota con **motivo** y
**reemplazo**. Nada se recorta en silencio. La especificación más reciente del
usuario prevalece: un recorte histórico aquí no habilita reducir el alcance.

## D1 — registro histórico C3 / IS-BREAK (no aplicado al alcance vigente)

- **Recorte propuesto anteriormente**: mecánicas C3 (combo de 3) e IS-BREAK
  (ruptura de superarmadura).
- **Motivo registrado**: presupuesto de memoria/frames del GBA.
- **Reemplazo propuesto**: `IS` simple y un hub de 12 pantallas.
- **Estado vigente**: propuesta histórica, no gate verde ni permiso para reducir
  contenido. El alcance actual fija Nido del Tiempo en **3 pantallas**; no se
  implementan 12 pantallas de hub.

## D2 — bootcheck sin PC por frame ni vector IRQ (reabierto)

- **Recorte histórico**: no comprobar en cada frame «PC dentro de
  0x08000000–0x09FFFFFF» ni «vector IRQ intacto».
- **Motivo registrado**: se reportó que `@wasm-gaming/mgba-wasm` no expone esos
  registros directamente.
- **Reemplazo histórico propuesto**: 900 ticks deterministas, hash SHA-256 del
  frame final y atribución de logs al frame.
- **Estado vigente**: ese reemplazo **no satisface** la aceptación solicitada el
  2026-12-17. B4 queda abierto; el boot gate no se declara verde hasta intentar
  los asserts por frame y el vector IRQ. Si la API realmente lo impide, se
  documentará la prueba técnica y el bloqueo; no se convierte en aprobación
  implícita de este recorte.

## D3 — R9: ROM efímeras en el workspace

- **Recorte**: la persistencia de las copias binarias entre sesiones no está
  garantizada.
- **Motivo**: el sandbox puede reiniciarse; las ROM son insumos del usuario y no
  se deben duplicar ni borrar.
- **Reemplazo**: `roms.sha1` versionado con los tres hashes de entrega y
  `roms:check` estricto. Las copias ya entregadas se consumen **in situ** en
  `romhack/` con sus nombres originales; no se mueven ni renombran. Si el
  workspace las pierde, `roms:check` imprime las tres líneas exactas requeridas.
  El dump antiguo e65738e9 necesario para A3 no forma parte de esas tres copias
  y su ausencia queda como bloqueo explícito, no como offset inferido.
