# Pruebas de las portadas que faltan

`covers-e2e.cjs` (Playwright, Chromium) prueba la búsqueda de portadas del modo desarrollador de punta a punta:

- Sube al emulador de Oracle archivos MP3 y FLAC reales, creados con ffmpeg.
- Conecta el bucket con su clave de API y activa el modo desarrollador.
- Configura la IA como un servicio compatible con OpenAI.

La IA, Apple (iTunes Search API y su servidor de imágenes), Piped (lista de servidores, un servidor caído y otro que funciona), MusicBrainz y el Cover Art Archive se simulan con respuestas en el formato de sus API. Desde el entorno de pruebas no hay acceso a esos servidores, así que **no se ha probado contra MusicBrainz real**.

Qué comprueba:

- Primera pasada sin IA: las canciones con buenos datos salen directamente de Apple (una consulta y una descarga por disco); a la IA solo van las demás.

- La IA falla: no se consulta nada ni se marca ninguna canción.
- Las canciones del mismo disco comparten portada y una sola búsqueda.
- Coincidencias estrictas: no vale otro artista ni «MOTOMAMI +» por «MOTOMAMI».
- Ninguna canción queda sin portada. Si su disco no tiene portada, recibe la de otra canción del mismo álbum, la de otra del mismo artista (de la biblioteca o de MusicBrainz) o, sin artista conocido, una generada.
- Apple se usa primero (YHLQMDLG sale de Apple, sin tocar MusicBrainz) y MusicBrainz para lo que Apple no tiene (MOTOMAMI).
- Como mucho una consulta por segundo a MusicBrainz aunque se busquen varios discos a la vez, y como mucho 20 por minuto a Apple.
- YouTube Music (Piped) da la portada de lo que solo está allí, descarta a la primera un servidor caído y no acepta miniaturas de vídeo (16:9).
- Si el navegador no deja leer a Apple (CORS), se sigue con MusicBrainz sin reintentar Apple.
- Las portadas se suben a `_fiora/portadas/`.
- El MP3 (APIC) y el FLAC (PICTURE) de la nube llevan la portada dentro y conservan el resto de etiquetas.
- No quedan cambios pendientes.
- La portada se ve en la biblioteca y en otro dispositivo.
- Lo ya intentado no se vuelve a pedir.

Necesita ffmpeg, la app en :8765, el emulador de Supabase en :8766 (con una base recién creada) y el de Oracle en :8769.

```bash
cd tests/covers && NODE_PATH=/opt/node-tools/node_modules node covers-e2e.cjs
```

Resultado: 39 comprobaciones correctas. Incluye una IA que no contesta: se abandona a tiempo y la búsqueda sigue sin ella.

## Corregir los títulos

`titles-e2e.cjs` prueba la corrección de títulos del modo desarrollador con nueve canciones MP3 reales en el emulador de Oracle. La IA, Apple y MusicBrainz se simulan; **no se ha probado contra los catálogos reales**.

- Limpieza: «01 - Rosalía - Saoko (Official Video)» y «Banda Local - Otra Canción_HD».
- Ortografía oficial de Apple («SAOKO», «Don't Start Now» con comilla recta) y de MusicBrainz («Canción Escondida»).
- La IA solo recibe las que no tienen los catálogos. Su propuesta se acepta si Apple la confirma en el mismo álbum y pista («Track 03» → «Luz de Luna»), y se rechaza si la pista no coincide («Track 07») o el catálogo la tiene con otro artista («Inventada»).
- Mayúsculas sin título oficial: «MI CANCIÓN PROPIA» → «Mi canción propia». «Hey Jude» se queda como está.
- «Revisar antes»: seis cambios, se desmarca uno y se aplican cinco. El resumen y la marca de revisadas son correctos.
- «Aplicar directamente», sin revisión y sin IA. Se descarta el «(Remastered 2015)» del catálogo.
- El título se escribe en el archivo de la nube.
- Menú ⋯ → «Corregir título» en el móvil (390 px): una propuesta y «El título ya estaba bien».

```bash
cd tests/covers && NODE_PATH=/opt/node-tools/node_modules node titles-e2e.cjs
```

Resultado: 32 comprobaciones correctas. `complete-e2e.cjs` comprueba además que en «Completarlo todo» los títulos son el primer paso (17 comprobaciones).

## Varios servicios de IA (respaldo)

`ai-fallback-e2e.cjs` configura dos servicios desde Ajustes: uno compatible con OpenAI como principal y OpenAI como respaldo, los dos simulados. Comprueba:

- La lista «Servicios en uso» y el tiempo de espera, que se guarda.
- Las claves quedan cifradas.
- Si el principal falla (500), responde el respaldo y se avisa.
- Un servicio que acaba de fallar se deja para el final.
- Si el principal no contesta en el tiempo elegido, se pasa al siguiente sin esperar el máximo.
- Si fallan todos, se dice y no se etiqueta nada.
- Se puede subir un servicio a principal y quitar otro de la lista, conservando su clave.
- Con un solo servicio todo funciona como antes.

Resultado: 17 comprobaciones correctas. **No se ha probado contra servicios de IA reales.**

## Catálogos que fallan y se recuperan

`recovery-e2e.cjs` simula Apple, MusicBrainz y Piped fallando como cuando limitan las consultas (sin CORS, el navegador lo ve como un fallo de red). Comprueba:

- MusicBrainz se reintenta con espera y contesta al tercer intento.
- Apple descansa un minuto y después se vuelve a usar.
- Piped descansa y después se vuelve a probar y da la portada.
- Si MusicBrainz está caído de verdad, da un error claro tras 4 intentos.
- El resumen dice qué catálogo falló.

Resultado: 9 comprobaciones correctas. `albums-e2e.cjs` comprueba además que, con la clave de IA ilegible, el álbum se busca igualmente en los catálogos.

## Recargar a mitad de una búsqueda

`reload-e2e.cjs` comprueba que las portadas se ponen y se suben a la nube en cuanto se encuentran. Usa ocho canciones y un Apple simulado lento, al que se llega a través de la función. La prueba recarga la app a mitad de la búsqueda y comprueba:

- Que lo encontrado se conserva, con su imagen en el dispositivo y en `_fiora/portadas`.
- Que al volver a buscar solo se piden las que faltaban.

Resultado: 9 comprobaciones correctas.

## Títulos por discos y sin perder lo revisado al recargar

`titles-reload-e2e.cjs` usa 10 canciones de un disco y 6 sueltas, con Apple simulado a través de la función. Comprueba:

- El disco cuesta 2 consultas a Apple, no 10.
- **Aplicar directamente** y recargar a mitad: las del disco siguen corregidas y revisadas, y al volver solo quedan las que faltaban.
- **Revisar antes** y recargar: las propuestas siguen guardadas, «Revisar N propuestas pendientes» las retoma, y se aplican las elegidas y se descarta el resto.

Resultado: 13 comprobaciones correctas.
