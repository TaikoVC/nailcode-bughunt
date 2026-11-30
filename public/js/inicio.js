import { usuario } from './sesion.js';
import { iconoClima } from './iconos-clima.js';

const $ = (sel) => document.querySelector(sel);
const hora = new Date().getHours();
const saludo = hora < 12 ? 'Buenos días' : hora < 19 ? 'Buenas tardes' : 'Buenas noches';
$('#saludo').textContent = `${saludo}, ${usuario.nombre.split(' ')[0]}.`;
$('#fecha').textContent = new Date().toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });

// 1) Ubicación: primero GPS del navegador; si la niega o tarda, por IP.
function porGps() {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject(new Error('sin soporte'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude, fuente: 'gps' }),
      reject,
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 10 * 60 * 1000 },
    );
  });
}
async function obtenerUbicacion() {
  try { return await porGps(); } catch {
    const r = await fetch('/api/ubicacion/ip');
    return r.json();
  }
}

// 2) Un consejo distinto según el clima (el toque de la marca).
function consejo(c) {
  if (c.id < 600) return 'Día de lluvia: buen momento para revisar que tu sitio cargue rápido con mala señal.';
  if (c.temp >= 32) return 'Calor juarense: los bugs también salen con el calor. Reporta cualquier falla en tu portal.';
  if (c.temp <= 8) return 'Hace frío afuera; adentro tu sitio debería seguir funcionando sin problemas.';
  return 'Buen clima para salir a reunirnos. Busca un punto de reunión cerca de ti.';
}

const fuentes = { gps: 'ubicación por GPS', ip: 'ubicación aproximada por IP', predeterminada: 'ubicación predeterminada' };

try {
  const ubic = await obtenerUbicacion();
  const r = await fetch(`/api/clima?lat=${ubic.lat}&lon=${ubic.lon}`);
  const datos = await r.json();
  if (!r.ok) throw new Error(datos.error);
  const c = datos.actual;

  $('#ubicacion').textContent = `${datos.lugar}${datos.pais ? `, ${datos.pais}` : ''} · ${fuentes[ubic.fuente]}`;
  $('#clima-icono').innerHTML = iconoClima(c.id, c.icono);        // SVG propio, nunca texto del usuario
  $('#clima-temp').textContent = c.temp;
  $('#clima-desc').textContent = c.descripcion;
  $('#clima-sens').textContent = `${c.sensacion}°C`;
  $('#clima-hum').textContent = `${c.humedad}%`;
  $('#clima-viento').textContent = `${c.viento} km/h`;
  $('#consejo').textContent = consejo(c);
  $('#clima').setAttribute('aria-busy', 'false');

  const lista = $('#pronostico');
  for (const d of datos.dias) {
    const li = document.createElement('li');
    const dia = new Date(`${d.fecha}T12:00:00`).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric' });
    li.innerHTML = `<span class="pron__dia"></span>${iconoClima(d.id, d.icono)}<span class="pron__desc"></span>
      <span class="pron__temp"><b></b> / <span></span></span><span class="pron__lluvia"></span>`;
    li.querySelector('.pron__dia').textContent = dia;
    li.querySelector('.pron__desc').textContent = d.descripcion;
    li.querySelector('.pron__temp b').textContent = `${d.max}°`;
    li.querySelector('.pron__temp span').textContent = `${d.min}°`;
    li.querySelector('.pron__lluvia').textContent = `Lluvia ${d.lluvia}%`;
    lista.append(li);
  }
} catch (err) {
  $('#ubicacion').textContent = 'No pudimos obtener tu ubicación.';
  $('#clima-desc').textContent = err.message || 'El clima no está disponible por ahora.';
  $('#clima').setAttribute('aria-busy', 'false');
}
