// Catálogo compartido por Inicio y Productos: datos, agrupación y pago.
import { pesos } from './moneda.js';

// Agrupamos el catálogo por modelo de negocio (el mismo del BMC).
export const MODELOS = {
  venta_directa: { num: 'I', titulo: 'Proyectos', nota: 'Venta directa · pago único' },
  producto_servicio: { num: 'II', titulo: 'Mantenimiento', nota: 'Producto como servicio · mensual' },
  suscripcion: { num: 'III', titulo: 'BugHunt', nota: 'Suscripción · mensual' },
};
export const RECOMENDADO = 'mantenimiento-plus';

export async function cargarProductos() {
  const r = await fetch('/api/productos');
  if (!r.ok) throw new Error('No se pudo cargar el catálogo.');
  return r.json();
}

export const periodo = (p) => (p.periodo === 'mensual' ? '/ mes' : 'pago único');

// Abre la página de pago de Stripe. El precio lo decide el servidor, nunca el navegador.
export async function contratar(slug, boton, aviso) {
  const texto = boton.textContent;
  boton.disabled = true;
  boton.textContent = 'Abriendo pago seguro…';
  try {
    const r = await fetch('/api/pagos/checkout', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slug }),
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error);
    location.assign(d.url);
  } catch (err) {
    aviso.className = 'aviso aviso--error';
    aviso.textContent = err.message || 'No se pudo iniciar el pago.';
    boton.disabled = false;
    boton.textContent = texto;
  }
}

// Tarjeta de producto. Todo texto que viene de la base de datos entra con textContent (evita XSS).
export function tarjetaProducto(p, aviso, { compacta = false } = {}) {
  const destacado = p.slug === RECOMENDADO;
  const art = document.createElement('article');
  art.id = `p-${p.slug}`;
  art.className = `producto marco${destacado ? ' producto--destacado' : ''}${compacta ? ' producto--compacto' : ''}`;
  art.innerHTML = `${destacado ? '<span class="producto__sello">Recomendado</span>' : ''}
    <h3></h3><p class="producto__desc"></p>
    <p class="producto__precio"><b></b><span></span></p>
    <button class="boton${destacado ? '' : ' boton--fantasma'}" type="button">Contratar</button>`;
  art.querySelector('h3').textContent = p.nombre;
  art.querySelector('.producto__desc').textContent = p.descripcion;
  art.querySelector('.producto__precio b').textContent = pesos(p.precio_centavos);
  art.querySelector('.producto__precio span').textContent = periodo(p);
  const btn = art.querySelector('button');
  btn.addEventListener('click', () => contratar(p.slug, btn, aviso));
  return art;
}
