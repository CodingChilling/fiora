// Aplica el estilo de la app elegido en Ajustes (Ciruela o Herbario) antes de que se pinte nada, para que
// no se vea un instante el otro. Va en <head>, después de las hojas de estilo; app.js lo mantiene al día.
try {
  if (localStorage.getItem('fiora-look') === 'herbario') {
    document.documentElement.dataset.look = 'herbario';
    for (const m of document.querySelectorAll('meta[name="theme-color"]')) m.content = '#e9dcc3';
  }
} catch { /* sin almacenamiento: se queda el estilo por defecto */ }
