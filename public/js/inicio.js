import { usuario } from './sesion.js';
import { iconoClima } from './iconos-clima.js';
import { pesos } from './moneda.js';
import { RECOMENDADO, cargarProductos, tarjetaProducto, periodo } from './catalogo.js';
import { leerAjustes, temperatura } from './ajustes-locales.js';

const $ = (sel) => document.querySelector(sel);
const ajustes = leerAjustes();
const hora = new Date().getHours();
const saludo = hora < 12 ? 'Buenos días' : hora < 19 ? 'Buenas tardes' : 'Buenas noches';
$('#saludo').textContent = `${saludo}, ${usuario.nombre.split(' ')[0]}.`;
$('#fecha').textContent = new Date().toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });

// 1) Vitrina de servicios: lo principal de la pantalla.
async function vitrina() {
  const aviso = $('#aviso');
  try {
    const productos = await cargarProductos();
    const destacado = productos.find((p) => p.slug === RECOMENDADO) ?? productos[0];
    $('#destacado').replaceChildren(tarjetaProducto(destacado, aviso));
    $('#otros').replaceChildren(...productos.filter((p) => p !== destacado).map((p) => {
      const li = document.createElement('li');
      li.innerHTML = '<a><span class="otro__nombre"></span><span class="otro__precio"><b></b> <small></small></span><span class="otro__ir" aria-hidden="true">→</span></a>';
      li.querySelector('a').href = `/productos#p-${encodeURIComponent(p.slug)}`;
      li.querySelector('.otro__nombre').textContent = p.nombre;
      li.querySelector('b').textContent = pesos(p.precio_centavos);
      li.querySelector('small').textContent = periodo(p);
      return li;
    }));
  } catch (err) {
    aviso.className = 'aviso aviso--error';
    aviso.textContent = err.message;
  }
}

// 2) Actividad del usuario: próxima reunión y servicios activos.
async function actividad() {
  const [rr, rp] = await Promise.all([fetch('/api/reuniones'), fetch('/api/pedidos')]);
  const reuniones = rr.ok ? await rr.json() : [];
  const pedidos = rp.ok ? await rp.json() : [];
  if (reuniones.length) {
    const r = reuniones[0];
    $('#act-reunion').textContent = r.lugar_nombre;
    $('#act-reunion-det').textContent = new Date(r.fecha).toLocaleString('es-MX', { weekday: 'long', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }
  if (pedidos.length) {
    $('#act-compras').textContent = pedidos.length === 1 ? '1 servicio' : `${pedidos.length} servicios`;
    $('#act-compras-det').textContent = `El más reciente: ${pedidos[0].nombre}`;
  }
}

// 3) Clima (secundario): primero GPS del navegador; si la niega o tarda, por IP.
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
function consejo(c) {
  if (c.id < 600) return 'Día de lluvia: buen momento para revisar que tu sitio cargue rápido con mala señal.';
  if (c.temp >= 32) return 'Calor juarense: los bugs también salen con el calor.';
  if (c.temp <= 8) return 'Hace frío afuera; adentro tu sitio debería seguir funcionando.';
  return 'Buen clima para reunirnos en persona.';
}
const fuentes = { gps: 'por GPS', ip: 'aproximada por IP', predeterminada: 'predeterminada' };

async function clima() {
  const u = ajustes.unidades === 'f' ? '°F' : '°C';
  $('#clima-unidad').textContent = u;
  try {
    const ubic = await obtenerUbicacion();
    const r = await fetch(`/api/clima?lat=${ubic.lat}&lon=${ubic.lon}`);
    const datos = await r.json();
    if (!r.ok) throw new Error(datos.error);
    const c = datos.actual;
    $('#ubicacion').textContent = `${datos.lugar}${datos.pais ? `, ${datos.pais}` : ''} · ubicación ${fuentes[ubic.fuente]}`;
    $('#clima-icono').innerHTML = iconoClima(c.id, c.icono);        // SVG propio, nunca texto del usuario
    $('#clima-temp').textContent = temperatura(c.temp, ajustes);
    $('#clima-desc').textContent = c.descripcion;
    $('#clima-sens').textContent = `${temperatura(c.sensacion, ajustes)}${u}`;
    $('#clima-hum').textContent = `${c.humedad}%`;
    $('#clima-viento').textContent = `${c.viento} km/h`;
    $('#consejo').textContent = consejo(c);
    $('#clima').setAttribute('aria-busy', 'false');

    $('#pronostico').replaceChildren(...datos.dias.map((d) => {
      const li = document.createElement('li');
      const dia = new Date(`${d.fecha}T12:00:00`).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric' });
      li.innerHTML = `<span class="pron__dia"></span>${iconoClima(d.id, d.icono)}<span class="pron__desc"></span>
        <span class="pron__temp"><b></b> / <span></span></span><span class="pron__lluvia"></span>`;
      li.querySelector('.pron__dia').textContent = dia;
      li.querySelector('.pron__desc').textContent = d.descripcion;
      li.querySelector('.pron__temp b').textContent = `${temperatura(d.max, ajustes)}°`;
      li.querySelector('.pron__temp span').textContent = `${temperatura(d.min, ajustes)}°`;
      li.querySelector('.pron__lluvia').textContent = `Lluvia ${d.lluvia}%`;
      return li;
    }));
  } catch (err) {
    $('#ubicacion').textContent = 'No pudimos obtener tu ubicación.';
    $('#clima-desc').textContent = err.message || 'El clima no está disponible por ahora.';
    $('#clima').setAttribute('aria-busy', 'false');
  }
}

// Las tres partes cargan en paralelo: si el clima tarda, los productos no esperan.
vitrina();
actividad();
clima();
