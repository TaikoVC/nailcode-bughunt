// Utilidades del mapa (Leaflet + teselas oficiales de OpenStreetMap, oscurecidas con CSS).
import * as L from '/vendor/leaflet/leaflet-src.esm.js';

export { L };

export const OFICINA = { lat: 31.63512, lon: -106.410669, nombre: 'NailCode Studio', direccion: 'Local 14-B, Plaza Pinocelli' };

export function crearMapa(elemento, centro, zoom = 14) {
  const mapa = L.map(elemento, { zoomControl: true, scrollWheelZoom: false }).setView([centro.lat, centro.lon], zoom);
  // OpenStreetMap no pide llave, pero sí exige atribución y el encabezado Referer
  // (helmet lo quita por defecto, así que aquí se permite solo el origen).
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    referrerPolicy: 'strict-origin-when-cross-origin',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(mapa);
  mapa.on('focus', () => mapa.scrollWheelZoom.enable());   // la rueda solo hace zoom tras hacer clic
  mapa.on('blur', () => mapa.scrollWheelZoom.disable());
  return mapa;
}

// Marcadores con la estética de la marca (HTML propio, sin imágenes externas).
export const iconos = {
  oficina: L.divIcon({ className: 'pin pin--oficina', html: '<img src="/logo.svg" alt="">', iconSize: [44, 44], iconAnchor: [22, 22] }),
  usuario: L.divIcon({ className: 'pin pin--usuario', html: '<span></span>', iconSize: [22, 22], iconAnchor: [11, 11] }),
  lugar: L.divIcon({ className: 'pin pin--lugar', html: '<span></span>', iconSize: [16, 16], iconAnchor: [8, 8] }),
  activo: L.divIcon({ className: 'pin pin--lugar pin--activo', html: '<span></span>', iconSize: [22, 22], iconAnchor: [11, 11] }),
};

// Ubicación del usuario: GPS y, si no, aproximada por IP (igual que en Inicio).
export async function ubicarUsuario() {
  try {
    const p = await new Promise((ok, mal) => navigator.geolocation
      ? navigator.geolocation.getCurrentPosition(ok, mal, { timeout: 8000, maximumAge: 600000 })
      : mal(new Error('sin soporte')));
    return { lat: p.coords.latitude, lon: p.coords.longitude, fuente: 'gps' };
  } catch {
    return (await fetch('/api/ubicacion/ip')).json();
  }
}

export function formatoDistancia(m) {
  return m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`;
}
