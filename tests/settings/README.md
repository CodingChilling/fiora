# Pruebas de Ajustes

`settings-e2e.cjs` recorre Ajustes con Playwright en móvil (390 px) y escritorio (1280 px):

- La portada lista las ocho secciones con un resumen real de cada una («Sin conectar», «Sin sesión», «1 bucket · N canciones»…), sin formularios, y destaca la guía mientras no hay bucket.
- **Estilo de la app**: por defecto es Ciruela; al elegir Herbario cambia al momento, se recuerda al recargar, el Inicio lleva su cabecera y el estilo va en los ajustes que se guardan en la cuenta; después se vuelve a Ciruela.
- Cada sección abre su propia página (`#/ajustes/<sección>`), sin desbordamiento horizontal; «Atrás» vuelve a la portada y una sección desconocida muestra la portada.
- En escritorio, el menú lateral marca la sección actual y permite cambiar de una a otra.
- **Guía del bucket (Ayuda)**: los dos caminos («Crear mi bucket», 7 pasos, y «Tengo un enlace», 4 pasos), el progreso, que solo el paso actual esté abierto, los nombres de la consola de Oracle y las preguntas frecuentes.
- Se hace la guía de verdad contra los emuladores: iniciar sesión, conectar el bucket desde el formulario del paso 5 y añadir la clave de API desde el paso 6. Cada paso se marca hecho solo y la guía termina en «¡Todo listo!». La clave privada no queda en `localStorage` ni en cookies.

Necesita la app en :8765, el emulador de Supabase en :8766 y el de Oracle en :8769 (los mismos que [`tests/sharing`](../sharing/README.md)). Con `SHOTS=<carpeta>` guarda capturas.

```bash
cd tests/settings && node settings-e2e.cjs
```

No se prueba la consola real de Oracle: los nombres de sus menús pueden cambiar con el tiempo.

## Varias claves de Oracle

`oci-keys-e2e.cjs` usa dos buckets en dos cuentas de Oracle, cada uno con su clave; el emulador solo acepta en cada bucket la de su cuenta. Comprueba:

- La primera clave solo hace tuyo el bucket de su cuenta.
- El panel dice qué bucket no tiene clave y ofrece «Añadir otra clave».
- Una clave que no corresponde (configuración de una cuenta y `.pem` de otra) no se guarda.
- Con la segunda clave, los dos buckets son tuyos, y cada uno firma con la suya. Con la de la otra cuenta, Oracle responde 401.
- La clave privada no aparece en los ajustes.
- Quitar una clave solo afecta a su bucket.
- Una instalación antigua con una sola clave se convierte a la lista sin volver a subir el `.pem` y sigue firmando bien.

Necesita las claves de prueba de las dos cuentas (`node ../sharing/make-fixtures.mjs`). Resultado: 17 comprobaciones correctas.
