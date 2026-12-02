// Preferencias de esta computadora o celular (Ajustes). Se guardan en el navegador,
// no en el servidor: son visuales y cada dispositivo puede querer algo distinto
// (por ejemplo, menos animación en un celular viejo). No contienen datos personales.
const CLAVE = 'bh.ajustes';
export const PREDETERMINADOS = { ambiente: true, texto: 'normal', unidades: 'c' };

export function leerAjustes() {
  try { return { ...PREDETERMINADOS, ...JSON.parse(localStorage.getItem(CLAVE) || '{}') }; }
  catch { return { ...PREDETERMINADOS }; }
}

export function guardarAjustes(a) {
  const limpio = {
    ambiente: a.ambiente !== false,
    texto: a.texto === 'grande' ? 'grande' : 'normal',
    unidades: a.unidades === 'f' ? 'f' : 'c',
  };
  localStorage.setItem(CLAVE, JSON.stringify(limpio));
  aplicarAjustes(limpio);
  return limpio;
}

export function aplicarAjustes(a) {
  const raiz = document.documentElement;
  if (a.ambiente) delete raiz.dataset.ambiente; else raiz.dataset.ambiente = 'no';
  if (a.texto === 'grande') raiz.style.setProperty('--escala-texto', '1.125');
  else raiz.style.removeProperty('--escala-texto');
}

export const temperatura = (c, a) => (a.unidades === 'f' ? Math.round(c * 9 / 5 + 32) : c);
