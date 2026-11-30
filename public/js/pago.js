import './sesion.js';
import { pesos } from './moneda.js';

const $ = (s) => document.querySelector(s);
const id = new URLSearchParams(location.search).get('session_id');

try {
  const r = await fetch(`/api/pagos/confirmar?session_id=${encodeURIComponent(id ?? '')}`);
  const d = await r.json();
  if (!r.ok) throw new Error(d.error);
  if (!d.pagado) throw new Error('Stripe aún no confirma el pago. Recarga en unos segundos.');
  $('#titulo').textContent = '¡Pago recibido!';
  $('#detalle').textContent = 'Gracias por confiar en NailCode Studio. Te escribimos en menos de 24 horas para empezar.';
  $('#r-producto').textContent = d.producto;
  $('#r-monto').textContent = `${pesos(d.monto_centavos)}${d.periodo === 'mensual' ? ' / mes' : ''}`;
  $('#r-folio').textContent = `#${String(d.folio).padStart(5, '0')}`;
  $('#datos').hidden = false;
} catch (err) {
  $('#titulo').textContent = 'No pudimos confirmar el pago';
  $('#detalle').textContent = err.message;
}
$('#recibo').setAttribute('aria-busy', 'false');
