import './sesion.js';
import { pesos } from './moneda.js';

const $ = (s) => document.querySelector(s);
const aviso = $('#aviso');

// Agrupamos el catálogo por modelo de negocio (el mismo del BMC).
const MODELOS = {
  venta_directa: { num: 'I', titulo: 'Proyectos', nota: 'Venta directa · pago único' },
  producto_servicio: { num: 'II', titulo: 'Mantenimiento', nota: 'Producto como servicio · mensual' },
  suscripcion: { num: 'III', titulo: 'BugHunt', nota: 'Suscripción · mensual' },
};
const RECOMENDADO = 'mantenimiento-plus';

if (new URLSearchParams(location.search).get('pago') === 'cancelado') {
  aviso.className = 'aviso aviso--error';
  aviso.textContent = 'Cancelaste el pago. No se hizo ningún cargo.';
}

async function contratar(slug, boton) {
  boton.disabled = true;
  boton.textContent = 'Abriendo pago seguro…';
  try {
    const r = await fetch('/api/pagos/checkout', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slug }),
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error);
    location.assign(d.url);                         // página de pago de Stripe
  } catch (err) {
    aviso.className = 'aviso aviso--error';
    aviso.textContent = err.message || 'No se pudo iniciar el pago.';
    boton.disabled = false;
    boton.textContent = 'Contratar';
  }
}

const productos = await (await fetch('/api/productos')).json();
const catalogo = $('#catalogo');
for (const [modelo, info] of Object.entries(MODELOS)) {
  const grupo = productos.filter((p) => p.modelo === modelo);
  if (!grupo.length) continue;
  const sec = document.createElement('section');
  sec.className = 'grupo';
  sec.innerHTML = '<header class="grupo__cab"><span class="grupo__num"></span><h2></h2><span></span></header><div class="grupo__lista"></div>';
  sec.querySelector('.grupo__num').textContent = info.num;
  sec.querySelector('h2').textContent = info.titulo;
  sec.querySelector('.grupo__cab span:last-child').textContent = info.nota;
  for (const p of grupo) {
    const art = document.createElement('article');
    art.className = `producto marco${p.slug === RECOMENDADO ? ' producto--destacado' : ''}`;
    art.innerHTML = `${p.slug === RECOMENDADO ? '<span class="producto__sello">Recomendado</span>' : ''}
      <h3></h3><p class="producto__desc"></p>
      <p class="producto__precio"><b></b><span></span></p>
      <button class="boton${p.slug === RECOMENDADO ? '' : ' boton--fantasma'}" type="button">Contratar</button>`;
    art.querySelector('h3').textContent = p.nombre;
    art.querySelector('.producto__desc').textContent = p.descripcion;
    art.querySelector('.producto__precio b').textContent = pesos(p.precio_centavos);
    art.querySelector('.producto__precio span').textContent = p.periodo === 'mensual' ? ' / mes' : ' pago único';
    const btn = art.querySelector('button');
    btn.addEventListener('click', () => contratar(p.slug, btn));
    sec.querySelector('.grupo__lista').append(art);
  }
  catalogo.append(sec);
}
catalogo.setAttribute('aria-busy', 'false');

const compras = await (await fetch('/api/pedidos')).json();
if (compras.length) {
  $('#compras').replaceChildren(...compras.map((c) => {
    const li = document.createElement('li');
    li.innerHTML = '<time></time><b></b><span class="etiqueta"></span>';
    li.querySelector('time').textContent = new Date(c.creado_en).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
    li.querySelector('b').textContent = `${c.nombre} · ${pesos(c.monto_centavos)}${c.periodo === 'mensual' ? '/mes' : ''}`;
    li.querySelector('.etiqueta').textContent = `Folio ${c.id}`;
    return li;
  }));
}
