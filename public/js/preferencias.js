// Se carga en el <head> (sin defer) para aplicar los Ajustes antes de pintar
// la página y evitar un parpadeo. Solo lee preferencias visuales; nada sensible.
(function () {
  try {
    var a = JSON.parse(localStorage.getItem('bh.ajustes') || '{}');
    var raiz = document.documentElement;
    if (a.ambiente === false) raiz.dataset.ambiente = 'no';
    if (a.texto === 'grande') raiz.style.setProperty('--escala-texto', '1.125');
  } catch (e) { /* almacenamiento bloqueado: se usan los valores por defecto */ }
})();
