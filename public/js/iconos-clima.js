// Ilustraciones propias del clima, con la paleta de la marca.
// Se eligen por el código de condición de OpenWeather (id) y si es de noche.
const H = '#ece6d6';  // hueso
const L = '#8fe3ff';  // luz
const s = (cuerpo) => `<svg viewBox="0 0 64 64" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${cuerpo}</svg>`;

const sol = `<circle cx="32" cy="32" r="10" fill="${L}" fill-opacity=".25" stroke="${L}" stroke-width="2.5"/>
  <g stroke="${L}" stroke-width="2.5">${[0, 45, 90, 135, 180, 225, 270, 315].map((g) => `<path d="M32 12v-5" transform="rotate(${g} 32 32)"/>`).join('')}</g>`;
const luna = `<path d="M40 14a18 18 0 1 0 10 30 15 15 0 0 1-10-30Z" fill="${L}" fill-opacity=".18" stroke="${L}" stroke-width="2.5"/>
  <circle cx="18" cy="16" r="1.4" fill="${H}"/><circle cx="12" cy="30" r="1" fill="${H}"/>`;
const nube = (y = 0) => `<path d="M20 ${46 + y}h26a9 9 0 0 0 0-18 13 13 0 0 0-25-2 8 8 0 0 0-1 20Z" fill="#0e1422" stroke="${H}" stroke-width="2.5"/>`;
const gotas = `<g stroke="${L}" stroke-width="2.5"><path d="M24 52l-2 6M33 52l-2 6M42 52l-2 6"/></g>`;
const rayo = `<path d="M34 46l-6 9h7l-4 8" stroke="${L}" stroke-width="2.5"/>`;
const copos = `<g fill="${L}"><circle cx="24" cy="55" r="2"/><circle cx="33" cy="59" r="2"/><circle cx="42" cy="55" r="2"/></g>`;
const niebla = `<g stroke="${H}" stroke-width="2.5"><path d="M12 26h40M8 34h44M14 42h38M10 50h34"/></g>`;

export function iconoClima(id, codigoIcono = 'd') {
  const noche = codigoIcono.endsWith('n');
  const astro = noche ? luna : sol;
  if (id >= 200 && id < 300) return s(nube(-6) + rayo);
  if (id >= 300 && id < 600) return s(nube(-6) + gotas);
  if (id >= 600 && id < 700) return s(nube(-6) + copos);
  if (id >= 700 && id < 800) return s(niebla);
  if (id === 800) return s(astro);
  if (id <= 802) return s(`<g transform="translate(10 -8) scale(.75)">${astro}</g>` + nube());
  return s(`<g opacity=".55" transform="translate(8 -8)">${nube()}</g>` + nube(2));
}
