# Pruebas de la biblioteca

## Corregir artistas

`artists-e2e.cjs`, con nueve canciones MP3 reales en el emulador de Oracle y sin IA:

- Posibles erratas: Rosalía, Rosalia y ROSALÍA, y Bad Bunny y Bad Buny. Blink-182 y Blink 183 no cuentan.
- Unificar, que también cambia el artista del álbum.
- Renombrar uniendo con otro artista.
- Quitar un artista de una canción que tiene varios, sin dejar sin artista la canción en la que es el único.
- Los artistas se escriben en los archivos de la nube.
- Ninguna llamada a servicios de IA.
- Página del artista en el móvil, que lleva al nombre nuevo.
- Sin modo desarrollador no aparece nada.

```bash
cd tests/library && NODE_PATH=/opt/node-tools/node_modules node artists-e2e.cjs
```

Resultado: 28 comprobaciones correctas.
