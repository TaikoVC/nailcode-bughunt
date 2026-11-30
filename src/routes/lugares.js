import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db.js';

const router = Router();

// Solo estas categorías de Geoapify se pueden pedir (lista blanca).
const CATEGORIAS = {
  cafes: 'catering.cafe',
  restaurantes: 'catering.restaurant',
  bibliotecas: 'education.library',
  plazas: 'commercial.shopping_mall',
};

const cache = new Map();
const DIEZ_MIN = 10 * 60 * 1000;

const consulta = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lon: z.coerce.number().min(-180).max(180),
  categoria: z.enum(Object.keys(CATEGORIAS)),
  radio: z.coerce.number().int().min(500).max(5000).default(2000),
});

// GET /api/lugares?lat=..&lon=..&categoria=cafes&radio=2000
router.get('/lugares', async (req, res, next) => {
  const p = consulta.safeParse(req.query);
  if (!p.success) return res.status(400).json({ error: 'Búsqueda no válida.' });
  const { categoria, radio } = p.data;
  const lat = p.data.lat.toFixed(3);   // ~100 m: suficiente y mejora la caché
  const lon = p.data.lon.toFixed(3);
  const clave = `${categoria}:${lat},${lon}:${radio}`;
  const hit = cache.get(clave);
  if (hit && Date.now() - hit.t < DIEZ_MIN) return res.json(hit.v);

  const url = `https://api.geoapify.com/v2/places?categories=${CATEGORIAS[categoria]}`
    + `&filter=circle:${lon},${lat},${radio}&bias=proximity:${lon},${lat}&limit=20&lang=es`
    + `&apiKey=${process.env.GEOAPIFY_KEY}`;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) {
      console.error('Geoapify Places', r.status, await r.text());
      return res.status(502).json({ error: 'El servicio de lugares no respondió.' });
    }
    const datos = await r.json();
    const lugares = datos.features
      .filter((f) => f.properties.name)          // sin nombre no sirve como punto de reunión
      .map(({ properties: x }) => ({
        id: x.place_id,
        nombre: x.name,
        direccion: x.address_line2 || x.formatted,
        lat: x.lat,
        lon: x.lon,
        distancia: Math.round(x.distance ?? 0),
      }))
      .sort((a, b) => a.distancia - b.distancia);
    const v = { categoria, radio, total: lugares.length, lugares };
    cache.set(clave, { v, t: Date.now() });
    if (cache.size > 500) cache.delete(cache.keys().next().value);
    res.json(v);
  } catch (err) {
    if (err.name === 'TimeoutError') return res.status(502).json({ error: 'El servicio de lugares tardó demasiado.' });
    next(err);
  }
});

const reunion = z.object({
  lugar_nombre: z.string().trim().min(1).max(160),
  lugar_direccion: z.string().trim().max(255).optional().nullable(),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  fecha: z.coerce.date().refine((f) => {
    const dias = (f - Date.now()) / 86400000;
    return dias > 0 && dias <= 60;
  }, 'Elige una fecha futura dentro de los próximos 60 días.'),
});

// POST /api/reuniones → el cliente propone dónde y cuándo vernos
router.post('/reuniones', async (req, res, next) => {
  const p = reunion.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: p.error.issues[0].message });
  const d = p.data;
  try {
    const [r] = await pool.execute(
      'INSERT INTO reuniones (usuario_id, lugar_nombre, lugar_direccion, lat, lon, fecha) VALUES (?, ?, ?, ?, ?, ?)',
      [req.session.usuario.id, d.lugar_nombre, d.lugar_direccion ?? null, d.lat, d.lon, d.fecha],
    );
    res.status(201).json({ ok: true, id: r.insertId });
  } catch (err) { next(err); }
});

// GET /api/reuniones → solo las del usuario con sesión (nunca las de otros)
router.get('/reuniones', async (req, res, next) => {
  try {
    const [filas] = await pool.execute(
      `SELECT id, lugar_nombre, lugar_direccion, fecha, estado FROM reuniones
       WHERE usuario_id = ? AND fecha >= NOW() ORDER BY fecha LIMIT 10`,
      [req.session.usuario.id],
    );
    res.json(filas);
  } catch (err) { next(err); }
});

export default router;
