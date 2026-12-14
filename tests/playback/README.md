# Pruebas de reproducción

`playback-e2e.cjs` (Playwright, Chromium) comprueba de punta a punta:

- **Deslizar la canción que suena** (móvil emulado): izquierda → siguiente, derecha → anterior, en el mini reproductor y en la carátula; los gestos cortos, verticales o sobre una radio no hacen nada.
- **Reproducción automática → tu cola**: botón +, menú «Reproducir a continuación», deslizar a la derecha y «Añadir todas a tu cola». Las canciones salen de la reproducción automática y tu cola suena en orden.
- **Fundidos y transiciones**: entrada y salida según la posición, el volumen elegido se respeta, pausa suave, mezcla cruzada (dos canciones a la vez, potencia constante, la anterior cuenta como terminada), sin mezcla si no hay nada detrás o con «repetir una», saltos manuales, radios, mezcla con el audio espacial, persistencia, sincronización con la cuenta y navegadores que no dejan cambiar el volumen.
- **Sin conexión**: la app se abre desde la copia del service worker (también la escena 3D), aviso visible, canciones no descargadas marcadas y saltadas, aviso en Explorar y letras, vuelta de la conexión y red que no responde (la app se abre en menos de 9 s).

Necesita los servidores de prueba (ver `tests/playlists/README.md`): la app en :8765, el emulador de Supabase en :8766 sobre una base recién creada y el de radios en :8767.

```bash
cd tests/playback && NODE_PATH=/opt/node-tools/node_modules node playback-e2e.cjs
```

`resume-e2e.cjs` (la app en :8765 y el emulador de radios en :8767) comprueba la **última canción y sus colas** guardadas en el dispositivo:
- al volver a abrir aparece en pausa donde se quedó, y al darle al play sigue desde ahí;
- también si se cerró mientras sonaba, y con emisoras;
- al cambiar de canción se guarda la nueva, desde su principio;
- no cuenta como escucha ni como salto, y no va a la cuenta;
- si no se puede cargar, aparece sin avisos de error;
- las dos colas vuelven igual: la lista con su continuación automática (y marcada como automática) y tu cola, en el mismo orden; «siguiente» toca primero tu cola y luego la lista por donde iba;
- si sonaba una de tu cola, sigue siéndolo al volver;
- con aleatorio vuelve el mismo orden mezclado y, al quitarlo, el original;
- las canciones borradas de la biblioteca se saltan sin descolocar nada;
- si la canción ya no está en la biblioteca, no aparece.

24 comprobaciones.

`background-e2e.cjs` (solo necesita la app en :8765) comprueba el **cambio de canción en segundo plano**, con la página oculta y el estado de conexión simulados:
- la siguiente se prepara antes de que acabe la que suena;
- con la app oculta y la base de datos de los audios ocupada 4 s, la siguiente empieza en unos milisegundos (antes del arreglo, más de 3 s de silencio);
- una canción añadida a tu cola sustituye a la preparada;
- con canciones de la nube y el móvil diciendo «sin conexión», pasa a la siguiente en vez de pararse;
- el estado de los controles del sistema (`playbackState`) es el correcto;
- si la reproducción se para de verdad, al volver a la app se explica por qué;
- con «Suavizar pausa y reanudación»: si el sistema reanuda la canción por su cuenta tras una pausa suave, se oye (antes seguía con el volumen a 0); en segundo plano, pausar y reanudar es inmediato; y una reanudación suave a medias se completa al pasar a segundo plano;
- con mezcla al saltar, mezcla cruzada y fundidos activados, en segundo plano «siguiente» y el fin de canción no se mezclan ni empiezan casi en silencio (antes la nueva entraba a 0,01), y con la app abierta siguen igual.

16 comprobaciones.

```bash
cd tests/playback && NODE_PATH=/opt/node-tools/node_modules node background-e2e.cjs
```

`volume-e2e.cjs` (solo necesita la app en :8765) comprueba el **volumen por dispositivo**: un móvil que heredó un 20 % de otro dispositivo vuelve al 100 % al actualizar, una copia de la cuenta con otro volumen ya no lo cambia, el volumen no se sube a la cuenta, «Reproduciendo» tiene barra en el móvil (y no en navegadores que no dejan cambiar el volumen) y el valor se recuerda al recargar. 10 comprobaciones.

```bash
cd tests/playback && NODE_PATH=/opt/node-tools/node_modules node volume-e2e.cjs
```

Resultado: 56 comprobaciones correctas, varias ejecuciones seguidas. Incluye la carrera de cambiar de lista mientras la canción anterior está en sus últimos segundos (se provoca retrasando la carga con una escritura larga en IndexedDB).
