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
      if (r.affectedRows === 1) {                       // sin await: la página no espera a los correos
        enviarTicket(req.session.usuario, pedido, sesion.id);
        avisarEmpresa(`Nueva compra #${String(pedido.id).padStart(5, '0')}: ${pedido.nombre}`, [
          ['Cliente', `${req.session.usuario.nombre} <${req.session.usuario.email}>`],
          ['Servicio', `${pedido.nombre}${pedido.periodo === 'mensual' ? ' (mensual)' : ''}`],
          ['Total', `${pesos(pedido.monto_centavos)} MXN`],
          ['Stripe', sesion.id.slice(-12)],
        ]);
      }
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

// Copia interna de cada movimiento al correo de la empresa (CORREO_EMPRESA o, si no existe, el remitente).
function avisarEmpresa(asunto, datos) {
  const para = process.env.CORREO_EMPRESA || process.env.CORREO_REMITENTE;
  if (!para) return;
  const filas = datos.map(([k, v]) => `<tr><td style="padding:8px 0;border-bottom:1px solid #1d2739;color:#9aa3b5;font-size:13px">${esc(k)}</td><td align="right" style="padding:8px 0;border-bottom:1px solid #1d2739;color:#ece6d6">${esc(v)}</td></tr>`).join('');
  enviarCorreo({
    para, nombre: 'NailCode Studio', asunto: `[BugHunt] ${asunto}`,
    html: plantilla({ sobretitulo: 'Aviso interno', titulo: asunto, cuerpo: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${filas}</table>` }),
    texto: datos.map(([k, v]) => `${k}: ${v}`).join('\n'),
  }).catch((err) => console.error('[aviso empresa]', err));
}

// ---------- Suscripciones (mantenimiento y BugHunt Pro) ----------
// Política, la habitual en servicios mensuales: se cancela cuando el cliente quiera, sin penalización;
// el servicio sigue hasta el final del mes ya pagado y ya no se renueva; no hay reembolso parcial;
// mientras no llegue esa fecha se puede reactivar. Stripe es la fuente de verdad del estado.
const fechaLarga = (seg) => new Date(seg * 1000).toLocaleDateString('es-MX', { timeZone: 'America/Ciudad_Juarez', day: 'numeric', month: 'long', year: 'numeric' });

async function suscripcionDe(pedido) {
  const sesion = await stripe.checkout.sessions.retrieve(pedido.stripe_session_id, { expand: ['subscription'] });
  const sub = sesion.subscription;
  if (!sub || typeof sub !== 'object') return null;
  const fin = sub.items?.data?.[0]?.current_period_end ?? sub.current_period_end ?? sub.cancel_at;
  return { id: sub.id, estado: sub.status, cancelada: Boolean(sub.cancel_at_period_end || sub.cancel_at), fin };
}

async function pedidoMensual(req, folio) {
  const [[p]] = await pool.execute(
    `SELECT p.id, p.stripe_session_id, p.monto_centavos, pr.nombre, pr.periodo FROM pedidos p
     JOIN productos pr ON pr.id = p.producto_id
     WHERE p.id = ? AND p.usuario_id = ? AND p.estado = 'pagado' AND pr.periodo = 'mensual'`,
    [folio, req.session.usuario.id]);
  return p;
}

// GET /api/suscripciones → las suscripciones del usuario con su estado real en Stripe
router.get('/suscripciones', async (req, res, next) => {
  try {
    const [filas] = await pool.execute(
      `SELECT p.id, p.stripe_session_id, p.monto_centavos, pr.nombre FROM pedidos p
       JOIN productos pr ON pr.id = p.producto_id
       WHERE p.usuario_id = ? AND p.estado = 'pagado' AND pr.periodo = 'mensual' AND p.stripe_session_id IS NOT NULL
       ORDER BY p.creado_en DESC LIMIT 10`, [req.session.usuario.id]);
    const lista = await Promise.all(filas.map(async (f) => {
      const s = await suscripcionDe(f).catch(() => null);
      return s && { folio: f.id, nombre: f.nombre, monto_centavos: f.monto_centavos, estado: s.estado, cancelada: s.cancelada, fin: s.fin };
    }));
    res.json(lista.filter(Boolean));
  } catch (err) { next(err); }
});

const folioValido = z.coerce.number().int().positive().max(4294967295);

// POST /api/suscripciones/:folio/cancelar → no se renueva al terminar el mes pagado
// POST /api/suscripciones/:folio/reanudar → deshace la cancelación antes de esa fecha
for (const accion of ['cancelar', 'reanudar']) {
  router.post(`/suscripciones/:folio/${accion}`, async (req, res, next) => {
    const folio = folioValido.safeParse(req.params.folio);
    if (!folio.success) return res.status(400).json({ error: 'Folio no válido.' });
    try {
      const pedido = await pedidoMensual(req, folio.data);
      if (!pedido) return res.status(404).json({ error: 'No encontramos esa suscripción en tu cuenta.' });
      const s = await suscripcionDe(pedido);
      if (!s || !['active', 'trialing', 'past_due'].includes(s.estado)) return res.status(409).json({ error: 'Esa suscripción ya terminó.' });
      const cancelar = accion === 'cancelar';
      if (s.cancelada === cancelar) return res.status(409).json({ error: cancelar ? 'Ya estaba cancelada.' : 'Ya estaba activa.' });
      await stripe.subscriptions.update(s.id, { cancel_at_period_end: cancelar });
      const fecha = fechaLarga(s.fin);
      const u = req.session.usuario;
      const nombre = u.nombre.split(' ')[0];
      enviarCorreo({
        para: u.email, nombre: u.nombre,
        asunto: cancelar ? `Cancelaste ${pedido.nombre} · NailCode Studio` : `Reactivaste ${pedido.nombre} · NailCode Studio`,
        html: plantilla({
          sobretitulo: cancelar ? 'Suscripción cancelada' : 'Suscripción reactivada',
          titulo: cancelar ? `Listo, ${nombre}` : `Qué bueno que sigues, ${nombre}`,
          cuerpo: cancelar
            ? `<p>Cancelaste <b>${esc(pedido.nombre)}</b> (folio #${String(pedido.id).padStart(5, '0')}). No hay penalización: el servicio sigue activo hasta el <b>${esc(fecha)}</b> y después ya no se renueva ni se te cobra.</p><p>Si cambias de opinión antes de esa fecha, puedes reactivarla desde Productos en BugHunt.</p>`
            : `<p>Reactivaste <b>${esc(pedido.nombre)}</b> (folio #${String(pedido.id).padStart(5, '0')}). Se renovará normalmente el <b>${esc(fecha)}</b>.</p>`,
        }),
        texto: cancelar
          ? `Cancelaste ${pedido.nombre}. Sigue activo hasta el ${fecha} y después ya no se renueva.`
          : `Reactivaste ${pedido.nombre}. Se renovará el ${fecha}.`,
      }).catch((err) => console.error('[suscripción]', err));
      avisarEmpresa(`${cancelar ? 'Cancelación' : 'Reactivación'} #${String(pedido.id).padStart(5, '0')}: ${pedido.nombre}`, [
        ['Cliente', `${u.nombre} <${u.email}>`], ['Servicio', pedido.nombre],
        [cancelar ? 'Activo hasta' : 'Próxima renovación', fecha],
      ]);
      res.json({ ok: true, cancelada: cancelar, fin: s.fin });
    } catch (err) { next(err); }
  });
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
