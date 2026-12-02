import { usuario } from './sesion.js';
import { pesos } from './moneda.js';

const $ = (s) => document.querySelector(s);
const fecha = (f, op) => (f ? new Date(f).toLocaleDateString('es-MX', op) : '—');

function avisar(el, texto, tipo = 'error') {
  el.textContent = texto;          // textContent: nunca interpreta HTML
  el.className = `aviso aviso--${tipo}`;
}

function iniciales(nombre) {
  const partes = nombre.split(/\s+/).filter(Boolean);
  const elegidas = partes.length > 1 ? [partes[0], partes.at(-1)] : partes;   // nombre y último apellido
  return elegidas.map((p) => p[0].toUpperCase()).join('');
}

function pintarCabecera(nombre) {
  $('#perfil-nombre').textContent = nombre;
  $('#iniciales').textContent = iniciales(nombre);
  $('#nombre-usuario').textContent = nombre;
}

async function cargar() {
  const r = await fetch('/api/cuenta');
  const c = await r.json();
  if (!r.ok) throw new Error(c.error);
  pintarCabecera(c.nombre);
  $('#perfil-desde').textContent = `${c.negocio ? `${c.negocio} · ` : ''}Cliente desde ${fecha(c.creado_en, { month: 'long', year: 'numeric' })}`;
  $('#c-reuniones').textContent = c.reuniones;
  $('#c-compras').textContent = c.compras;
  $('#c-total').textContent = pesos(c.total_centavos);
  $('#c-acceso').textContent = fecha(c.ultimo_acceso, { day: 'numeric', month: 'short' });
  $('#p-nombre').value = c.nombre;
  $('#p-negocio').value = c.negocio ?? '';
  $('#p-email').value = c.email;
}

// Solo se pide la contraseña cuando cambia el correo (dato con el que se entra a la cuenta).
const correoInput = $('#p-email');
correoInput.addEventListener('input', () => {
  $('#campo-confirmar').hidden = correoInput.value.trim().toLowerCase() === usuario.email;
});

$('#form-perfil').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  const aviso = $('#aviso-perfil');
  if (!form.checkValidity()) { form.reportValidity(); return; }
  const boton = form.querySelector('button');
  boton.disabled = true;
  try {
    const r = await fetch('/api/cuenta/perfil', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(form))),
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error);
    usuario.email = d.email;
    pintarCabecera(d.nombre);
    $('#p-actual').value = '';
    $('#campo-confirmar').hidden = true;
    avisar(aviso, 'Listo, guardamos tus datos.', 'ok');
  } catch (err) {
    avisar(aviso, err.message || 'No se pudo guardar.');
  } finally { boton.disabled = false; }
});

$('#form-password').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  const aviso = $('#aviso-password');
  if (!form.checkValidity()) { form.reportValidity(); return; }
  const boton = form.querySelector('button');
  boton.disabled = true;
  try {
    const r = await fetch('/api/cuenta/password', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(form))),
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error);
    form.reset();
    avisar(aviso, d.cerradas
      ? `Contraseña cambiada. Cerramos ${d.cerradas} ${d.cerradas === 1 ? 'sesión' : 'sesiones'} en otros dispositivos.`
      : 'Contraseña cambiada.', 'ok');
  } catch (err) {
    avisar(aviso, err.message || 'No se pudo cambiar.');
  } finally { boton.disabled = false; }
});

try { await cargar(); } catch (err) { avisar($('#aviso-perfil'), err.message || 'No se pudo cargar tu perfil.'); }
