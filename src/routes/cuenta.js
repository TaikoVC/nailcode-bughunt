// Perfil y seguridad de la cuenta del usuario con sesión.
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { pool } from '../db.js';

const router = Router();

// Las acciones que piden la contraseña actual tienen su propio límite (fuerza bruta).
const limiteSensible = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: 'Demasiados intentos. Espera 15 minutos.' } });

const passwordNueva = z.string().min(8, 'La contraseña nueva necesita al menos 8 caracteres.').max(72)
  .regex(/[A-Za-z]/, 'Incluye al menos una letra.').regex(/\d/, 'Incluye al menos un número.');

const esquemaPerfil = z.object({
  nombre: z.string().trim().min(2, 'Escribe tu nombre.').max(80),
  negocio: z.string().trim().max(120).optional().or(z.literal('')),
  email: z.string().trim().toLowerCase().email('Correo no válido.').max(160),
  password_actual: z.string().max(72).optional(),
});
const esquemaPassword = z.object({
  actual: z.string().min(1, 'Escribe tu contraseña actual.').max(72),
  nueva: passwordNueva,
});
const esquemaConfirmar = z.object({ password: z.string().min(1, 'Escribe tu contraseña.').max(72) });

const idUsuario = (req) => req.session.usuario.id;

async function verificarPassword(id, password) {
  const [[u]] = await pool.execute('SELECT password_hash FROM usuarios WHERE id = ?', [id]);
  return u ? bcrypt.compare(password, u.password_hash) : false;
}

// Cierra todas las sesiones del usuario menos la actual (tabla de express-mysql-session).
async function cerrarOtrasSesiones(req) {
  const [r] = await pool.execute(
    `DELETE FROM sessions
     WHERE session_id <> ? AND CAST(JSON_EXTRACT(data, '$.usuario.id') AS UNSIGNED) = ?`,
    [req.sessionID, idUsuario(req)],
  );
  return r.affectedRows;
}

// GET /api/cuenta → datos del perfil y un resumen de actividad
router.get('/', async (req, res, next) => {
  try {
    const id = idUsuario(req);
    const [[u]] = await pool.execute(
      'SELECT nombre, email, negocio, creado_en, ultimo_acceso FROM usuarios WHERE id = ?', [id]);
    if (!u) return res.status(404).json({ error: 'La cuenta ya no existe.' });
    const [[r]] = await pool.execute('SELECT COUNT(*) AS n FROM reuniones WHERE usuario_id = ?', [id]);
    const [[p]] = await pool.execute(
      "SELECT COUNT(*) AS n, COALESCE(SUM(monto_centavos), 0) AS total FROM pedidos WHERE usuario_id = ? AND estado = 'pagado'", [id]);
    const [[s]] = await pool.execute(
      "SELECT COUNT(*) AS n FROM sessions WHERE CAST(JSON_EXTRACT(data, '$.usuario.id') AS UNSIGNED) = ?", [id]);
    res.json({ ...u, reuniones: r.n, compras: p.n, total_centavos: Number(p.total), sesiones: s.n });
  } catch (err) { next(err); }
});

// PATCH /api/cuenta/perfil → nombre, negocio y correo (el correo pide la contraseña actual)
router.patch('/perfil', limiteSensible, async (req, res, next) => {
  const p = esquemaPerfil.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: p.error.issues[0].message });
  const { nombre, negocio, email, password_actual } = p.data;
  const id = idUsuario(req);
  try {
    const cambiaCorreo = email !== req.session.usuario.email;
    if (cambiaCorreo && !(password_actual && await verificarPassword(id, password_actual))) {
      return res.status(401).json({ error: 'Para cambiar el correo escribe tu contraseña actual correcta.' });
    }
    await pool.execute('UPDATE usuarios SET nombre = ?, negocio = ?, email = ? WHERE id = ?',
      [nombre, negocio || null, email, id]);
    req.session.usuario = { ...req.session.usuario, nombre, email };
    res.json({ ok: true, nombre, email, negocio: negocio || null });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Ese correo ya tiene otra cuenta.' });
    next(err);
  }
});

// POST /api/cuenta/password → cambia la contraseña y cierra las demás sesiones
router.post('/password', limiteSensible, async (req, res, next) => {
  const p = esquemaPassword.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: p.error.issues[0].message });
  const id = idUsuario(req);
  try {
    if (!await verificarPassword(id, p.data.actual)) return res.status(401).json({ error: 'Tu contraseña actual no es correcta.' });
    if (p.data.actual === p.data.nueva) return res.status(400).json({ error: 'La contraseña nueva debe ser distinta.' });
    const hash = await bcrypt.hash(p.data.nueva, 12);
    await pool.execute('UPDATE usuarios SET password_hash = ? WHERE id = ?', [hash, id]);
    // Nuevo id de sesión para esta pestaña y fuera de todas las demás.
    const usuario = req.session.usuario;
    await new Promise((ok, mal) => req.session.regenerate((e) => (e ? mal(e) : ok())));
    req.session.usuario = usuario;
    await new Promise((ok, mal) => req.session.save((e) => (e ? mal(e) : ok())));
    const cerradas = await cerrarOtrasSesiones(req);
    res.json({ ok: true, cerradas });
  } catch (err) { next(err); }
});

// POST /api/cuenta/cerrar-sesiones → "cerrar sesión en los demás dispositivos"
router.post('/cerrar-sesiones', async (req, res, next) => {
  try { res.json({ ok: true, cerradas: await cerrarOtrasSesiones(req) }); } catch (err) { next(err); }
});

// DELETE /api/cuenta → elimina la cuenta (pide contraseña). Reuniones y pedidos se borran en cascada.
router.delete('/', limiteSensible, async (req, res, next) => {
  const p = esquemaConfirmar.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: p.error.issues[0].message });
  const id = idUsuario(req);
  try {
    if (!await verificarPassword(id, p.data.password)) return res.status(401).json({ error: 'La contraseña no es correcta.' });
    await cerrarOtrasSesiones(req);
    await pool.execute('DELETE FROM usuarios WHERE id = ?', [id]);
    req.session.destroy(() => {
      res.clearCookie('bh.sid');
      res.json({ ok: true });
    });
  } catch (err) { next(err); }
});

export default router;
