import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { pool } from '../db.js';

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
