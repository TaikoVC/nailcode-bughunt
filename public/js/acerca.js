import './sesion.js';
import { L, crearMapa, iconos, OFICINA } from './mapa.js';

const mapa = crearMapa(document.querySelector('#mapa'), OFICINA, 16);
L.marker([OFICINA.lat, OFICINA.lon], { icon: iconos.oficina, title: OFICINA.nombre })
  .addTo(mapa)
  .bindPopup(`<strong>${OFICINA.nombre}</strong><br>${OFICINA.direccion}`)   // texto fijo nuestro
  .openPopup();
