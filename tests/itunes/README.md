# Pruebas del proxy de Apple (Edge Function «itunes»)

El runtime de Deno no está disponible en el entorno de pruebas. Por eso el manejador real
(`supabase/functions/itunes/core.ts`, sin nada específico de Deno) se ejecuta en Node con
`--experimental-strip-types` dentro de `proxy-server.mjs` (:8772). La base de datos es la del emulador
de Supabase (:8766), con el SQL del limitador cargado. Apple se simula dentro del propio servidor.

- `proxy-e2e.cjs` (27 comprobaciones): peticiones HTTP directas, como haría cualquiera desde fuera.
  - Orígenes no autorizados.
  - Parámetros libres o no válidos, incluidos `callback`, `url` y `attribute`.
  - Peticiones sin sesión o con tokens falsos.
  - JSON saneado: sin carátulas, enlaces ni precios.
  - A Apple no le llega ninguna cabecera de la petición original y no se siguen redirecciones.
  - Caché y deduplicación.
  - Respuestas de Apple que no se aceptan: HTML, JSONP, demasiado grandes o rotas.
  - Tiempo máximo de espera y descanso cuando Apple limita.
  - Límites de 18 por minuto hacia Apple y 30 por minuto por persona.
- `proxy-browser-e2e.cjs` (15 comprobaciones): la cadena completa desde Fiora, del navegador al proxy, la base de datos y Apple.
  - Caché del dispositivo y consultas compartidas.
  - El límite llega hasta la app.
  - Sin sesión no se usa.
  - La CSP sigue con `script-src 'self'` y no hay scripts de fuera.
- `mock.cjs`: simula la función con el mismo contrato, para las pruebas de portadas, álbumes y títulos.

```bash
cd tests/itunes && node --experimental-strip-types proxy-server.mjs &
NODE_PATH=/opt/node-tools/node_modules node proxy-e2e.cjs
NODE_PATH=/opt/node-tools/node_modules node proxy-browser-e2e.cjs
```

**No se ha probado contra Apple real ni en el runtime de Deno de Supabase.**
