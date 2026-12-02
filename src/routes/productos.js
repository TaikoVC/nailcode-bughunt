import { Router } from 'express';
import Stripe from 'stripe';
import { z } from 'zod';
import { pool } from '../db.js';
import { enviarCorreo, plantilla, esc } from '../correo.js';

const router = Router();
// Cliente de Stripe con fetch nativo de Node. La llave secreta (sk_test_...) vive solo en el servidor.
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, { httpClient: Stripe.createFetchHttpClient() });

// GET /api/productos → catálogo desde MySQL (el precio nunca lo decide el navegador)
router.get('/productos', async (req, res, next) => {
  try {
    const [filas] = await pool.query(
      'SELECT slug, nombre, descripcion, modelo, precio_centavos, periodo FROM productos WHERE activo = 1 ORDER BY id');
    res.set('Cache-Control', 'private, max-age=300').json(filas);
  } catch (err) { next(err); }
});

const compra = z.object({ slug: z.string().regex(/^[a-z0-9-]{3,60}$/) });

function urlBase(req) {
  return process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
}

// POST /api/pagos/checkout → crea el pedido y la sesión de pago de Stripe (modo de pruebas)
router.post('/pagos/checkout', async (req, res, next) => {
  const p = compra.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: 'Producto no válido.' });
  try {
    const [[producto]] = await pool.execute('SELECT * FROM productos WHERE slug = ? AND activo = 1', [p.data.slug]);
    if (!producto) return res.status(404).json({ error: 'Ese producto no existe.' });

    const [r] = await pool.execute(
      'INSERT INTO pedidos (usuario_id, producto_id, monto_centavos) VALUES (?, ?, ?)',
      [req.session.usuario.id, producto.id, producto.precio_centavos],
    );
    const pedidoId = r.insertId;
    const mensual = producto.periodo === 'mensual';
    const base = urlBase(req);

    const sesion = await stripe.checkout.sessions.create({
      mode: mensual ? 'subscription' : 'payment',
      client_reference_id: String(pedidoId),
      customer_email: req.session.usuario.email,
      locale: 'es',
      line_items: [{
        quantity: 1,
        price_data: {
          currency: 'mxn',
          unit_amount: producto.precio_centavos,
          product_data: { name: `${producto.nombre} · NailCode Studio`, description: producto.descripcion },
          ...(mensual ? { recurring: { interval: 'month' } } : {}),
        },
      }],
      metadata: { pedido_id: String(pedidoId), producto: producto.slug },
      success_url: `${base}/pago-exitoso?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${base}/productos?pago=cancelado`,
    });
    await pool.execute('UPDATE pedidos SET stripe_session_id = ? WHERE id = ?', [sesion.id, pedidoId]);
    res.status(201).json({ url: sesion.url });
  } catch (err) {
    if (err.type === 'StripeAuthenticationError') return res.status(502).json({ error: 'La llave de Stripe no es válida.' });
    next(err);
  }
});

// GET /api/pagos/confirmar?session_id=cs_test_... → verifica con Stripe (no con lo que diga el navegador)
router.get('/pagos/confirmar', async (req, res, next) => {
  const id = String(req.query.session_id || '');
  if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(id)) return res.status(400).json({ error: 'Pago no válido.' });
  try {
    const [[pedido]] = await pool.execute(
      `SELECT p.id, p.estado, p.monto_centavos, p.creado_en, pr.nombre, pr.periodo FROM pedidos p
       JOIN productos pr ON pr.id = p.producto_id
       WHERE p.stripe_session_id = ? AND p.usuario_id = ?`,
      [id, req.session.usuario.id],
    );
    if (!pedido) return res.status(404).json({ error: 'No encontramos ese pago en tu cuenta.' });

    const sesion = await stripe.checkout.sessions.retrieve(id);
    const pagado = sesion.payment_status === 'paid' && sesion.client_reference_id === String(pedido.id);
    if (pagado && pedido.estado !== 'pagado') {
      // Solo la petición que realmente cambia el estado manda el ticket (evita correos duplicados si se recarga).
      const [r] = await pool.execute("UPDATE pedidos SET estado = 'pagado' WHERE id = ? AND estado <> 'pagado'", [pedido.id]);
      if (r.affectedRows === 1) enviarTicket(req.session.usuario, pedido, sesion.id);   // sin await: la página no espera al correo
    }
    res.json({ pagado, producto: pedido.nombre, monto_centavos: pedido.monto_centavos, periodo: pedido.periodo, folio: pedido.id });
  } catch (err) { next(err); }
});

// Ticket de compra por correo. Los precios ya incluyen IVA (16 %): se desglosa a partir del total.
const pesos = (c) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(c / 100);
function enviarTicket(usuario, pedido, stripeId) {
  const total = pedido.monto_centavos;
  const subtotal = Math.round(total / 1.16);
  const folio = `#${String(pedido.id).padStart(5, '0')}`;
  const fecha = new Date().toLocaleString('es-MX', { timeZone: 'America/Ciudad_Juarez', dateStyle: 'long', timeStyle: 'short' });
  const mensual = pedido.periodo === 'mensual';
  const fila = (k, v, fuerte = false) => `<tr><td style="padding:10px 0;border-bottom:1px solid #1d2739;color:#9aa3b5;font-size:13px">${esc(k)}</td>
    <td align="right" style="padding:10px 0;border-bottom:1px solid #1d2739;${fuerte ? 'font-size:18px;font-weight:bold;color:#ece6d6' : 'color:#ece6d6'}">${esc(v)}</td></tr>`;
  const html = plantilla({
    sobretitulo: `Ticket de compra ${folio}`,
    titulo: '¡Gracias por tu compra!',
    cuerpo: `<p>Hola, ${esc(usuario.nombre.split(' ')[0])}. Recibimos tu pago; te escribimos en menos de 24 horas para empezar.</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0">
        ${fila('Folio', folio)}${fila('Fecha', fecha)}${fila('Cliente', usuario.nombre)}
        ${fila('Servicio', `${pedido.nombre}${mensual ? ' (mensual)' : ''}`)}
        ${fila('Subtotal', pesos(subtotal))}${fila('IVA 16 %', pesos(total - subtotal))}
        ${fila(mensual ? 'Total por mes' : 'Total', `${pesos(total)} MXN`, true)}
      </table>
      <p style="font-size:12px;color:#9aa3b5">Pago procesado por Stripe en modo de prueba (no se hizo ningún cargo real). Referencia: ${esc(stripeId.slice(-12))}</p>`,
  });
  const texto = `Ticket ${folio} · ${fecha}\nServicio: ${pedido.nombre}\nSubtotal: ${pesos(subtotal)}\nIVA 16 %: ${pesos(total - subtotal)}\nTotal: ${pesos(total)} MXN${mensual ? ' por mes' : ''}`;
  enviarCorreo({ para: usuario.email, nombre: usuario.nombre, asunto: `Tu ticket de compra ${folio} · NailCode Studio`, html, texto })
    .catch((err) => console.error('[ticket]', err));
}

// GET /api/pedidos → historial de compras del usuario
router.get('/pedidos', async (req, res, next) => {
  try {
    const [filas] = await pool.execute(
      `SELECT p.id, pr.nombre, p.monto_centavos, pr.periodo, p.estado, p.creado_en FROM pedidos p
       JOIN productos pr ON pr.id = p.producto_id
       WHERE p.usuario_id = ? AND p.estado = 'pagado' ORDER BY p.creado_en DESC LIMIT 20`,
      [req.session.usuario.id],
    );
    res.json(filas);
  } catch (err) { next(err); }
});

export default router;
