import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { pool } from '../db.js';
import { enviarCorreo, plantilla, botonCorreo, esc } from '../correo.js';

const router = Router();

// Límite de intentos contra fuerza bruta.
const limiteLogin = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: 'Demasiados intentos. Espera 15 minutos.' } });
const limiteRegistro = rateLimit({ windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: 'Demasiados registros desde esta red. Intenta más tarde.' } });

const esquemaRegistro = z.object({
  nombre: z.string().trim().min(2, 'Escribe tu nombre.').max(80),
  email: z.string().trim().toLowerCase().email('Correo no válido.').max(160),
  negocio: z.string().trim().max(120).optional().or(z.literal('')),
  password: z.string().min(8, 'La contraseña necesita al menos 8 caracteres.').max(72)
    .regex(/[A-Za-z]/, 'Incluye al menos una letra.').regex(/\d/, 'Incluye al menos un número.'),
});
const esquemaLogin = z.object({
  email: z.string().trim().toLowerCase().email('Correo no válido.'),
  password: z.string().min(1, 'Escribe tu contraseña.').max(72),
});

// Hash falso para que "usuario no existe" tarde lo mismo que "contraseña incorrecta".
const HASH_FALSO = bcrypt.hashSync('no-es-una-contraseña', 12);

function iniciarSesion(req, usuario) {
  return new Promise((resolve, reject) => {
    // Nuevo id de sesión al entrar: evita la fijación de sesión.
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.usuario = { id: usuario.id, nombre: usuario.nombre, email: usuario.email };
      req.session.save((e) => (e ? reject(e) : resolve()));
    });
  });
}

router.post('/registro', limiteRegistro, async (req, res, next) => {
  const datos = esquemaRegistro.safeParse(req.body);
  if (!datos.success) return res.status(400).json({ error: datos.error.issues[0].message });
  const { nombre, email, negocio, password } = datos.data;
  try {
    const hash = await bcrypt.hash(password, 12);
    // Consulta preparada: los valores nunca se mezclan con el SQL (evita inyección).
    const [r] = await pool.execute(
      'INSERT INTO usuarios (nombre, email, negocio, password_hash) VALUES (?, ?, ?, ?)',
      [nombre, email, negocio || null, hash],
    );
    await iniciarSesion(req, { id: r.insertId, nombre, email });
    res.status(201).json({ ok: true, nombre });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Ese correo ya tiene una cuenta.' });
    next(err);
  }
});

router.post('/login', limiteLogin, async (req, res, next) => {
  const datos = esquemaLogin.safeParse(req.body);
  if (!datos.success) return res.status(400).json({ error: datos.error.issues[0].message });
  const { email, password } = datos.data;
  try {
    const [filas] = await pool.execute('SELECT id, nombre, email, password_hash FROM usuarios WHERE email = ?', [email]);
    const usuario = filas[0];
    const valida = await bcrypt.compare(password, usuario?.password_hash ?? HASH_FALSO);
    if (!usuario || !valida) return res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
    await pool.execute('UPDATE usuarios SET ultimo_acceso = NOW() WHERE id = ?', [usuario.id]);
    await iniciarSesion(req, usuario);
    res.json({ ok: true, nombre: usuario.nombre });
  } catch (err) { next(err); }
});

// ---------- Recuperación de contraseña ----------
// El enlace lleva un token firmado con HMAC: id del usuario, vencimiento (30 min) y firma.
// La firma incluye el hash actual de la contraseña, así que en cuanto se usa (o se cambia
// la contraseña) el enlace deja de servir: es de un solo uso sin guardar nada en la base.
const TREINTA_MIN = 30 * 60 * 1000;
const limiteRecuperar = rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: 'Demasiadas solicitudes. Espera 15 minutos.' } });
const limiteRestablecer = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: 'Demasiados intentos. Espera 15 minutos.' } });

function firmar(id, vence, hash) {
  return crypto.createHmac('sha256', process.env.SESSION_SECRET).update(`recuperar:${id}:${vence}:${hash}`).digest('base64url');
}

async function validarToken(token) {
  const m = /^(\d{1,10})\.(\d{13})\.([A-Za-z0-9_-]{43})$/.exec(token ?? '');
  if (!m) return null;
  const [, id, vence, firma] = m;
  if (Number(vence) < Date.now()) return null;
  const [[u]] = await pool.execute('SELECT id, nombre, email, password_hash FROM usuarios WHERE id = ?', [id]);
  if (!u) return null;
  const esperada = Buffer.from(firmar(u.id, vence, u.password_hash));
  const recibida = Buffer.from(firma);
  return esperada.length === recibida.length && crypto.timingSafeEqual(esperada, recibida) ? u : null;
}

const esquemaRecuperar = z.object({ email: z.string().trim().toLowerCase().email('Correo no válido.').max(160) });
const esquemaRestablecer = z.object({ token: z.string().max(80), nueva: esquemaRegistro.shape.password });
const MENSAJE_RECUPERAR = 'Si ese correo tiene una cuenta, te enviamos un enlace para crear una contraseña nueva. Revisa también la carpeta de spam.';

// POST /api/auth/recuperar → siempre responde lo mismo (no revela qué correos existen)
router.post('/recuperar', limiteRecuperar, async (req, res, next) => {
  const p = esquemaRecuperar.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: p.error.issues[0].message });
  try {
    const [[u]] = await pool.execute('SELECT id, nombre, email, password_hash FROM usuarios WHERE email = ?', [p.data.email]);
    res.json({ ok: true, mensaje: MENSAJE_RECUPERAR });   // se responde antes de enviar: mismo tiempo exista o no
    if (!u) return;
    // El enlace usa APP_URL y nunca el encabezado Host, que un atacante podría falsificar.
    if (!process.env.APP_URL) return console.error('[recuperar] Falta APP_URL; no se envió el enlace.');
    const vence = Date.now() + TREINTA_MIN;
    const url = `${process.env.APP_URL}/restablecer.html?t=${u.id}.${vence}.${firmar(u.id, vence, u.password_hash)}`;
    await enviarCorreo({
      para: u.email, nombre: u.nombre, asunto: 'Crea una contraseña nueva para BugHunt',
      html: plantilla({
        sobretitulo: 'Recuperar acceso', titulo: `Hola, ${u.nombre.split(' ')[0]}`,
        cuerpo: `<p>Alguien (esperamos que tú) pidió crear una contraseña nueva para tu cuenta de BugHunt.</p>
          ${botonCorreo(url, 'Crear contraseña nueva')}
          <p>El enlace sirve una sola vez y vence en 30 minutos. Si no lo pediste, ignora este correo: tu contraseña actual sigue funcionando.</p>
          <p style="font-size:12px;color:#9aa3b5;word-break:break-all">Si el botón no abre, copia esta dirección: ${esc(url)}</p>`,
      }),
      texto: `Crea tu contraseña nueva de BugHunt (vence en 30 minutos, un solo uso): ${url}\nSi no lo pediste, ignora este correo.`,
    });
  } catch (err) {
    if (!res.headersSent) return next(err);
    console.error('[recuperar]', err);
  }
});

// POST /api/auth/restablecer → valida el token, guarda la contraseña y cierra todas las sesiones
router.post('/restablecer', limiteRestablecer, async (req, res, next) => {
  const p = esquemaRestablecer.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: p.error.issues[0].message });
  try {
    const u = await validarToken(p.data.token);
    if (!u) return res.status(400).json({ error: 'El enlace ya se usó o venció. Pide uno nuevo.' });
    const hash = await bcrypt.hash(p.data.nueva, 12);
    await pool.execute('UPDATE usuarios SET password_hash = ? WHERE id = ?', [hash, u.id]);
    await pool.execute("DELETE FROM sessions WHERE CAST(JSON_EXTRACT(data, '$.usuario.id') AS UNSIGNED) = ?", [u.id]);
    res.json({ ok: true });
  } catch (err) { next(err); }
});

router.post('/logout', (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('bh.sid');
    res.json({ ok: true });
  });
});

router.get('/yo', (req, res) => {
  if (!req.session.usuario) return res.status(401).json({ error: 'Sin sesión' });
  res.json(req.session.usuario);
});

export default router;
