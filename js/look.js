// Aplica el estilo de la app elegido en Ajustes (Ciruela, Herbario, Acuarela o Invernadero) antes de que se
// pinte nada, para que no se vea un instante otro. Va en <head>, después de las hojas de estilo; app.js lo
// mantiene al día. Ciruela es el de siempre: no lleva atributo.
try {
  const COLOR = { herbario: '#e9dcc3', acuarela: '#fff8f2', invernadero: '#13201a' };
  const l = localStorage.getItem('fiora-look');
  if (COLOR[l]) {
    document.documentElement.dataset.look = l;
    for (const m of document.querySelectorAll('meta[name="theme-color"]')) m.content = COLOR[l];
  }
} catch { /* sin almacenamiento: se queda el estilo por defecto */ }
