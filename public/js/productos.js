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

// ---------- Suscripciones: cancelar y reactivar ----------
const fecha = (seg) => new Date(seg * 1000).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });
const avisoSubs = $('#aviso-subs');
const dialogo = $('#dialogo-cancelar');
let elegida = null;

async function accion(folio, que) {
  const r = await fetch(`/api/suscripciones/${folio}/${que}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error);
  return d;
}

function filaSuscripcion(s) {
  const li = document.createElement('li');
  li.innerHTML = '<div><b></b><span class="sub"></span></div><span class="etiqueta"></span><button class="boton boton--chico" type="button"></button>';
  li.querySelector('b').textContent = `${s.nombre} · ${pesos(s.monto_centavos)}/mes`;
  const boton = li.querySelector('button');
  const etiqueta = li.querySelector('.etiqueta');
  const activa = ['active', 'trialing', 'past_due'].includes(s.estado);
  if (!activa) {
    etiqueta.textContent = 'Terminada';
    li.querySelector('.sub').textContent = `Folio ${s.folio}`;
    boton.remove();
  } else if (s.cancelada) {
    etiqueta.textContent = 'Cancelada';
    etiqueta.classList.add('etiqueta--aviso');
    li.querySelector('.sub').textContent = `Activa hasta el ${fecha(s.fin)} · folio ${s.folio}`;
    boton.textContent = 'Reactivar';
    boton.classList.add('boton--fantasma');
    boton.addEventListener('click', async () => {
      boton.disabled = true;
      try {
        await accion(s.folio, 'reanudar');
        avisoSubs.className = 'aviso aviso--ok';
        avisoSubs.textContent = `Reactivaste ${s.nombre}. Te enviamos la confirmación por correo.`;
        cargarSuscripciones();
      } catch (err) { avisoSubs.className = 'aviso aviso--error'; avisoSubs.textContent = err.message; boton.disabled = false; }
    });
  } else {
    etiqueta.textContent = 'Activa';
    li.querySelector('.sub').textContent = `Se renueva el ${fecha(s.fin)} · folio ${s.folio}`;
    boton.textContent = 'Cancelar';
    boton.classList.add('boton--peligro');
    boton.addEventListener('click', () => {
      elegida = s;
      $('#cancelar-nombre').textContent = s.nombre;
      $('#cancelar-detalle').textContent = `Sin penalización. Seguirá activa hasta el ${fecha(s.fin)} y después ya no se cobra. Puedes reactivarla antes de esa fecha.`;
      dialogo.showModal();
    });
  }
  return li;
}

$('#form-cancelar').addEventListener('submit', async (e) => {
  if (e.submitter?.value !== 'ok' || !elegida) return;      // "Conservarla" solo cierra
  e.preventDefault();
  e.submitter.disabled = true;
  try {
    await accion(elegida.folio, 'cancelar');
    dialogo.close();
    avisoSubs.className = 'aviso aviso--ok';
    avisoSubs.textContent = `Cancelaste ${elegida.nombre}. Sigue activa hasta el ${fecha(elegida.fin)}; te enviamos el aviso por correo.`;
    cargarSuscripciones();
  } catch (err) {
    dialogo.close();
    avisoSubs.className = 'aviso aviso--error';
    avisoSubs.textContent = err.message;
  } finally { e.submitter.disabled = false; }
});

async function cargarSuscripciones() {
  const r = await fetch('/api/suscripciones');
  if (!r.ok) return;
  const subs = await r.json();
  $('#suscripciones').hidden = !subs.length;
  $('#lista-subs').replaceChildren(...subs.map(filaSuscripcion));
}
cargarSuscripciones();
