# Pruebas de los buckets compatibles con S3

- `s3-server.mjs`: emulador de una nube S3 (estilo de ruta, puerto 8771) y de la API nativa de Backblaze B2 para las claves. **Comprueba de verdad la firma SigV4** de cada URL prefirmada, su caducidad y los permisos de cada clave (escritura o solo lectura). Responde con las cabeceras CORS, y con `/__cors?on=0` deja de hacerlo para simular un bucket sin la regla.
- `s3-e2e.cjs` (Playwright, 32 comprobaciones):
  - Conectar con una clave mal escrita (error claro), con una de escritura (bucket tuyo) y sincronizar leyendo las etiquetas por rangos.
  - Reproducir con URL prefirmada (sin la clave dentro), subir, escribir etiquetas en el archivo de la nube y borrar.
  - Compartir en Backblaze: clave maestra cifrada solo en el dispositivo, crear accesos de solo lectura (como mucho 10), conectarlos desde otra cuenta pegando el enlace, que no pueda escribir (la nube devuelve 403) y revocarlos.
  - En otras nubes S3, preparar el enlace a mano, rechazando claves de escritura.
  - Sin CORS, el error lo dice. La guía de Backblaze aparece en Ayuda.

La firma se ha comparado además con el SDK oficial de AWS (`@aws-sdk/s3-request-presigner`), con nombres con tildes, espacios y símbolos: coincide en GET, PUT, DELETE y listado.

```bash
node s3-server.mjs &
node s3-e2e.cjs     # con la app en :8765
```

**No se ha probado** contra Backblaze, Cloudflare R2 ni otras nubes reales (no hay acceso desde aquí), ni si la API nativa de Backblaze deja crear claves desde el navegador. Si no lo deja, el aviso remite a crearlas a mano.
