# Registro de riesgos

Riesgos con probabilidad, mitigación y dueño. "Dueño" es quien decide o revisa;
no es una promesa de que la mitigación ya esté implementada.

| # | Riesgo | Prob. | Impacto | Mitigación | Dueño |
|---:|---|---|---|---|---|
| R1 | El motor no lee por encima de `0x08FFFFFF` | Media | Alto | Canario en tres puntos (`0x09000000`, `0x09800000`, `0x09F00000`) antes de escribir contenido; banco fallido → `broken` y excluido. | Agente + revisión |
| R2 | Overflow en `add rX, base, #imm24` | Media | Alto | Contenido alto solo por puntero de 32 bits en literal pool; nunca por suma de 24 bits con base. Verificar en el desensamblado de cada escritura. | Agente |
| R3 | mGBA confunde el tamaño por un archivo de 24 MiB | Alta | Medio | Rellenar a 32 MiB exactos; header `0x0F`; bootcheck antes de publicar. | Agente |
| R4 | El checksum/complement check queda inválido al cambiar el header | Media | Alto | `expand.mjs` repara `0x0BD` y el checksum global; `verifyRomIntegrity` lo comprueba antes de boot. | Agente |
| R5 | Los hashes cambian y todos los writers se niegan a correr | Alta | Medio | `state/rom.json` con cadena base → expandida → parcheada; los writers consultan el hash vigente, no el base. | Agente |
| R6 | Drift de offsets entre revisiones del dump | Media | Alto | `romscan` deriva contra la ROM real; `offsets.json` exige método, fecha, evidencia y confianza. Un offset sin evidencia no compila. | Agente |
| R7 | Paletas candidatas mal identificadas producen artefactos | Media | Alto | `0x05632C`/`0x05652E` son leads exploratorios, no offsets confirmados; exigir tres pruebas independientes en la base activa y validar el render antes de fijar la paleta. | Artista + agente |
| R8 | Guardar consume flags sin presupuesto | Media | Medio | Contar flags libres antes del primer arco; si se agota, ADR explícito. | Diseño + agente |
| R9 | ROMs efímeras: el sandbox puede perder las copias entre sesiones, aunque hoy estén en `romhack/` con nombre original | Alta | Alto | `roms.sha1` versionado con los tres hashes; `roms:check` exige SHA-1 exacto y muestra las líneas de recuperación. Detectar las copias in situ; no moverlas ni borrarlas. | Usuario + agente |
| R10 | Docs derivan de la realidad y quedan obsoletos | Alta | Medio | `ROM_STATE.md` y `ROM_LAYOUT.md` son generados; `state:check` falla si están desactualizados. | `state.mjs` |
| R11 | Dependencia WASM de mGBA cambia de API o se rompe en CI | Baja | Medio | Versión fijada en `package.json`/lock; los tests que no emulan no la requieren; bootcheck queda fuera de `npm test`. | Agente |
| R12 | Fuga de datos propietarios al repo; tres ROMs están trackeadas en `77bad40` | Alta | Alto | La base original es la única excepción configurada; `assert` informa 2/3 por las dos ROM de referencia trackeadas fuera de excepción. No añadir, borrar, mover ni desindexar ROMs sin decisión del usuario; mantener visible el fallo. | Usuario + agente |
| R13 | Cambiar la expectativa de un test para que pase | Media | Medio | Prohibido en `AGENTS.md`; cualquier cambio debe justificarse en el commit y, si es real, en la spec. | Revisión |
| R14 | Flashcart real rechaza la ROM expandida | Baja | Alto | No se asume hardware: se documenta; si el build se publica, probar en una flashcart compatible antes de recomendarlo. | Usuario |
| R15 | El contenedor `log4-sprite/v1` no alcanza para sprites grandes | Baja | Medio | El formato se extiende por ADR; no por romper el esquema en silencio. | Agente |
| R16 | A1/A2 de la Fase A no corren en este entorno sin Windows/ADS 1.2; el clon del disasm y su `baserom.sha1` sí están disponibles para referencias A3 | Media | Medio | Mantener A1-construir/A2 como `BLOCKED` por regla 0.2.7; no confundir esa limitación con A3 ni declarar gates verdes sin `gate.py`. | Usuario (toolchain) + agente |
| R17 | `.bps` grande o irreproducible | Media | Medio | Un `.bps` por arco, nunca uno global; registrar CRC/SHA de origen y destino. | Agente |
| R18 | Las 13 semillas de A3 siguen sin evidencia independiente en la base activa f1c4b075; solo existe una búsqueda BGM estructural fuera del conjunto de 13 | Alta | Alto | Mantener `verified:false`; implementar estrategias ciegas desde la base configurada, con tres pruebas independientes y round-trip único. No reutilizar bytes de otra revisión ni firmas fabricadas desde el destino. | A3 + agente |

## Riesgos de proceso

- **Un solo agente, contexto limitado:** `AGENTS.md` + `state/` + gates son el
  sustituto de una memoria perfecta. Si una decisión no está escrita, se
  re-deriva y puede divergir.
- **Emoción por "ya funciona":** una captura que parece bien no prueba que
  arranque 900 frames. La evidencia manda.
- **Dependencia de una ROM concreta:** los offsets están validados contra una
  revisión; otro dump puede diferir. `rom.mjs` lo detecta antes de escribir.