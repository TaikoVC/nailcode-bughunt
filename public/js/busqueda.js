import './sesion.js';
import { L, crearMapa, iconos, OFICINA, ubicarUsuario, formatoDistancia } from './mapa.js';

const $ = (s) => document.querySelector(s);
const estado = $('#estado');
const lista = $('#resultados');
const radio = $('#radio');
const etiquetasFuente = { gps: 'tu ubicación por GPS', ip: 'tu ubicación aproximada (IP)', predeterminada: 'el centro de Ciudad Juárez' };

const yo = await ubicarUsuario();
const mapa = crearMapa($('#mapa'), yo, 14);
L.marker([yo.lat, yo.lon], { icon: iconos.usuario, title: 'Tú estás aquí', zIndexOffset: 1000 }).addTo(mapa).bindTooltip('Tú estás aquí');
L.marker([OFICINA.lat, OFICINA.lon], { icon: iconos.oficina, title: OFICINA.nombre }).addTo(mapa).bindTooltip(OFICINA.nombre);
const circulo = L.circle([yo.lat, yo.lon], { radius: Number(radio.value), color: '#8fe3ff', weight: 1, fillOpacity: 0.05 }).addTo(mapa);
const capaLugares = L.layerGroup().addTo(mapa);
const marcadores = new Map();
let lugarElegido = null;

function seleccionar(id) {
  for (const [lid, m] of marcadores) m.setIcon(lid === id ? iconos.activo : iconos.lugar);
  for (const li of lista.children) li.classList.toggle('activo', li.dataset.id === id);
  const m = marcadores.get(id);
  if (m) mapa.flyTo(m.getLatLng(), Math.max(mapa.getZoom(), 16), { duration: 0.6 });
  lista.querySelector(`[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

let peticion = 0;
async function buscar() {
  const categoria = document.querySelector('input[name="categoria"]:checked').value;
  const r = Number(radio.value);
  circulo.setRadius(r);
  mapa.fitBounds(circulo.getBounds(), { padding: [10, 10] });
  const mia = ++peticion;                       // ignora respuestas viejas si el usuario cambia rápido
  estado.textContent = 'Buscando lugares…';
  lista.replaceChildren();
  capaLugares.clearLayers(); marcadores.clear();
  try {
    const resp = await fetch(`/api/lugares?lat=${yo.lat}&lon=${yo.lon}&categoria=${categoria}&radio=${r}`);
    const datos = await resp.json();
    if (mia !== peticion) return;
    if (!resp.ok) throw new Error(datos.error);
    estado.textContent = datos.total
      ? `${datos.total} lugares a menos de ${formatoDistancia(r)} de ${etiquetasFuente[yo.fuente]}.`
      : 'No encontramos lugares de este tipo. Prueba con más distancia u otra categoría.';
    for (const l of datos.lugares) {
      const m = L.marker([l.lat, l.lon], { icon: iconos.lugar, title: l.nombre }).addTo(capaLugares);
      const etiqueta = document.createElement('span');
      etiqueta.textContent = l.nombre;   // Leaflet trata los textos como HTML: usamos un nodo para evitar XSS
      m.bindTooltip(etiqueta);
      m.on('click', () => seleccionar(l.id));
      marcadores.set(l.id, m);

      const li = document.createElement('li');
      li.dataset.id = l.id;
      li.innerHTML = '<button class="resultado" type="button"><b></b><span></span><small></small></button><button class="boton boton--fantasma boton--chico" type="button">Proponer</button>';
      li.querySelector('b').textContent = l.nombre;
      li.querySelector('span').textContent = l.direccion ?? '';
      li.querySelector('small').textContent = formatoDistancia(l.distancia);
      li.querySelector('.resultado').addEventListener('click', () => seleccionar(l.id));
      li.querySelector('.boton').addEventListener('click', () => abrirDialogo(l));
      lista.append(li);
    }
  } catch (err) {
    if (mia === peticion) estado.textContent = err.message || 'No se pudo buscar.';
  }
}

// Propuesta de reunión
const dialogo = $('#dialogo');
const aviso = $('#aviso-reunion');
function abrirDialogo(lugar) {
  lugarElegido = lugar;
  $('#dialogo-lugar').textContent = lugar.nombre;
  $('#dialogo-direccion').textContent = lugar.direccion ?? '';
  const manana = new Date(Date.now() + 86400000); manana.setHours(10, 0, 0, 0);
  const local = (d) => new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  $('#fecha').min = local(new Date());
  $('#fecha').value = local(manana);
  aviso.textContent = '';
  dialogo.showModal();
}

$('#form-reunion').addEventListener('submit', async (e) => {
  if (e.submitter?.value !== 'ok') return;           // Cancelar cierra sin enviar
  e.preventDefault();
  const fecha = new Date($('#fecha').value);
  try {
    const r = await fetch('/api/reuniones', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lugar_nombre: lugarElegido.nombre, lugar_direccion: lugarElegido.direccion,
        lat: lugarElegido.lat, lon: lugarElegido.lon, fecha: fecha.toISOString(),
      }),
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error);
    dialogo.close();
    estado.textContent = `Listo: propusiste reunirnos en ${lugarElegido.nombre}. Te confirmamos por correo.`;
    cargarReuniones();
  } catch (err) {
    aviso.className = 'aviso aviso--error';
    aviso.textContent = err.message;
  }
});

async function cargarReuniones() {
  const r = await fetch('/api/reuniones');
  if (!r.ok) return;
  const filas = await r.json();
  if (!filas.length) return;
  const ul = $('#reuniones');
  ul.replaceChildren(...filas.map((f) => {
    const li = document.createElement('li');
    li.innerHTML = '<time></time><b></b><span class="etiqueta"></span>';
    li.querySelector('time').textContent = new Date(f.fecha).toLocaleString('es-MX', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    li.querySelector('b').textContent = f.lugar_nombre;
    li.querySelector('.etiqueta').textContent = f.estado;
    return li;
  }));
}

for (const input of document.querySelectorAll('input[name="categoria"]')) input.addEventListener('change', buscar);
radio.addEventListener('input', () => { $('#radio-valor').textContent = formatoDistancia(Number(radio.value)); });
radio.addEventListener('change', buscar);

buscar();
cargarReuniones();
