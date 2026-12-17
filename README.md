# Fiora

Tu música, sin suscripciones. Una app web instalable (PWA) para escuchar tu propia biblioteca, guardarla en tu nube personal y descubrir música libre y radios.

- **Tu biblioteca**: importa archivos o carpetas enteras (MP3, FLAC, M4A, OGG, WAV…). Lee título, artista, álbum, carátula y letra de las etiquetas.
- **Biblioteca cómoda**: búsqueda y pestañas siempre a mano al desplazarte (pulsa `/` para buscar, `Esc` para borrar); la búsqueda también muestra los artistas y álbumes que coinciden; canciones agrupadas por letra (con índice lateral para saltar) o por fecha; filtros rápidos de un toque; orden para canciones, álbumes y artistas; botón de reproducir en cada álbum y artista; géneros y ambientes como tarjetas con sus carátulas; y al volver de un álbum o artista sigues donde estabas.
- **Filtros**: en Biblioteca → Canciones, filtra por dónde están (sin conexión, nube, solo en el dispositivo, música libre), me gusta, géneros, lo que transmite, época, escuchas y fecha en que se añadieron, y ordena por título, artista, álbum, escuchas, año o duración. La búsqueda no distingue tildes.
- **Sin conexión**: la música importada o descargada se guarda en el dispositivo y la app se abre sin internet (ver [Reproducción](#reproducción-sin-conexión-gestos-cola-y-transiciones)).
- **Descargas**: baja una canción, un álbum o una playlist entera dentro de la app, o guarda el archivo en la carpeta de descargas del móvil u ordenador.
- **Nube personal**: conecta uno o varios buckets de Oracle Cloud Object Storage y escucha tu música desde cualquier dispositivo. En el bucket solo hay música: playlists, favoritos y estadísticas van a tu cuenta.
- **Compartir tu música con pocas personas**: un enlace de solo lectura para cada una (como mucho 10 a la vez), con caducidad y revocable. Escuchan tus canciones; sus playlists son suyas y nadie ve las de nadie, salvo las que cada uno decida compartir. Más abajo, [Compartir tu música](#compartir-tu-música).
- **Playlists compartidas**: comparte una playlist con quien elijas entre las personas que conectan el mismo bucket; cada una puede editarla (canciones y capítulos) o solo verla, y los cambios hechos a la vez se fusionan sin perder ninguno. Más abajo, [Compartir playlists](#compartir-playlists).
- **Cuenta**: inicia sesión con correo y contraseña y recupera tus datos en cualquier dispositivo.
- **Playlists personalizables**: portada propia (recortable) o collage de carátulas, colores automáticos o elegidos, emoji, descripción, frase, etiquetas y estado de ánimo; carrusel de hasta 15 fotos con visor a pantalla completa; orden manual arrastrando, filtros, buscador y ordenaciones que no tocan tu orden; capítulos que se pliegan y se reproducen por separado; hasta 3 canciones destacadas; notas personales en cada canción; «Descubre más» con canciones de tu biblioteca; estadísticas con gráficos; modos sorpresa y ambiente; y módulos que se activan y reordenan por playlist. Todo se sincroniza con tu cuenta (Supabase). **«Canciones que te gustan»** tiene el mismo diseño y se personaliza igual; sus canciones las decide el corazón, por defecto de la más reciente a la más antigua, y se puede reordenar a mano (las nuevas favoritas entran arriba) o volver al orden por fecha. No se puede eliminar.
- **Favoritos**, aleatorio y repetición, controles en la pantalla de bloqueo.
- **Cola**: lo que añades a mano suena antes de seguir con lo que estabas escuchando; desliza una canción a la derecha para añadirla. Al acabar, continúa sola con canciones parecidas.
- **Audio espacial (8D)**, opcional: un efecto de movimiento del sonido para las canciones de tu biblioteca, pensado para auriculares. Se configura solo en **Perfil → Ajustes → Audio y reproducción** y no cambia tus archivos. Más abajo, [Audio espacial (8D)](#audio-espacial-8d).
- **Letras** sincronizadas (incrustadas en el archivo o de [LRCLIB](https://lrclib.net)) y carátulas.
- **Para ti**: mezcla diaria, mezclas por ambiente y por hora del día, redescubre y radio a partir de una canción. Aprenden de lo que terminas, lo que saltas y lo que escuchas seguido; todo se calcula en tu dispositivo.
- **Perfil**: tu identidad musical en un sitio: quién eres, tu criatura sonora, todas tus estadísticas (minutos por día, horas y días en que más escuchas, y tus artistas, canciones, álbumes, géneros y ambientes más oídos) y tu evolución. Los **Ajustes** están dentro de Perfil, en el engranaje de arriba a la derecha: una portada con cada sección resumida en una línea (Cuenta, Nube, Audio y reproducción, Este dispositivo, Criatura sonora, Modo desarrollador y Ayuda) y una página para cada una; en escritorio, con un menú lateral para pasar de una a otra.
- **Estadísticas por pestañas** (en Perfil): además del resumen de siempre, **Tiempo** (calendario de calor del año, reloj de 24 horas, rachas, récords e hitos, sesiones y comparación con la semana anterior), **Gustos** (décadas y año medio de tu música, ambiente por franja del día, río de géneros y concentración por artista), **Biblioteca** (cuánto has explorado, favoritas olvidadas con «Reproducir todas», canciones que nunca o siempre saltas y crecimiento) y **Conexiones** (red de canciones que pones seguidas y mapa de radios). **Resúmenes del mes y del año** como un **sobre de cromos**: primero se abre el sobre (tirando de la tira de arriba con el dedo o el ratón, o con el botón «Abrir el sobre») y dentro hay un mazo de cromos que se pasan deslizando a la izquierda; deslizando a la derecha vuelve el anterior (también con las flechas del teclado y los botones de abajo). Los cromos: minutos con cuenta animada, calendario del mes, comparación con el periodo anterior, día récord y racha, tu franja horaria, géneros, descubrimientos, sesiones, radio, tu criatura (la de verdad: la misma escena 3D de partículas del Perfil, con los colores de tus géneros de ese mes, que se forma a partir de una nube; sin WebGL, su silueta en puntos) y un perfil del periodo (alma nocturna, espíritu explorador, trotamundos…), que sale de umbrales fijos sobre contadores que ya existían. Cada mes tiene uno de 12 estilos visuales (neón, risografía, brutalista, aurora, editorial, atardecer, terminal, Memphis, vinilo, cristal, Bauhaus y cromo; el reparto cambia cada año) y el año, uno de gala. Tiene mucho movimiento y cada estilo se mueve a su manera: cromos con brillo holográfico que se apilan y se reparten, títulos que entran letra a letra, números que se cuentan o se descifran y dan un golpe al llegar, chispas con formas del estilo, palabras gigantes que cruzan el fondo, composiciones que cambian de un cromo a otro, un sello giratorio y decorados que siguen al dedo o al ratón. No avanza solo: cada cromo se pasa a mano (con «reducir movimiento» no hay animaciones y el sobre se abre igual). **Cada cromo trae una canción de tu biblioteca**, con el motivo a la vista en su pie («Tu nº 1 de siempre», «La que más has escuchado de Pop», «Llegó a tu biblioteca en marzo»…): suena un fragmento en bucle con un fundido entre cromos, que se puede silenciar. Lo que estuviera sonando en Fiora se pausa y vuelve al cerrar, la cola no cambia y esos fragmentos no cuentan como escuchas. El último cromo se guarda como imagen vertical para compartir, creada en el dispositivo. Si Fiora empezó a usarse a mitad del periodo anterior, no se compara con él. Todo se calcula en el dispositivo con datos que ya existían; no se registra nada nuevo. Las escuchas por canción no se guardan por mes, así que la canción y el artista del resumen son «de siempre», y se dice.
- **Tu criatura sonora**: un animal, entre 15, que representa cómo escuchas, dibujado como una escultura 3D de miles de partículas que reaccionan al cursor, al dedo y al sonido. Con explicación basada en tus cifras, ADN musical, metamorfosis, bestiario y constelación de recuerdos. Más abajo, [Tu criatura sonora](#tu-criatura-sonora).
- **Géneros y ambiente**: cada canción puede tener varios géneros y etiquetas de lo que transmite (alegre, melancólica, enérgica…).
- **Modo desarrollador** con un bucket de Oracle o S3 que permita escritura. Edita portada, título, artistas, álbum, géneros y ambiente. Puedes borrar canciones cuando el bucket también permite borrado. Los géneros y el ambiente se pueden etiquetar con IA.
- **Explorar**: música con licencias abiertas de [Internet Archive](https://archive.org), [Openverse](https://openverse.org), [Wikimedia Commons](https://commons.wikimedia.org) y [Jamendo](https://www.jamendo.com), y emisoras de [Radio Browser](https://www.radio-browser.info), en tres vistas (Para ti · Música libre · Radios) con un buscador común, ambientes, géneros, ciudades con su hora local, Radio Roulette, Sorpréndeme, Fiora Atlas (globo y mapa), Universo musical, Radar de emisoras parecidas, Pasaporte musical, Viajes musicales, Degustación de radios, mezclador de descubrimiento, y emisoras favoritas y colecciones sincronizadas. Más abajo, [Explorar](#explorar).

**Aspecto**: hay cuatro estilos, con las mismas funciones, que se eligen en Ajustes → Estilo de la app (se guarda con la cuenta). El de siempre es «Bastidor · Ciruela», bordado sobre lino color ciruela. La Mezcla diaria va en un bastidor bordado; las demás mezclas son retales prendidos con su icono bordado y los ambientes, etiquetas tejidas; las canciones y los álbumes muestran su portada y, si no tienen, la inicial del álbum bordada. La barra de progreso es un pespunte y, en «Reproduciendo», la portada va cosida al lino con esquineros de tela. El icono de la app es un retal cosido con un ecualizador bordado en los hilos del tema; también es el logo de la barra lateral y, en el móvil, encabeza el Inicio. Sigue el modo claro u oscuro del sistema. «Herbario» es un cuaderno de colección en papel crema: títulos en Libre Baskerville y rótulos a máquina, la Mezcla diaria como una ficha con una flor prensada y cinta adhesiva, las demás mezclas como fichas numeradas, los ambientes como etiquetas de espécimen y lo escuchado hace poco numerado en romanos; siempre es claro. «Acuarela» es claro y pastel: manchas de color rosa, melocotón, lavanda y menta, letra Nunito con saludos a mano en Caveat, la Mezcla diaria como una mancha menta con una flor y un botón «Escuchar», y las demás mezclas como manchas de colores. «Invernadero» es oscuro: verde de noche con luz de lámpara ámbar, títulos en DM Serif Display y texto en DM Sans, un helecho junto al saludo, la Mezcla diaria tras los cristales de un invernadero, las demás mezclas en una lista, lo escuchado hace poco en tarjetas y, en el móvil, el mini reproductor y la barra de navegación unidos en una sola tarjeta.

No hay servidor propio ni seguimiento: es HTML, CSS y JavaScript sin paso de compilación.

## Publicarla con GitHub Pages

1. En el repositorio: **Settings → Pages**.
2. En *Build and deployment*, elige **Deploy from a branch**, rama `main`, carpeta `/ (root)` y guarda.
3. Al cabo de un minuto estará en `https://<tu-usuario>.github.io/fiora/`.
4. Ábrela en el móvil o el ordenador y usa **Instalar app** / **Añadir a pantalla de inicio**.

## Conectar Oracle Cloud

Dentro de la app, **Ajustes → Ayuda** tiene una guía paso a paso con dos caminos: **Crear mi bucket** (cuenta de Oracle, bucket, URL de acceso, conectarlo, clave de API y subir música) y **Tengo un enlace** (para quien recibe un enlace de solo lectura). Cada paso trae lo necesario ahí mismo (el formulario para pegar la URL o la clave) y se marca solo cuando la app detecta que está hecho. Abajo hay preguntas frecuentes. Resumido:

1. En la consola de Oracle Cloud: **Storage → Buckets → Create Bucket** (déjalo privado).
2. Dentro del bucket: **Pre-Authenticated Requests → Create Pre-Authenticated Request**.
   - *Target*: **Bucket**
   - *Access type*: **Permit object reads and writes**
   - Marca **Enable Object Listing**
   - Pon una fecha de caducidad lejana.
3. Copia la URL (solo se muestra una vez) y pégala en **Ajustes → Nube** dentro de Fiora.

Puedes conectar **varios buckets** a la vez (por ejemplo, para repartir la música o ampliar espacio): repite los pasos y añádelos en **Ajustes → Nube → Conectar otro bucket**. Toda la música aparece junta en la biblioteca, y eliges a cuál van las subidas.

**Ver u ocultar un bucket.** Arriba de la **Biblioteca** hay un botón por bucket con el número de canciones. Un toque oculta sus canciones, sin desconectarlo, en la biblioteca (canciones, álbumes, artistas y géneros), en la búsqueda, en las mezclas, en los ambientes y en las recomendaciones; otro toque las vuelve a mostrar. Las playlists, las estadísticas y los ajustes siguen contando con ellas, y la elección se guarda en tu cuenta. Pruebas en `tests/library/buckets-e2e.cjs`.

Con **Reducir el tamaño al subir, sin perder calidad**, los archivos WAV se convierten a FLAC antes de subirlos: el sonido es idéntico muestra a muestra y ocupan en torno a la mitad. MP3, M4A, OGG y FLAC ya están comprimidos (reducirlos más sí perdería calidad), así que se suben tal cual.

En cada dispositivo tuyo, pega la misma URL para ver la misma biblioteca. Para **subir, cambiar o borrar** música desde la app hace falta además la clave de API de Oracle en ese dispositivo (**Ajustes → Modo desarrollador**; ver [Modo desarrollador](#modo-desarrollador-y-etiquetado-con-ia)): sin ella, el bucket es de solo lectura en ese dispositivo. También puedes subir directamente con la consola de Oracle; se organiza como `Artista/Álbum/archivo`.

**Buckets en varias cuentas de Oracle.** Si tienes buckets en cuentas de Oracle distintas, añade una clave de API por cuenta: **Ajustes → Modo desarrollador → Clave de API de Oracle → «Añadir otra clave (otra cuenta de Oracle)»**. Fiora comprueba con qué clave puede escribir y borrar en cada bucket y firma las peticiones de cada uno con la suya. Al añadir una clave, se prueba en los buckets que aún no tienen una. Si no vale para ninguno, por ejemplo porque la configuración es de una cuenta y el `.pem` de otra, no se guarda y se explica por qué. Cada clave se puede quitar por separado, y sus buckets dejan de ser tuyos en ese dispositivo, aunque puedes seguir escuchándolos. La lista muestra para qué bucket es cada clave (con su huella y su cuenta abreviadas). Si ya tenías una clave antes de este cambio, pasa sola a la lista, sin volver a subir el `.pem`.

> La URL funciona como una contraseña: quien la tenga puede leer y escribir en el bucket. Fiora la guarda en el dispositivo y, si inicias sesión, en tu fila de Supabase (que solo puedes leer tú). **No la compartas**, no la publiques ni la subas a este repositorio: para compartir tu música usa enlaces de solo lectura.

**Qué hay en el bucket.** Solo música y las portadas de canciones que elijas en el editor (`_fiora/portadas/`). Playlists, favoritos, escuchas, emisoras y ediciones viven en tu dispositivo y en tu cuenta de Supabase. Las versiones anteriores guardaban una copia de todo eso en `_fiora/datos.json`, dentro del primer bucket; la app la elimina al sincronizar (con la clave de API la borra; sin ella la deja vacía).

## Segunda opción: nubes compatibles con S3 (Backblaze B2, Cloudflare R2…)

Además de Oracle (que sigue igual), se puede conectar un bucket de cualquier nube compatible con S3: Backblaze B2, Cloudflare R2, Wasabi, MinIO… En **Ajustes → Nube → «Otra nube compatible con S3»**: endpoint (p. ej. `https://s3.eu-central-003.backblazeb2.com`), nombre del bucket, id de la clave y clave. **Ajustes → Ayuda → Backblaze B2** lo explica paso a paso.

- **Cómo funciona**: cada petición se firma en el navegador (AWS Signature V4) como URL prefirmada, sin servidor intermedio. La firma se ha comparado con el SDK oficial de AWS.
- **Permisos**. Al conectar el bucket, Fiora comprueba por separado la escritura y el borrado. Una clave de escritura permite subir, editar archivos y activar el modo desarrollador. Con una clave de solo lectura puedes escuchar y descargar.
- **CORS (una vez)**: el bucket necesita una regla que deje a la app leer, subir y borrar desde el navegador. En Backblaze B2 se pone con su herramienta de línea de comandos (la guía trae el comando con la dirección de la app ya puesta): operaciones `s3_get`, `s3_head`, `s3_put` y `s3_delete`, cabeceras `*` y exponer `ETag`, `Content-Length` y `Content-Range`. Si falta, el error lo dice.
- **Compartir (Backblaze B2)** con la **clave maestra** de la cuenta de Backblaze, que se guarda cifrada en el dispositivo. Fiora crea para cada persona una clave de **solo lectura** limitada a ese bucket y con caducidad de 1 mes a 1 año. Puedes listar y revocar hasta 10 accesos vigentes. La persona recibe un enlace `s3+https://…` que pega en el mismo campo que una URL de Oracle. Para otros proveedores S3, crea una clave con permisos exclusivamente de lectura en el proveedor. Fiora prepara el enlace cuando el proveedor deniega expresamente la escritura y el borrado durante la comprobación.
- **Seguridad**: la clave del bucket funciona como la URL de Oracle (se guarda en el dispositivo y, con sesión, en tu cuenta, para tus otros dispositivos). Las URL firmadas que usa el reproductor caducan en 24 horas y no llevan la clave dentro.
- **Coste**: Oracle Always Free incluye unos 20 GB; Backblaze B2 y Cloudflare R2, unos 10 GB gratis y después cobran por uso. Consulta sus precios actuales.

Pruebas en [`tests/s3`](tests/s3/README.md).

## Compartir tu música

Pensado para un número muy pequeño de personas. Necesitas la clave de API de Oracle en tu dispositivo (ver [Modo desarrollador](#modo-desarrollador-y-etiquetado-con-ia)).

1. En **Ajustes → Nube → Compartir «tu bucket»**, escribe para quién es y la caducidad (1 mes, 3 meses, 6 meses o 1 año) y pulsa **Crear enlace de solo lectura**. Fiora pide a Oracle una *Pre-Authenticated Request* de bucket nueva con acceso `AnyObjectRead` y listado de objetos.
2. Copia el enlace y envíaselo por un canal privado. Solo se muestra esa vez; Fiora no lo guarda en ningún sitio.
3. La otra persona, con **su propia cuenta**, lo pega en **Ajustes → Nube → Conectar bucket**.

Qué puede hacer: escuchar y descargar tus canciones. Qué no: subir, cambiar ni borrar nada. Oracle rechaza cualquier escritura con ese enlace, también fuera de la app, y la app tampoco lo ofrece. Sus playlists, favoritos y escuchas se guardan en su cuenta de Supabase, nunca en el bucket. No ve los tuyos ni tú los suyos, porque cada fila está protegida con RLS, salvo las playlists que cada uno comparta a propósito (ver abajo).

En la misma pantalla ves los enlaces vigentes y caducados, y puedes **revocar** cualquiera: deja de funcionar al momento. Como mucho hay 10 enlaces vigentes a la vez. Lo que alguien ya haya descargado en su dispositivo no se puede borrar a distancia. Solo se listan los enlaces creados por Fiora; los demás (por ejemplo, la URL de tus dispositivos) se gestionan en la consola de Oracle, en **Bucket → Pre-Authenticated Requests**.

> **Si antes compartiste la URL de lectura y escritura de tu bucket**, quien la tenga puede seguir escribiendo en él y pudo leer la copia de tus datos (`_fiora/datos.json`). Revócala en la consola de Oracle (**Bucket → Pre-Authenticated Requests → Delete**), crea otra para tus dispositivos, pégala en **Ajustes → Nube** y da a cada persona un enlace de solo lectura.

## Compartir playlists

Las personas que conectan un mismo bucket con su propia cuenta forman su **grupo**, y dentro de él cada una puede compartir sus playlists con quien quiera.

- **Cómo se forma el grupo.** El dispositivo con la clave de API de Oracle del bucket guarda en él `_fiora/grupo.json`, con un identificador y una clave aleatorios (nada personal). Quien puede leer el bucket, también con un enlace de solo lectura, presenta esa clave a Supabase al sincronizar y entra en el grupo. Supabase solo guarda la huella (SHA-256) de la clave.
- **Cómo te ven.** Cada persona elige su nombre para el grupo, en **Ajustes → Nube → Playlists compartidas** o la primera vez que comparte. Nunca se muestra el correo.
- **Compartir.** En la playlist, **Compartir** muestra a las personas del grupo. Marcas a quién y eliges, para cada una, **Puede editar** o **Solo ver**. Si alguna canción de la playlist no está en ese bucket, el diálogo lo avisa, porque quien la reciba no podrá escucharla. «Canciones que te gustan» no se comparte.
- **Qué ve quien la recibe.** Aparece en **Playlists → Compartidas contigo**, con el nombre de quien la compartió. Ve canciones, capítulos, portada, colores, descripción, etiquetas y fotos del carrusel. **No ve** las notas personales ni las escuchas, y sus propias escuchas de esa playlist no se guardan.
- **Qué puede hacer.**
  - Con **Puede editar**: añadir canciones (desde «Descubre más», arrastrando o con «Añadir a playlist…»), quitarlas, ordenarlas, moverlas de capítulo y crear, renombrar o borrar capítulos.
  - El aspecto, las fotos, las destacadas, compartirla y eliminarla son solo de su dueño.
  - Con **Solo ver**: escucharla y descargarla.
  - Cualquiera puede **dejar de verla** desde su menú ⋯.
- **Cambios a la vez.** Si dos personas (o dos dispositivos) la cambian a la vez, no se pisa nada.
  - Cada guardado lleva la versión de la que partía. Si alguien guardó después, la app trae lo nuevo, junta los dos cambios y vuelve a guardar.
  - Lo que uno añade se añade y lo que uno quita se quita. Si solo uno reordenó, vale su orden.
- **Quitar el acceso.**
  - Al **revocar el enlace** de una persona en Ajustes → Nube, la app cambia la clave del grupo. Quien sigue pudiendo leer el bucket entra solo con la nueva al sincronizar; quien ya no, deja de ver al momento todo lo que le habían compartido.
  - Si revocas un enlace desde la consola de Oracle, pulsa **Renovar el grupo** en Ajustes → Nube.
  - Desmarcar a alguien en **Compartir** o eliminar la playlist también le quita el acceso.
- **Seguridad.**
  - Las tablas nuevas tienen RLS y ningún acceso directo: todo pasa por funciones que comprueban quién llama.
  - Solo se comparte con miembros vigentes del grupo, y Supabase comprueba en cada lectura que quien recibe y quien comparte siguen en él.
  - Quien colabora solo puede cambiar canciones y capítulos, aunque llame a Supabase directamente.
  - En Storage, la portada y las fotos de una playlist compartida se pueden leer, nunca cambiar.
  - Pruebas en [`tests/sharing`](tests/sharing/README.md).

## Cuentas (iniciar sesión)

Con una cuenta, tus playlists, favoritos, estadísticas, emisoras, ajustes y la conexión a Oracle se guardan y se recuperan al entrar desde cualquier dispositivo. Las cuentas viven en un proyecto gratuito de [Supabase](https://supabase.com):

1. Crea un proyecto en supabase.com.
2. En **Authentication → URL Configuration**, pon como *Site URL* la dirección de la app (`https://<tu-usuario>.github.io/fiora/`), para que los enlaces de confirmación y de cambio de contraseña vuelvan a ella.
3. Copia la **Project URL** y la clave pública (**anon** o **publishable**) de *Project Settings → API* y:
   - pégalas en **Ajustes → Cuenta** dentro de la app (se guardan solo en ese dispositivo), o
   - escríbelas en `js/config.js` para que valgan en todos los dispositivos.

La clave pública está pensada para ir en el navegador: cada usuario solo puede leer y escribir sus propios datos. **No uses nunca la clave `service_role` / `secret`.**

Por defecto Supabase pide confirmar el correo al crear la cuenta. Si la app es solo para ti, puedes desactivarlo en *Authentication → Sign In / Providers → Email → Confirm email*.

## Playlists en Supabase

Las playlists se guardan en tablas propias de tu proyecto de Supabase y sus imágenes en Supabase Storage, para que portadas, fotos, capítulos, notas y estadísticas te acompañen en todos tus dispositivos.

**Seguridad.** Cada usuario solo puede leer, crear, cambiar o borrar sus propios datos. En Storage, cada usuario solo puede leer, subir, sustituir y borrar archivos dentro de su carpeta; nadie más ve tus fotos, ni siquiera con la URL. Los usuarios anónimos no tienen acceso. Las imágenes se descargan con la sesión del usuario y se guardan en caché en el dispositivo. En la base de datos nunca se guardan imágenes, solo sus rutas y datos.

**Fotos de más de 16 MB.** El límite está en `js/config.js` (`IMAGE_MAX_BYTES`) y es el mismo que el del bucket. Antes de subir, la app comprueba que el archivo sea de verdad una imagen (por su contenido, no por la extensión), su tamaño y sus dimensiones. Si una foto supera los 16 MB, avisa y deja elegir: usarla **solo en este dispositivo** (se guarda en IndexedDB, nunca se sube y lleva la marca «Solo local»), reducirla y subirla (solo si lo eliges), elegir otra o cancelar. Los demás dispositivos ven la portada sincronizada o la predeterminada. Si el navegador no garantiza que guardará la foto, la app lo dice.

**Sin conexión.** Los cambios se guardan primero en el dispositivo y se suben solos al volver la conexión. Si una subida se corta, la foto se queda en el dispositivo como «Pendiente de subir» y se reintenta. La cabecera de cada playlist muestra si está guardada, guardándose, pendiente o con un error (con un botón para reintentar).

**Pruebas.** Ajustes y la guía del bucket se prueban en [`tests/settings`](tests/settings/README.md). En [`tests/playlists`](tests/playlists/README.md) hay pruebas de la app de punta a punta. Las de compartir el bucket están en [`tests/sharing`](tests/sharing/README.md).

## Modo desarrollador y etiquetado con IA

Se activa en **Ajustes → Modo desarrollador** si hay un bucket con escritura comprobada. En S3 se usa la clave del bucket. En Oracle hacen falta una URL que permita escribir y una clave de API con acceso al bucket y permiso de borrado. Fiora comprueba ambos permisos con un archivo de prueba que limpia al terminar. Para añadir la clave de Oracle, en la consola ve a **Mi perfil → Claves API → Agregar clave API → Generar par de claves API**, descarga la clave privada, pulsa **Agregar**, y pega en Fiora la vista previa de la configuración y el archivo `.pem`. Fiora firma las peticiones en el navegador y guarda la clave privada no exportable en el dispositivo.

Con el modo activado, el menú ⋯ de cada canción tiene «Editar metadatos».

- **Las ediciones se escriben dentro del archivo** (MP3: ID3v2; FLAC: comentarios Vorbis; M4A: átomos de iTunes) y, si la canción está en la nube, se sube el archivo actualizado en lugar del anterior. Se escriben los géneros (`GENRE`/`TCON`) y también **lo que transmite** (`MOOD`: `TMOO` en ID3v2.4, `TXXX:MOOD` en ID3v2.3, `MOOD` en FLAC y `----:com.apple.iTunes:MOOD` en M4A, como hacen MusicBrainz Picard y otros). Solo se tocan los campos editados; el resto de etiquetas y el sonido quedan exactamente igual. **Tras subir, la app vuelve a leer el archivo de la nube y comprueba que los cambios están**; si no, avisa y lo deja pendiente. El editor muestra lo que hay guardado ahora mismo en el archivo. Al importar o sincronizar, «lo que transmite» también se lee del archivo (acepta los nombres en inglés: *happy*, *sad*, *chill*…). Varios artistas se escriben separados por comas (con comillas los que llevan coma) y varios géneros, separados por «; ». Los demás dispositivos (y otras personas con el mismo bucket) lo ven al sincronizar, que ocurre al abrir la app, al volver a ella y cada 5 minutos mientras está abierta. Detectan cualquier cambio del archivo, aunque no cambie de tamaño, por su `etag` y su fecha de modificación, y releen solo sus etiquetas. Reconocen el archivo actualizado como la misma canción: conservan playlists, «me gusta» y escuchas, y vuelven a descargar la copia sin conexión si la tenían.
- **Actualizar todo lo anterior**: en **Ajustes → Nube → Actualizar archivos de la nube**, la app revisa cada archivo de tus buckets y lo compara con lo que tiene la app (géneros, lo que transmite y cualquier edición, también las hechas antes de que existiera esta función). Para revisar solo lee la parte de las etiquetas (unos 100–200 KB por canción, sin la portada ni el audio). Después dice cuántos archivos hay que actualizar y cuántos MB se moverán, y los escribe y comprueba uno a uno. Se puede detener; la próxima vez sigue con lo que falte. Los archivos que ya están bien no se tocan. Al terminar muestra un **informe** con cada canción: actualizada, ya estaba bien, error (y por qué) o formato que no admite etiquetas. Mientras trabaja mantiene la pantalla encendida (en el móvil, si se bloquea la pantalla o cambias de app, el navegador lo pausa). Admite etiquetas antiguas y de otros programas: ID3v2.2 de iTunes (se convierte a 2.3 sin perder nada), etiquetas con *unsynchronisation*, cabecera extendida, portada antes del texto, varios valores por campo, solo ID3v1, y M4A con `moov` al principio o al final. Los géneros con barra («Hip-Hop/Rap», «R&B/Soul») se conservan enteros.
- Tras etiquetar con IA, la app pregunta antes de escribir en los archivos, porque las canciones que solo están en la nube hay que descargarlas y volver a subirlas. En Ajustes aparece cuántas canciones tienen cambios pendientes de escribir.
- Las ediciones también se guardan como datos de la app y viajan con tu cuenta (nunca con el bucket). Así se ven en los formatos que no admiten escribir etiquetas (OGG, Opus, WAV) y en la música libre. Quien tenga tu bucket compartido ve lo que esté escrito dentro de los archivos. Las portadas que elijas se suben a `_fiora/portadas/` en el primer bucket y se incrustan en el archivo (reducidas a 400 px).
- **Canciones repetidas** agrupa posibles copias por título y artistas. En cada grupo se conserva la «Preferida» (toca «Preferir» en otra para cambiarla). **Borrar N copias sobrantes** borra todas las demás de una vez, y cada grupo tiene su botón **Borrar la otra / las otras N**. Antes de borrar se muestra una lista con lo que se conserva y lo que se borra en cada grupo, para desmarcar los que en realidad son grabaciones distintas (un directo, un remix…); también puedes marcar un grupo como «No son repetidas». Solo se ofrecen las copias que puedes borrar: las de este dispositivo y, en la nube, las de buckets con permiso de borrado. **Borrar solo las copias idénticas** (si hay archivos del mismo tamaño) lee los archivos y solo propone las que son idénticas byte a byte. Las playlists, los «me gusta» y las escuchas de las copias borradas pasan a la que se conserva.
- **Borrar de la nube** aparece en el menú ⋯ de las canciones con permiso de borrado comprobado. Oracle requiere la clave de API para borrar objetos. En **Limpieza de buckets**, puedes borrar los archivos de audio de cero bytes en buckets de Oracle y S3 con ese permiso.
- **Géneros predefinidos**: el editor ofrece una lista de géneros habituales, y puedes añadir los tuyos en Ajustes.
- **Etiquetado con IA**: elige el servicio, pega su clave de API y el modelo. Funciona con Claude (console.anthropic.com), con OpenAI (platform.openai.com; los modelos de GPT y Codex), con Gemini (claves de aistudio.google.com/api-keys), con los modelos abiertos de **Hugging Face** (Llama, Qwen, Mistral, DeepSeek…; token «Fine-grained» de huggingface.co/settings/tokens con el permiso «Make calls to Inference Providers») y con cualquier servicio que tenga una API compatible con la de OpenAI y admita llamadas desde el navegador. La app envía título, artistas, álbum y año, y recibe géneros y ambiente. La llamada sale directamente de tu navegador con tu clave, que se guarda solo en ese dispositivo y nunca se sincroniza. Cada uso puede tener coste en tu cuenta de ese servicio.
- **Varios servicios de IA, con respaldo**: puedes configurar más de uno (elige otro servicio, pega su clave y guarda). Aparecen en **Servicios en uso**, en orden: el primero es el principal y los demás, respaldos. Si el principal falla (error, clave sin saldo, negativa o respuesta ilegible) o tarda más de lo elegido (20, 30, 45, 60 o 90 s; 60 por defecto), la misma petición pasa al siguiente y un aviso lo dice. El que ha fallado se deja para el final durante 5 minutos, para no esperarlo en cada grupo de canciones. Si fallan todos, se avisa y no se cambia nada. Se pueden subir, bajar o dejar de usar (la clave se conserva). Si uno tarda y se pasa al siguiente, el primero puede cobrar igualmente la petición que no llegó a contestar. Sirve para todo lo que usa IA: géneros, portadas, álbumes y títulos.
- **Buscar portadas que faltan** está en **Ajustes → Modo desarrollador → «Buscar portada de N canciones sin portada»** y en el menú ⋯ de cada canción sin portada. Puedes usar la búsqueda por catálogo sin configurar IA. Si activas un servicio, este ayuda a identificar discos cuando la primera búsqueda no encuentra la portada.
  1. **Primero, directamente con los datos del archivo** (título, artista y álbum), sin IA: es lo normal y basta con una consulta por disco (las canciones del mismo disco, aunque una diga «YHLQMDLG (Deluxe)» y otra «YHLQMDLG», se agrupan). **La IA solo entra para las que así no se encuentran** o cuyos datos no dicen nada («Track 01», «Artista desconocido»): identifica su álbum o single con el título y artista oficiales, por lotes de 20, y se vuelve a buscar. Si no la reconoce, lo dice y no se inventa nada. Para quien lo usa no cambia nada: el mismo botón, el mismo aviso y el mismo progreso.
  2. **La imagen se busca en tres catálogos**, de más rápido a más lento:
     - **Apple** ([iTunes Search API](https://performance-partners.apple.com/search-api)), a través de la función `itunes` de tu proyecto de Supabase y con la sesión iniciada: una consulta da el disco y su portada a 600 px. Ver «Apple (iTunes), a través de un proxy propio».
     - **YouTube Music, a través de [Piped](https://github.com/TeamPiped/Piped)**: servidores públicos de voluntarios que replican YouTube y dejan consultarlo desde el navegador (YouTube directamente no lo permite). Tiene casi todo, incluida música que no está en las tiendas. Sus servidores van y vienen: la app toma la lista pública de servidores, usa el primero que contesta (en 8 s como mucho) y, si ninguno lo hace, sigue sin ellos. Solo se aceptan imágenes cuadradas: las portadas de YouTube Music, nunca un fotograma de un vídeo.
     - **[MusicBrainz](https://musicbrainz.org)** y su [Cover Art Archive](https://coverartarchive.org): una consulta por segundo e imágenes de archive.org (más lento), con discos que los demás no tienen.

     Si el navegador no deja leer alguno, se sigue con los demás. Varios discos se buscan a la vez. En todos, **solo se acepta si título y artista coinciden exactamente** (sin contar tildes, mayúsculas ni añadidos como «Deluxe», «- Single» o « - Topic»): un disco del mismo nombre de otro artista, o «MOTOMAMI +» en lugar de «MOTOMAMI», no vale. El aviso final dice cuántas imágenes salieron de cada catálogo.

  3. **Ninguna canción se queda sin portada.** Si su disco no tiene portada (o no se identifica), se usa, por este orden: la de otra canción del **mismo álbum** de tu biblioteca; la más repetida entre las canciones del **mismo artista** de tu biblioteca; la de **otro disco del artista** en Apple, YouTube Music o MusicBrainz (mejor un álbum que un single); y, si no se sabe ni el artista (p. ej. «Track 01»), una **portada generada** en el dispositivo con un degradado, el título y el artista. La app anota de dónde salió cada una («del disco», «del álbum», «del artista» o «generada»).

  Las canciones del mismo disco comparten portada y una sola búsqueda. Las portadas se reducen a 600 px y se suben a `_fiora/portadas/` para tus otros dispositivos. Después **se escriben dentro de cada archivo (MP3, FLAC, M4A) y se suben a la nube junto con el resto de metadatos editados**, con la misma comprobación que el resto de ediciones; el resto del archivo no cambia (los WAV, OGG y Opus no admiten etiquetas: allí la portada la ven la app y tus dispositivos). Si la IA o MusicBrainz fallan a mitad, las canciones que faltan se quedan sin tocar para la próxima vez, en lugar de recibir una portada provisional. A la IA le llegan título, artistas, álbum y año; a Apple, YouTube Music (Piped) y MusicBrainz, solo el disco, el artista y el título. Ninguna espera puede dejar la búsqueda colgada: la IA tiene 90 s como mucho (mientras, el aviso cuenta los segundos) y cada consulta o descarga, 20 s; si la IA falla, se sigue sin ella.

- **Apple (iTunes), a través de un proxy propio**: Apple identifica canciones (título oficial, álbum, año y número de pista) y da la **portada del disco**, que vuelve a ser la fuente principal, como antes. **Condiciones**: las de la [iTunes Search API](https://performance-partners.apple.com/search-api) dicen que su arte promocional (carátulas incluidas) solo puede usarse para promocionar el contenido de su tienda, no con fines de entretenimiento. Se usa por decisión del dueño de Fiora, para uso personal; si prefieres no usarlo, las portadas salen de YouTube Music y Cover Art Archive.
  - **El navegador nunca habla con Apple ni ejecuta nada suyo** (ni JSONP, ni `eval`, ni scripts de fuera: la CSP sigue con `script-src 'self'`). Las consultas pasan por la Edge Function **`itunes`** de tu proyecto de Supabase (`supabase/functions/itunes/`), un proxy cerrado:
    - Solo consulta `https://itunes.apple.com/search`, con `term` (hasta 120 caracteres), `entity` (`song` o `album`), `country` (dos letras) y `limit` (1–15). Rechaza cualquier otro parámetro (incluido `callback`) y no sigue redirecciones, así que no se puede usar como proxy abierto.
    - Acepta solo JSON de Apple, de como mucho 512 KB, y devuelve únicamente campos de texto y números comprobados, más la dirección de la carátula si es de los servidores de imágenes de Apple (`https://is1…5-ssl.mzstatic.com/image/thumb/…`). Ni enlaces, ni previas, ni precios.
    - **Lista de canciones de un disco** (`?src=lookup&id=…`): solo un número de disco de Apple (hasta 12 cifras) y el país; consulta `itunes.apple.com/lookup` con `entity=song` y hasta 200 canciones, saneado igual, con caché, y cuenta en el cupo de Apple. Sirve para corregir títulos por discos.
    - **Carátulas** (`?src=art&url=…`): solo de esos servidores y con esa forma de dirección (se pide a 600 px), sin redirecciones, solo JPEG o PNG de verdad (se comprueba la firma del archivo, no solo la cabecera), de como mucho 1 MB, con caché y dentro del límite de cada persona. El navegador nunca descarga nada de Apple directamente.
    - Da CORS solo a los orígenes autorizados (`FIORA_ORIGINS`) y exige la **sesión de Fiora**. Sin sesión, Fiora no la usa y sigue con MusicBrainz.
    - A Apple no le llega ninguna cabecera de la petición original: ni cookies, ni el token de la sesión, ni credenciales de Backblaze B2, Oracle o Supabase. El token de la sesión solo va a la base de datos de tu propio proyecto, para comprobar quién pide y cuánto.
    - **Límites**, en la base de datos (función `itunes_take`): **30 consultas por minuto y 1500 al día por persona**, y **18 por minuto en total hacia Apple** (Apple pide unas 20). Lo que sale de la caché no gasta el cupo de Apple. Si Apple limita (403/429), el proxy lo deja descansar un minuto. La tabla solo guarda contadores por minuto y por día, sin búsquedas ni correos, y se limpia sola.
    - **Caché y deduplicación**: en el proxy, 24 horas en memoria, y las consultas iguales que llegan a la vez se hacen una sola vez. En el dispositivo, cada respuesta se guarda 30 días, y las consultas iguales en curso también se comparten. Una cola en la app deja como mucho 18 consultas por minuto y, si el turno queda a más de 20 s, sigue sin Apple.
  - **Cuotas gratuitas**: el plan gratuito de Supabase incluye 500 000 invocaciones de Edge Functions al mes, sin cargos por exceso en ese plan. Una consulta es una invocación (los preflight CORS no cuentan) y ocupa unos pocos KB. Con los límites de arriba, una persona no puede pasar de 1500 al día.
  - **Instalación**, una vez, con la [CLI de Supabase](https://supabase.com/docs/guides/cli):
    1. En **SQL Editor**, ejecuta el SQL del limitador. No está en el repositorio: pídelo o cópialo de donde lo guardes.
    2. Despliega la función:
       ```bash
       supabase functions deploy itunes --no-verify-jwt --project-ref TU-PROYECTO
       ```
       `--no-verify-jwt` hace falta porque la sesión la comprueba la propia función contra la base de datos, que admite tanto las claves JWT antiguas como las nuevas.
    3. Autoriza el origen de Fiora (solo el origen: esquema y dominio, sin `/fiora/`):
       ```bash
       supabase secrets set FIORA_ORIGINS=https://TU-USUARIO.github.io --project-ref TU-PROYECTO
       ```
       La función toma la clave pública que pone Supabase (`SUPABASE_PUBLISHABLE_KEYS` en los proyectos con claves nuevas, o `SUPABASE_ANON_KEY` en los antiguos) y, si no vale, la `sb_publishable_…` que envía Fiora. Solo si aun así falla, añade el secreto `FIORA_PUBLIC_KEY` con tu clave `sb_publishable_…`. La clave `service_role` / secreta no se usa.

    Si algo falla, el aviso final de Fiora dice el motivo exacto que da la función: sesión, clave pública, falta el SQL, Apple no contesta…

    Si la función no está desplegada, Fiora lo dice en el aviso final («el proxy de Apple no está instalado…») y sigue con MusicBrainz y YouTube Music.
- **MusicBrainz a través de la misma función**: MusicBrainz pide que cada app se identifique con su User-Agent y, si no, limita mucho; un navegador no puede ponerlo, así que a veces rechaza las búsquedas de Fiora (503). Entonces Fiora repite la búsqueda a través de la función `itunes` (`?src=mb`), que se identifica como «Fiora/1.0», sale desde otra IP y hace como mucho una consulta por segundo, y sigue por ahí 10 minutos. Solo admite búsquedas de grabaciones y discos (`recording`, `release-group`) con `query` y `limit`, devuelve solo los campos que usa Fiora y cuenta en el límite de cada persona. Las imágenes siguen saliendo directamente de Cover Art Archive.
- **Comprobar catálogos**: en **Ajustes → Modo desarrollador → Álbumes y portadas → «Comprobar catálogos»**, Fiora prueba cada fuente desde tu dispositivo con una búsqueda real y dice si funciona y por qué no: Apple (búsqueda y carátula, a través de tu función), MusicBrainz (directo y a través de la función), Cover Art Archive y los servidores de Piped. No cambia nada de la biblioteca.
- **Si un catálogo falla o limita las consultas**: Apple, MusicBrainz y los servidores de Piped, cuando reciben muchas consultas seguidas, a veces contestan sin las cabeceras que el navegador necesita, y eso parece un fallo de red. Fiora no los apaga hasta recargar la app: el que falla descansa un rato (1, 2, 4… hasta 10 minutos) y se vuelve a probar, mientras se sigue con los demás. MusicBrainz se reintenta con espera (5, 15 y 30 s) y, desde entonces, Fiora le pregunta más despacio (hasta una consulta cada 4 s), recuperando el ritmo poco a poco. El aviso final dice qué catálogo no respondió bien y por qué. Además, si la clave de IA no se puede usar, títulos, álbumes y portadas se buscan igualmente en los catálogos: solo se salta la parte de la IA.
- **Completarlo todo con IA**: un solo botón en **Ajustes → Modo desarrollador** que hace las cuatro cosas seguidas, en el orden en que se ayudan: primero corrige los **títulos** (con el título bien escrito se encuentra mejor todo lo demás), después busca el **álbum**, luego la **portada** (con el álbum ya encontrado) y al final los **géneros y lo que transmite**, también con el álbum. Cada paso trabaja con las canciones a las que aún les falta eso. Al empezar se elige si **revisar los títulos** antes de cambiarlos o completar sin revisar; aparte de esa revisión, no pregunta nada a mitad. Al final escribe todo en los archivos y lo sube a la nube **una sola vez** por canción. Los botones por separado siguen disponibles.
- **Corregir artistas** (sin IA): en **Ajustes → Modo desarrollador → Corregir artistas**, o con «Renombrar» y «Quitar de sus canciones» en la página de cada artista. Para cada artista de la biblioteca:
  - **Renombrar** en todas sus canciones (también como artista del álbum). Si escribes el nombre de otro artista que ya tienes, **se unen** sin repetirlo en las canciones que tenían los dos.
  - **Quitar** de las canciones en las que aparece junto a otros (p. ej. un artista que se coló por error). Donde es el **único artista** no se quita, para no dejar canciones sin artista: si es una errata, se renombra.
  - **Posibles erratas**: la app señala nombres que parecen el mismo artista: iguales salvo tildes, mayúsculas, signos, espacios o caracteres invisibles («Rosalia», «ROSALÍA», «Bad-Bunny»), o a una letra de distancia en nombres largos («Bad Buny»). Si solo cambia un número no cuenta («Blink-182»). Con «Unificar como…» pasan todos al más usado. Son solo sugerencias.
  Todo se calcula en el dispositivo, sin IA ni consultas a internet. Los cambios se escriben en los archivos y se suben a la nube.
- **Corregir los títulos** está en **Ajustes → Modo desarrollador → «Corregir títulos de N canciones sin revisar»**, o en el menú ⋯ de una canción → «Corregir título». La limpieza y la búsqueda en catálogos también funcionan sin configurar un servicio de IA.
  1. **Limpieza**, sin red: quita el número de pista delante («01 - »), la extensión, los guiones bajos, las webs («[www…]»), añadidos de vídeo como «(Official Video)», «(Lyrics)», «[HD]» o «Audio Oficial», y el artista repetido en el título («Rosalía - Saoko» → «Saoko»). No toca lo que es parte de la canción: «(Remix)», «(feat. …)», «(Live)»…
  2. **Título oficial de los catálogos**: el título limpio se busca en Apple (iTunes) y, si no, en MusicBrainz, con el mismo artista, y se toma **su ortografía**: tildes, mayúsculas y signos («dont start now» → «Don't Start Now», «cancion escondida» → «Canción Escondida»). Solo cambia cómo está escrito, nunca el contenido: un resultado con otro texto no vale.
  3. **La IA solo para las que no aparecen** (o cuyo título no dice nada, como «Track 03»). Lo que proponga **solo se pone si Apple o MusicBrainz tienen esa canción de ese artista** y, si el archivo dice el álbum y el número de pista, en ese álbum y con esa pista. Si el archivo dice otro artista, no se acepta.
  4. **Mayúsculas**: si no hay título oficial y está TODO EN MAYÚSCULAS o todo en minúsculas, se arregla: en inglés con mayúscula en las palabras principales («Love of My Life»); en el resto, solo al principio y tras paréntesis o guiones («Mi canción propia»). Respeta siglas cortas («DNA») y números romanos.

  **Eficiente y sin perder lo revisado:** las canciones con álbum se revisan por discos. Cada disco cuesta dos consultas a Apple, buscar el disco y pedir su lista de canciones, en vez de una por canción, y el resto se busca una a una. En la corrección de títulos se espera el turno de Apple (como mucho 18 consultas por minuto) en lugar de saltarlo. El progreso se guarda por tandas, al acabar cada disco, cada canción suelta o cada lote de la IA: si recargas a mitad, lo revisado sigue revisado y lo corregido, corregido, y al volver solo se buscan las que faltan. Con «Revisar antes», cada cambio propuesto se guarda en su canción. Si recargas, o cierras la revisión, aparece **«Revisar N propuestas pendientes»** para retomarla. Si editas el título o los artistas de una canción, su marca de revisada y su propuesta se quitan.

  Puedes elegir **«Revisar antes»** para ver cada propuesta y su origen, o **«Aplicar directamente»**. Desde el menú ⋯ siempre se revisa. Las canciones ya revisadas se pueden procesar otra vez con **«Volver a revisar los títulos»** o desde su menú ⋯. Si queda pendiente una respuesta de los catálogos o de la IA, la canción vuelve a aparecer en la lista de títulos sin revisar. Los catálogos reciben el título y el artista. La IA recibe también el álbum, el número de pista y el año. Los títulos se escriben en los archivos y se suben a la nube cuando el formato y el acceso lo permiten.
- **Buscar el álbum de las canciones que no lo tienen** está en **Ajustes → Modo desarrollador → «Buscar álbum de N canciones sin álbum»** y en el menú ⋯ de cada canción sin álbum. La búsqueda por catálogo también funciona sin configurar IA.
  1. **Primero sin IA**: cada canción se busca por su título y artista en Apple (iTunes) y, si no aparece o Apple no contesta, en MusicBrainz (sin recopilatorios ni directos). Si salió como single y en un álbum, se elige el álbum. Las canciones iguales comparten una sola consulta.
  2. **La IA solo para las que faltan** (o cuyos datos no dicen nada, como «Track 05» o «Unknown Artist»). Lo que proponga **solo se pone si Apple o MusicBrainz confirman** que la canción está en ese disco: no se inventa ningún álbum.
  3. Además del álbum se completan el artista del álbum, el año y el número de pista **si faltaban** (no se pisa lo que ya tenía el archivo). Se escribe en los archivos y se sube a la nube con el resto de metadatos.

  Las que no se encuentran se marcan como buscadas y el botón no las vuelve a enviar (ni a cobrar) en bloque; se pueden reintentar una a una desde su menú ⋯. Si los catálogos no contestan, no se marcan y se pueden volver a buscar más tarde.

## Modos Sorpresa y Ambiente

Además de en las playlists, están en la biblioteca: junto a Reproducir y Aleatorio en **Biblioteca → Canciones** (sobre lo que tengas filtrado o buscado) y en las páginas de álbum, artista, género, ambiente y las mezclas. No en Música libre ni en las radios.
- **Sorpresa**: un orden distinto cada vez, pensado para redescubrir:
  - **primero lo olvidado**: ventaja para lo que llevas mucho sin escuchar y para lo que nunca has escuchado;
  - **favoritas olvidadas**: de vez en cuando (una de cada cinco, la primera en el segundo puesto) una canción con «Me gusta» que llevas más de un mes sin oír;
  - **variedad**: nunca dos seguidas del mismo artista o álbum, si hay alternativa;
  - lo escuchado en la **última semana** va al final (lo más reciente, lo último). La ventana se cambia en **Ajustes → Audio y reproducción** (24 horas, 3 días, una semana, dos semanas o un mes) y, en cada playlist, en su edición.
- **Ambiente**: de lo tranquilo a lo intenso y vuelta a la calma, según «lo que transmite» de cada canción. Necesita al menos 6 canciones y que la mayoría estén etiquetadas; si no, el botón explica qué falta.

## Artistas y canciones: historias, curiosidades y datos

- **Sobre el artista**, al final de la página de cada artista: cabecera con su imagen, datos rápidos (nacimiento o formación, origen, géneros, premios, miembros), biografía, **historias y curiosidades** (tarjetas que se abren para leer entero), datos, miembros actuales y antiguos y enlaces (web oficial, redes).
- **Sobre la canción**: pestaña **Info** de la pantalla Reproduciendo (junto a Letra y Cola) o menú ⋯ → «Sobre esta canción». Datos rápidos (año, disco, género), historias (la canción, antecedentes, grabación, vídeo, recepción…) y créditos (composición, letra, producción).
- **Fuentes**, cada dato con la suya:
  - **Verificables**: [Wikidata](https://www.wikidata.org) (identifica al artista o la canción y da los datos y créditos) y [Wikipedia](https://www.wikipedia.org) en español y en inglés (texto con licencia CC BY-SA 4.0). Las secciones con anécdotas (curiosidades, vida personal, antecedentes, grabación, legado…) se muestran como historias; si en español hay pocas, se añaden las del artículo en inglés, marcadas «en inglés».
  - **De comunidad** (las escriben sus usuarios y pueden contener errores; se marcan así): [TheAudioDB](https://www.theaudiodb.com) (biografías, descripciones de canciones y fotos; con su clave pública gratuita) y [Discogs](https://www.discogs.com) (perfil del artista, enlazado desde Wikidata).
- **Homónimos**: si hay varios músicos con el mismo nombre, se elige el que tiene alguno de los discos o canciones de tu biblioteca; si no se puede saber, el más conocido, avisando.
- **No se inventa nada**: no se usa IA. Si no hay información, se dice.
- Se guarda en el dispositivo 30 días (sin conexión se ve lo ya consultado). Solo se envía el nombre del artista o el título y artista de la canción.

Pruebas en `tests/library/knowledge-e2e.cjs` (con los servicios simulados).

## Tu criatura sonora

Está en **Perfil**. Es una interpretación visual de hábitos musicales observables, no un perfil psicológico. Con sesión iniciada se guarda en tu cuenta; sin ella funciona igual, guardada solo en el dispositivo.

**Los 15 animales**

| Animal | Patrón | Indicadores principales |
|---|---|---|
| Búho · el noctámbulo | Música de noche | Parte de las escuchas entre las 21:00 y las 6:00; días con música de noche |
| Alondra · el madrugador | Música por la mañana | Parte de las escuchas entre las 6:00 y las 12:00; días con música de mañana |
| Lobo · el fiel | Vuelve a lo mismo | Escuchas de tus 5 artistas principales; de canciones ya conocidas; repeticiones en el día |
| Zorro · el explorador | Descubre | Escuchas de canciones nuevas para ti; artistas nuevos |
| Elefante · el nostálgico | Recupera | Reencuentros con canciones que llevaban más de 60 días sin sonar |
| Tortuga · el maratoniano | Sesiones largas | Duración mediana de sesión; sesiones de una hora o más |
| Liebre · el de los momentos | Ratos cortos y frecuentes | Sesiones de 15 minutos o menos; sesiones por día |
| Colibrí · el inquieto | Cambia mucho | Canciones saltadas; cambios de artista entre canciones seguidas |
| Camaleón · el versátil | Muchos estilos | Diversidad de géneros; días en que cambia el género principal |
| Delfín · el navegante | Biblioteca y radio | Equilibrio de tiempo entre las dos; cambios dentro de una sesión |
| Águila · el viajero | Radios del mundo | Países de las emisoras escuchadas; países nuevos |
| Abeja · el curador | Organiza | Playlists creadas, canciones añadidas y cambios guardados por semana |
| Ardilla · el coleccionista | Guarda | Canciones añadidas a la biblioteca y favoritas por semana |
| Pingüino · el ritualista | Muy regular | Días con la misma franja principal; días con música |
| Ballena · el inmersivo | Se sumerge | Canciones de 6 minutos o más; canciones seguidas del mismo álbum; escuchadas hasta el final |

Cada animal se define en un solo sitio (`ANIMALS` en `js/creature.js`: textos, reglas, evidencia mínima, hechos de la explicación, colores, movimiento y hábitat) y su geometría en `js/creature-shapes.js`. Añadir uno no toca el motor.

**Cómo se asigna** (reglas deterministas, sin IA)

1. De los resúmenes diarios del período (7, 30 o 90 días, o todo el historial) se calculan indicadores. Casi todos son proporciones, para que escuchar más horas no dé más puntos.
2. Cada regla de un animal compara un indicador con dos valores: desde cuál empieza a contar y en cuál cuenta del todo. Entre los dos, vale de 0 a 1.
3. La puntuación del animal (0–100) es mitad la media ponderada de sus reglas y mitad su regla esencial más débil. Si falta el dato de una regla esencial o no hay evidencia mínima, el animal no participa.
4. **Principal**: la puntuación más alta, si llega a 30. **Secundario**: el siguiente, solo si llega a 40 y al 60 % del principal.
5. **Datos insuficientes**: con menos de 15 escuchas (o 45 minutos) en 3 días distintos, o si ningún animal llega al mínimo, no se asigna ninguno: «Tu criatura está tomando forma».
6. **Metamorfosis**: la criatura se revisa como mucho una vez al día y solo cambia si otro animal la supera en 8 puntos durante 3 días distintos.

La puntuación no es un porcentaje de afinidad; la app muestra su desglose regla a regla. «Tus 5 artistas principales» solo se usa si has escuchado al menos a 10 artistas. Los géneros solo cuentan con canciones etiquetadas. Los países salen de las emisoras, nunca del nombre de un artista.

**Qué se guarda**

- Un **resumen por día** con contadores: escuchas, segundos, franjas de 3 horas, canciones nuevas o repetidas, reencuentros, saltos, duración de las sesiones, géneros, segundos de radio por país y cambios en playlists. Sin canciones, sin artistas y sin horas exactas. Se conservan 400 días.
- Una **entrada por mes** para el bestiario (animal, puntuación y cifras principales) y la criatura actual.
- Tus preferencias de la experiencia.
- En Supabase van a tres tablas con RLS (`fiora_habit_days`, `fiora_creature_log`, `fiora_creature_state`): solo su dueño las lee. Nunca van al bucket.
- En **Ajustes → Criatura sonora** puedes desactivarla (deja de guardarse el resumen; las estadísticas siguen), quitar animaciones, hábitat o reacción al sonido, elegir el período principal y **eliminar sus datos** sin tocar tus estadísticas.

**La figura 3D**

- **Geometrías originales de Fiora**, sin modelos de terceros: cada animal es un volumen hecho con elipsoides y conos redondeados unidos con suavidad (campo de distancia). Las partículas se reparten sobre su superficie y su interior.
- **Three.js** (MIT), copiado en `vendor/`. Se carga solo al abrir Perfil o la criatura. Una sola geometría con buffers; entre 3.600 y 15.000 partículas según el dispositivo, y menos si va lento.
- **Interacción**: las partículas cercanas al cursor o al dedo se apartan (o se acercan, en modo atracción) y vuelven con inercia. Arrastrar gira, la rueda o el pellizco acercan, y hay botones para todo.
- **Sonido**: reacciona al volumen real solo con canciones descargadas en la app (se analiza el archivo en el dispositivo). Con emisoras o canciones en streaming el navegador no deja analizar el audio, así que la animación es ambiental y la app lo dice.
- **Datos en las partículas**, con leyenda: colores secundarios por género, puntos periféricos por variedad, destellos por canciones nuevas y un anillo por fuente (biblioteca y radio).
- **Accesibilidad**: respeta «reducir movimiento», se puede pausar, y sin WebGL muestra una silueta estática con la misma información.
- **Compartir**: crea una imagen (o una animación de 4 s donde el navegador lo permite) en el dispositivo, sin subir nada. Tú eliges si lleva alias, secundario o alguna cifra; por defecto, ninguna.

**Limitaciones**

- Los indicadores de sesiones, descubrimiento, reencuentros y radio empiezan a contar desde que existe el resumen diario. De lo anterior solo se usan los totales, y solo en «Todo el historial».
- Entre dispositivos, de cada contador del día se conserva el valor más alto: si escuchas el mismo día en dos dispositivos, ese día puede quedar corto.
- La constelación se ve entera y agrupada en el centro: la cámara no se acerca más que su encuadre. Tocar una estrella (o elegirla en la lista) la resalta y muestra su tarjeta, sin recargar la escena. Allí solo están los botones que hacen algo: animación, hábitat y pantalla completa (girar y acercar son para la figura). El botón «girar con un dedo» solo aparece en pantallas táctiles.
- La constelación no incluye «artista nuevo descubierto» ni «canción recuperada» con nombre, porque el resumen no guarda qué canciones son.
- La animación exportable depende de `MediaRecorder`; donde no existe, solo hay imagen.

Pruebas en [`tests/profile`](tests/profile/README.md).

## Audio espacial (8D)

Un efecto opcional que mueve el sonido mientras escuchas. Está apagado por defecto y toda su configuración vive en **Perfil → Ajustes → Audio y reproducción**: no hay botones ni indicadores en el reproductor ni en ninguna otra pantalla. No mejora la calidad de la música; añade un efecto.

**A qué se aplica**

| Fuente | ¿Se procesa? |
|---|---|
| Canciones importadas o descargadas en la app | Sí, siempre |
| Canciones de tu biblioteca que suenan directamente desde Oracle | Sí, si el bucket responde con cabeceras CORS; si no, audio original |
| Música libre que has guardado en tu biblioteca | Sí, si su servidor permite CORS; si no, audio original |
| Música libre reproducida desde Explorar | No |
| Emisoras de radio (cualquiera) | Nunca |

**Modos**

| Modo | Qué hace | Movimiento |
|---|---|---|
| Suave | Paneo estéreo senoidal lento (`StereoPannerNode`) | Amplitud hasta 0,6 · una vuelta cada 8–33 s |
| Circular | Paneo estéreo más amplio, con un filtro que apaga un poco los agudos al pasar «por detrás». Es un efecto estéreo, no sonido 3D real | Amplitud hasta 0,9 · una vuelta cada 4–20 s |
| Envolvente (experimental) | Mezcla mono situada con `PannerNode` y HRTF en una órbita alrededor de la cabeza, sumada al estéreo original | Una vuelta cada 5–25 s |

- **Intensidad** (0–100 %): cuánto se mueve el sonido. Al 0 % sale el original, muestra a muestra.
- **Velocidad** (0–100 %): la frecuencia del movimiento dentro del rango de cada modo.
- Los cambios se aplican en marcha y suavizados (unos 150 ms), sin reiniciar la canción.

**Cómo está hecho (`js/spatial.js`)**

- **Dos elementos de audio y una sola fuente audible.** El de siempre se usa para radios, Explorar, el efecto apagado y todo lo que no se pueda procesar, y nunca se conecta a Web Audio. El segundo solo existe para la ruta espacial y se conecta una única vez al grafo. Así, nada de lo que falle en el procesamiento puede dejar la reproducción normal en silencio.
- **Antes de cada canción** se decide la ruta: tiene que estar en tu biblioteca, no ser una radio, el efecto estar activado y la fuente ser legible por Web Audio. Para direcciones de otro servidor se hace antes una petición de comprobación; solo si pasa se carga con `crossOrigin` anónimo.
- **Vuelta segura:** si el elemento espacial da error o el sonido no arranca, la misma canción sigue por el elemento normal en el mismo punto, sin avisos y sin tocar tu preferencia.
- **Nunca más alto que el original:** el paneo se compensa instante a instante para que ningún canal supere a la entrada, y la rama HRTF lleva un limitador.
- **Preferencias:** en el dispositivo (funciona sin conexión) y, con sesión, en tu cuenta junto al resto de ajustes. No hay tablas nuevas ni se sube audio a ningún sitio.

**Medido** (con señales de prueba, `tests/audio/spatial-graph.cjs`): el balance izquierda-derecha oscila con el período esperado en los tres modos; el pico nunca supera al de entrada; el nivel medio baja entre 2 y 5 dB en Suave y Circular y entre 2 y 10 dB en Envolvente según la señal.

**Límites y pendientes**

- **Sin validar de oído.** Las pruebas miden movimiento y niveles, no si suena agradable. La comodidad, la claridad de las voces y si el modo Envolvente merece quedarse hay que juzgarlos escuchando; ese modo es el que más cambia el timbre y el volumen.
- **Solo probado en Chromium.** Firefox, Safari, iOS y Android no se han probado, ni la reproducción en segundo plano en el móvil con el efecto activo.
- **Oracle real sin probar:** se ha verificado contra un emulador, con y sin CORS. Con tu bucket, si Oracle no manda esas cabeceras, las canciones en streaming sonarán en original (las descargadas en la app se procesan siempre).
- Activar el efecto a mitad de canción la pasa de un elemento de audio al otro: puede notarse un corte muy breve.

Pruebas en [`tests/audio`](tests/audio/README.md).

## Reproducción: sin conexión, gestos, cola y transiciones

**Sin conexión.** La app entera se guarda al instalarse (también la escena 3D de la criatura y el mapa de radios), así que se abre sin internet. Una píldora arriba avisa «Sin conexión · solo lo descargado». Las canciones que no están descargadas aparecen atenuadas y, al tocarlas, se explica por qué no suenan; al pasar de canción se saltan. Explorar avisa de que la música libre y las radios necesitan internet, y las letras dicen que no hay conexión. Los cambios (playlists, favoritos, ajustes) se guardan en el dispositivo y se suben al volver. Si la red «parece» funcionar pero no carga nada, a los 3,5 s se usa la copia guardada.

**Deslizar la canción que suena.** En el mini reproductor del móvil o en la carátula de «Reproduciendo»: a la izquierda, la siguiente; a la derecha, la anterior. Un gesto corto o vertical no hace nada. Con una radio en directo, tampoco.

**Reproducción automática → tu cola.** Cuando se acaba lo que escuchas y siguen canciones parecidas, en la Cola cada una lleva un botón **+** (o se desliza a la derecha) para pasarla a tu cola. El menú ⋯ ofrece también «Reproducir a continuación», y hay un botón «Añadir todas a tu cola». La canción sale de la reproducción automática, así que no suena dos veces.

**Transiciones y fundidos** (Perfil → Ajustes → Audio y reproducción). Todo viene apagado.

| Opción | Qué hace |
| --- | --- |
| Transición entre canciones | «Una tras otra» o «Mezcla cruzada» (de 1 a 12 s): el final de una canción suena a la vez que el principio de la siguiente, con curvas de potencia constante |
| Fundido de entrada / de salida | De 0 a 10 s al empezar y al acabar cada canción. Dependen de la posición: al buscar o volver atrás, el volumen siempre es el correcto |
| Suavizar pausa y reanudación | Un fundido de 0,35 s en vez de un corte. En segundo plano (pantalla bloqueada, auriculares) se pausa y reanuda al momento, y si el sistema reanuda la canción por su cuenta tras una pausa suave, vuelve a su volumen |
| Mezclar también al saltar de canción | Al pulsar siguiente o anterior, la que suena se desvanece (hasta 3 s con mezcla cruzada, 1 s si no) |

- **Volumen de Fiora**: cada dispositivo guarda el suyo y no se copia por la cuenta (antes sí, y un móvil podía quedarse sonando bajo con el volumen elegido en el ordenador, sin barra para subirlo). Se cambia en «Reproduciendo» y, en pantallas anchas, también en la barra inferior. Multiplica el volumen del sistema: al 100 % suena como cualquier otra app. En iPhone y iPad no hay barra, porque la página no puede cambiar el volumen.
- **Con la app en segundo plano** (pantalla bloqueada, otra app) no hay fundidos ni mezclas: cada canción empieza y acaba a su volumen, también al darle a «siguiente» desde la pantalla de bloqueo o los auriculares. Una canción que arranca casi en silencio depende de un temporizador que el móvil ralentiza, y en Android podía quedarse sin sonar. Al volver a la app, los fundidos vuelven a aplicarse.
- Los fundidos multiplican el volumen que elijas, nunca lo cambian. En canciones cortas, entrada y salida juntas ocupan como mucho el 40 % de la canción.
- **Última canción y colas**: al volver a abrir Fiora, la última canción que sonaba aparece en pausa en el punto donde se quedó (también si cerraste la app mientras sonaba, o si era una emisora), con sus dos colas tal como estaban: la lista que sonaba con su continuación automática (las 50 canciones anteriores y hasta 500 en total) y la cola que elegiste tú, en el mismo orden (también con aleatorio, que se puede quitar para volver al orden original). Si sonaba una canción de tu cola, sigue siéndolo. Las canciones borradas de la biblioteca se saltan. Se guarda solo en este dispositivo (sin historial) y no se sube a la cuenta; al salir se deja además una copia rápida en el almacenamiento del navegador, porque al cerrar la pestaña de golpe la base de datos puede no llegar a escribirse. Abrir la app no cuenta como escucha ni como salto. Si al abrir no se puede cargar (sin red, nube aún sin conectar), aparece igualmente y se carga al darle al play.
- **En segundo plano** (pantalla bloqueada, otra app), en los últimos 30 s de cada canción se carga ya la siguiente. Al acabar solo hay que darle al play, sin esperar a la red ni a la base de datos: en ese hueco sin sonido el móvil podía parar la reproducción. Si el móvil dice «sin conexión» y no queda ninguna canción descargada, se intenta igualmente la siguiente en vez de pararse. Si aun así se para (tres canciones seguidas que no se pueden reproducir), al volver a la app se explica por qué. Los controles del sistema reciben si está sonando o en pausa.
- No hay mezcla si no hay nada detrás, con «repetir una» ni con radios (las radios solo usan el fundido de pausa).
- Funciona con el audio espacial: los dos elementos espaciales pasan por el mismo efecto.
- Se guarda en el dispositivo y, con sesión, en tu cuenta (sin tablas nuevas).
- **iPhone y iPad no dejan que una página cambie el volumen**: allí los fundidos y la mezcla no se aplican (se avisa en Ajustes) y la reproducción sigue como siempre.

**Límites.** Probado solo en Chromium (escritorio y móvil emulado). Sin probar en Firefox, Safari, iOS y Android reales, ni con la pantalla apagada en el móvil: los fundidos usan un temporizador que algunos navegadores ralentizan en segundo plano (la mezcla también se comprueba con cada avance de la canción).

Pruebas en [`tests/playback`](tests/playback/README.md).

## Explorar

Una sola sección del menú con tres vistas: **Para ti** (lo más visual: ambientes, canciones y radios destacadas, géneros, destinos y experiencias), **Música libre** (los catálogos de siempre y novedades, géneros y recomendaciones) y **Radios** (tus emisoras y colecciones, descubrimiento del día, destacadas, tendencias, ciudades, países y géneros). El buscador de arriba consulta a la vez los catálogos de música y el directorio de radios y agrupa los resultados (canciones, álbumes, artistas, emisoras, países, etiquetas); si una fuente falla, las demás siguen y la que falla ofrece reintentar. La búsqueda se conserva al cambiar de vista.

**De dónde sale cada cosa (nada se inventa)**
- **Emisoras**: [Radio Browser](https://api.radio-browser.info), directorio comunitario gratuito. Se elige un servidor de su lista y, si falla, el siguiente; se avisa del clic al empezar a escuchar (lo piden sus normas; solo se envía el identificador de la emisora). Solo se muestran emisoras HTTPS en formatos que el navegador puede reproducir. Las «tendencias» son los **clics de las últimas 24 horas** en el directorio (no oyentes en directo) y los votos de su comunidad.
- **Ambientes** («Noches de neón», «Café parisino»…): cada uno es una lista de etiquetas en `js/discover.js`. Las canciones son las que el catálogo etiqueta con ellas y las radios las que tienen esas etiquetas en el directorio; la página lo dice. No se atribuye un estado de ánimo a nada por intuición.
- **Ciudades**: lista fija con coordenadas y zona horaria. La hora local es la real y el «amanecer», «atardecer» o «noche» se calcula con la altura del sol en ese momento. Las emisoras son las que el directorio sitúa a menos de 40 km (por sus coordenadas); las que no tienen coordenadas se encuentran por país.
- **Atlas**: solo emisoras con coordenadas válidas, agrupadas por cercanía. Globo o mapa plano (automático: plano con «reducir movimiento» o si el globo va lento). El mapa (Natural Earth, dominio público) y el Atlas se descargan solo al abrirlo. Hay una lista accesible como alternativa.
- **Radar**: emisoras parecidas por etiquetas, idioma y país, con el motivo de cada una. No analiza el sonido.
- **Mezclador** (opcional): Familiar ↔ Sorprendente (géneros de tu biblioteca y lo que escuchas), Local ↔ Internacional (tu país) y Tranquilo ↔ Energético (solo por etiquetas, marcado como aproximado).
- **Pantalla de directo**: logo, país, géneros, idioma, códec y bitrate, favoritas, parecidas y Radar. La animación es decorativa (lo dice) porque los streams de otros sitios no permiten analizar su sonido. Radio Browser no informa de qué canción suena, así que no se muestra.

**Experiencias**: Radio Roulette (cualquier lugar, solo música, un género, un país o «fuera de mi zona»; no repite las últimas y, si una emisora no responde, pasa a otra), Sorpréndeme (canción, emisora o lo que sea), Universo musical (géneros relacionados según una taxonomía editable), Viajes musicales (destinos, orden, género, 3/5/10 minutos por emisora; pausar, saltar, repetir y terminar), Degustación (15/30/60 s por emisora) y Pasaporte musical. Ninguna graba ni guarda audio, y todas usan el mismo reproductor: nunca suenan dos cosas a la vez, y si pones otra música la experiencia termina sola.

**Pasaporte musical** (opcional, se desactiva en su pantalla): un país se sella cuando escuchas una emisora suya un tiempo mínimo seguido (30 s, 1, 2 o 5 minutos; por defecto 1 minuto, sin contar pausas). Abrir una ficha no cuenta. Solo se guarda el país, cuándo se descubrió y con qué emisora.

**Emisoras favoritas, colecciones, pasaporte y preferencias en Supabase.** Sin sesión todo funciona y se guarda en el dispositivo; con sesión se sincroniza. Cada usuario solo ve y cambia lo suyo, y todo se borra al eliminar la cuenta. Las portadas de las colecciones van al bucket `fiora-playlists` con el mismo límite de 16 MB y la misma opción de usarlas solo en el dispositivo. Así, las emisoras favoritas dejan de viajar en la copia general de la cuenta: así, una emisora quitada en un dispositivo ya no reaparece.

**Pruebas.** En [`tests/explore`](tests/explore/README.md): la app de punta a punta contra emuladores de Radio Browser, los catálogos y Supabase.

## Catálogos de música libre

En **Explorar** eliges dónde buscar. Todo se puede escuchar en línea, añadir a la biblioteca y (si la licencia lo permite) descargar; cada canción enlaza a su origen y su licencia.

| Catálogo | Qué hay | Clave |
| --- | --- | --- |
| Internet Archive | Conciertos, netlabels, grabaciones antiguas | No |
| Openverse | Música Creative Commons de Jamendo, ccMixter y otros | No (unas 200 búsquedas al día por conexión) |
| Wikimedia Commons | Dominio público y libre; mucha clásica | No |
| Jamendo | Música independiente actual | *Client ID* gratuito de devportal.jamendo.com |

La clave de Jamendo se pega en **Explorar → Música libre → Jamendo** (se guarda en ese dispositivo) o en `js/config.js`.

## Seguridad

- **Política de seguridad de contenido (CSP)** en `index.html`: solo se ejecuta el código de la propia app. Quedan bloqueados los scripts externos, los scripts y manejadores inline (`onclick=…`, `javascript:`) y `eval`, así que un texto malicioso en unas etiquetas, un catálogo o unas letras no puede ejecutar código. Las conexiones solo pueden ir por HTTPS (catálogos, nube, cuentas, IA) y, para modelos de IA locales, a `localhost`. Los estilos inline están permitidos porque la app los usa para colores y anchos, y no ejecutan código.
- **Claves de IA cifradas**: cada dispositivo genera una clave AES-GCM de 256 bits no exportable (el navegador la guarda, pero nadie puede leer su valor). Las claves de API se guardan cifradas con ella y ligadas a su proveedor, y solo se descifran en memoria al llamar al servicio. Las que se guardaron sin cifrar en versiones anteriores se cifran al abrir la app.
- **Claves de API de Oracle** (una por cuenta): cada una se guarda como clave privada no exportable; solo sirven para firmar en ese dispositivo y no se sincronizan con la cuenta.
- Ninguna de estas claves se sincroniza con tu cuenta ni con el bucket.
- **Bucket compartido**. Cada persona recibe su propio acceso de solo lectura. Los accesos de Oracle y los que Fiora crea en Backblaze caducan y se pueden revocar. Las playlists, favoritos, escuchas, ediciones y ajustes se guardan en la cuenta de cada persona, protegida con RLS. Las operaciones de escritura y borrado requieren los permisos correspondientes del proveedor.
- Límite de cualquier app web: la propia página puede usar sus claves, así que lo que protege frente a código malicioso es la CSP; el cifrado protege frente a quien copie los datos del navegador. Pon un límite de gasto en tus cuentas de IA y, en Oracle, usa un usuario con permiso solo sobre tus buckets.

## Probarla en local

```bash
python3 -m http.server 8000
```

Y abre `http://localhost:8000`.

## Estructura

| Archivo | Qué hace |
| --- | --- |
| `index.html`, `css/styles.css` | Página y estilos |
| `css/bastidor.css`, `fonts/`, `img/bastidor.svg` | Tema «Bastidor · Ciruela»: bordado sobre lino color ciruela (con su versión clara), letras Fraunces y Figtree servidas desde la propia app (licencia OFL, en `fonts/`) y el bastidor bordado de la Mezcla diaria |
| `css/herbario.css`, `js/look.js`, `img/herbario-flor.svg` | Estilo «Herbario»: papel crema, letras Libre Baskerville, Special Elite y Karla (en `fonts/`, licencias OFL y Apache 2.0) y la flor prensada de la Mezcla diaria. `js/look.js` aplica el estilo elegido antes de pintar; `css/bastidor.css` solo se aplica con el estilo Ciruela |
| `css/acuarela.css`, `img/acuarela-flor.svg` | Estilo «Acuarela»: manchas pastel y letras Nunito y Caveat (en `fonts/`, licencia OFL) |
| `css/invernadero.css`, `img/invernadero-flor.svg`, `img/invernadero-helecho.svg` | Estilo «Invernadero»: verde de noche, luz ámbar y letras DM Serif Display y DM Sans (en `fonts/`, licencia OFL) |
| `icons/` | Icono de la app (retal cosido con un ecualizador bordado) en los tamaños del favicon, Apple, Android y su versión adaptable; `icon.svg` es la fuente y también el favicon. Las direcciones llevan `?v=retal` para que navegadores y apps instaladas dejen el icono anterior que tenían guardado (si se vuelve a cambiar el icono, hay que cambiar esa marca) |
| `js/app.js` | Pantallas, menús y navegación |
| `js/player.js` | Reproductor, cola y controles del sistema; elige entre la ruta normal y la espacial |
| `js/spatial.js` | Audio espacial (8D): grafo de Web Audio, modos, comprobación de compatibilidad |
| `js/knowledge.js` | Información de artistas y canciones: Wikidata, Wikipedia (es/en), TheAudioDB y Discogs, con caché de 30 días |
| `js/modes.js` | Modos Sorpresa y Ambiente (playlists y biblioteca) |
| `js/s3.js` | Buckets compatibles con S3: firma SigV4 (URL prefirmadas), listar, subir, borrar y accesos de solo lectura en Backblaze B2 |
| `js/covers.js` | Portadas, álbumes y títulos: Apple (solo datos, a través del proxy `itunes`), YouTube Music (Piped) y MusicBrainz / Cover Art Archive, y portadas generadas |
| `supabase/functions/itunes/` | Edge Function: proxy cerrado de la iTunes Search API (validación, CORS, sesión, límites, caché) |
| `js/fades.js` | Fundidos y mezcla cruzada: ajustes, curvas y volumen de cada momento |
| `js/library.js`, `js/tags.js` | Importación y lectura de etiquetas |
| `js/cloud.js` | Oracle Cloud Object Storage (uno o varios buckets) |
| `js/flac.js` | Conversión sin pérdida de WAV a FLAC |
| `js/playlists-data.js` | Playlists: modelo, sincronización con Supabase (cola de pendientes, reintentos), imágenes pendientes de subir, escuchas por playlist |
| `js/profile-ui.js` | Perfil y la experiencia «Tu criatura sonora» (pestañas, controles, exportar, panel de Ajustes) |
| `js/stats-extra.js`, `js/stats-ui.js` | Estadísticas por pestañas de Perfil y resumen del mes: cálculos y gráficos (HTML y SVG propios) |
| `js/habits.js` | Resumen diario de hábitos, historial de criaturas y preferencias; sincronización con Supabase |
| `js/creature.js` | Motor de la criatura: indicadores, los 15 animales, puntuaciones, explicaciones, ADN y metamorfosis |
| `js/creature-data.js` | Une los datos de Fiora con el motor; criatura oficial, bestiario y recuerdos |
| `js/creature-shapes.js` | Geometrías 3D de los 15 animales y reparto de partículas |
| `js/creature3d.js` | Escena 3D de partículas con Three.js: física, gestos, hábitats, metamorfosis y constelación |
| `js/playlist-ui.js` | Playlists: vista, editor por categorías, carrusel y visor, capítulos, filtros, reordenar, recomendaciones, estadísticas, modos |
| `js/images.js` | Imágenes de las playlists: validación, miniaturas, colores con contraste, Supabase Storage, caché y fotos solo locales |
| `js/tagwrite.js` | Escritura de metadatos dentro de MP3, FLAC y M4A |
| `js/vault.js` | Cifrado de las claves de IA con una clave del dispositivo no exportable |
| `js/groups.js`, `js/merge.js` | Grupo de cada bucket (para compartir playlists) y fusión de cambios hechos a la vez |
| `js/oci.js` | Peticiones firmadas a la API de Oracle: comprobar la clave, borrar archivos y crear, listar y revocar enlaces de solo lectura |
| `js/account.js`, `js/sync.js`, `js/config.js` | Cuentas con Supabase y sincronización de datos |
| `js/sources.js` | Catálogos de música libre |
| `js/explore-ui.js` | Explorar: vistas, buscador universal y experiencias |
| `js/radio.js` | Directorio de emisoras Radio Browser (servidores, caché, formatos reproducibles) |
| `js/discover.js` | Ambientes, géneros, ciudades y hora local, ruleta, radar y mezclador |
| `js/radio-data.js` | Favoritas, colecciones, pasaporte y preferencias (dispositivo + Supabase) |
| `js/session.js` | Viajes musicales y degustación (emisoras por tiempo) |
| `js/atlas.js`, `data/world.json` | Globo y mapa (se cargan al usarlos); `tools/make-world.mjs` genera el mapa |
| `js/lyrics.js`, `js/recs.js` | Letras y recomendaciones |
| `js/ai.js` | Etiquetado de géneros y ambiente con IA |
| `js/db.js`, `js/store.js` | Almacenamiento en IndexedDB |
| `sw.js`, `manifest.webmanifest` | Modo sin conexión e instalación |

Las etiquetas se leen con [jsmediatags](https://github.com/aadsm/jsmediatags) (licencia BSD-3-Clause, en `vendor/`). Las fronteras del mapa son de [Natural Earth](https://www.naturalearthdata.com) 1:110m (dominio público), convertidas con `world-atlas`, `topojson-client` e `i18n-iso-countries` solo al generar `data/world.json`. La figura 3D usa [Three.js](https://threejs.org) 0.180 (licencia MIT, en `vendor/`, con su licencia en `vendor/three.LICENSE`). La app no carga nada desde servidores externos.
