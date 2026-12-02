import './sesion.js';
import { pesos } from './moneda.js';
import { MODELOS, cargarProductos, tarjetaProducto } from './catalogo.js';

const $ = (s) => document.querySelector(s);
const aviso = $('#aviso');

if (new URLSearchParams(location.search).get('pago') === 'cancelado') {
  aviso.className = 'aviso aviso--error';
  aviso.textContent = 'Cancelaste el pago. No se hizo ningún cargo.';
}

const catalogo = $('#catalogo');
try {
  const productos = await cargarProductos();
  for (const [modelo, info] of Object.entries(MODELOS)) {
    const grupo = productos.filter((p) => p.modelo === modelo);
    if (!grupo.length) continue;
    const sec = document.createElement('section');
    sec.className = 'grupo';
    sec.innerHTML = '<header class="grupo__cab"><span class="grupo__num"></span><h2></h2><span class="grupo__nota"></span></header><div class="grupo__lista"></div>';
    sec.querySelector('.grupo__num').textContent = info.num;
    sec.querySelector('h2').textContent = info.titulo;
    sec.querySelector('.grupo__nota').textContent = info.nota;
    for (const p of grupo) sec.querySelector('.grupo__lista').append(tarjetaProducto(p, aviso));
    catalogo.append(sec);
  }
  // Si se llega desde Inicio con #p-slug, se lleva la vista a ese producto ya dibujado.
  if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView({ block: 'center' });
} catch (err) {
  aviso.className = 'aviso aviso--error';
  aviso.textContent = err.message;
}
catalogo.setAttribute('aria-busy', 'false');

const r = await fetch('/api/pedidos');
const compras = r.ok ? await r.json() : [];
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
