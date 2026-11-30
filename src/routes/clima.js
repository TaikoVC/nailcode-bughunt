import { Router } from 'express';
import { z } from 'zod';

const router = Router();
const OW = 'https://api.openweathermap.org/data/2.5';

// Caché en memoria: misma zona (~1 km) en 10 minutos = 0 llamadas extra a la API.
const cache = new Map();
const DIEZ_MIN = 10 * 60 * 1000;
async function conCache(clave, fn) {
  const hit = cache.get(clave);
  if (hit && Date.now() - hit.t < DIEZ_MIN) return hit.v;
  const v = await fn();
  cache.set(clave, { v, t: Date.now() });
  if (cache.size > 500) cache.delete(cache.keys().next().value); // tope de memoria
  return v;
}

async function pedir(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw Object.assign(new Error(`OpenWeather ${r.status}`), { status: r.status });
  return r.json();
}

const coords = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lon: z.coerce.number().min(-180).max(180),
});

// GET /api/clima?lat=31.7&lon=-106.4 → clima actual + pronóstico de 5 días
router.get('/clima', async (req, res, next) => {
  const p = coords.safeParse(req.query);
  if (!p.success) return res.status(400).json({ error: 'Coordenadas no válidas.' });
  const lat = p.data.lat.toFixed(2);
  const lon = p.data.lon.toFixed(2);
  const base = `lat=${lat}&lon=${lon}&units=metric&lang=es&appid=${process.env.OPENWEATHER_KEY}`;
  try {
    const datos = await conCache(`${lat},${lon}`, async () => {
      const [actual, pron, ciudad] = await Promise.all([
        pedir(`${OW}/weather?${base}`), pedir(`${OW}/forecast?${base}`), nombreCiudad(lat, lon),
      ]);
      const datos = resumir(actual, pron);
      if (ciudad) datos.lugar = ciudad; // OpenWeather da la localidad más cercana de su lista; Geoapify, la ciudad real
      return datos;
    });
    res.set('Cache-Control', 'private, max-age=600').json(datos);
  } catch (err) {
    if (err.status === 401) return res.status(502).json({ error: 'La llave de OpenWeather no es válida o aún no se activa.' });
    if (err.name === 'TimeoutError' || err.status) return res.status(502).json({ error: 'El servicio del clima no respondió.' });
    next(err);
  }
});

// Geocodificación inversa con Geoapify: coordenadas → nombre de la ciudad.
// Si falla, no rompe el clima: se usa el nombre que da OpenWeather.
async function nombreCiudad(lat, lon) {
  try {
    const url = `https://api.geoapify.com/v1/geocode/reverse?lat=${lat}&lon=${lon}&lang=es&format=json&apiKey=${process.env.GEOAPIFY_KEY}`;
    const r = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) return null;
    const x = (await r.json()).results?.[0];
    return x?.city ?? x?.county ?? null;
  } catch {
    return null;
  }
}

// Solo enviamos al navegador lo que la página usa (respuestas más ligeras).
function resumir(a, p) {
  const tz = p.city.timezone; // segundos de diferencia con UTC
  const dias = new Map();
  for (const item of p.list) {
    const local = new Date((item.dt + tz) * 1000);
    const fecha = local.toISOString().slice(0, 10);
    const d = dias.get(fecha) ?? { fecha, min: Infinity, max: -Infinity, icono: null, descripcion: null, lluvia: 0 };
    d.min = Math.min(d.min, item.main.temp_min);
    d.max = Math.max(d.max, item.main.temp_max);
    d.lluvia = Math.max(d.lluvia, item.pop ?? 0);
    const hora = local.getUTCHours();
    if (!d.icono || (hora >= 12 && hora <= 15)) { // el ícono del mediodía representa el día
      d.icono = item.weather[0].icon; d.descripcion = item.weather[0].description; d.id = item.weather[0].id;
    }
    dias.set(fecha, d);
  }
  return {
    lugar: a.name || p.city.name,
    pais: a.sys?.country,
    actual: {
      temp: Math.round(a.main.temp),
      sensacion: Math.round(a.main.feels_like),
      humedad: a.main.humidity,
      viento: Math.round(a.wind.speed * 3.6), // m/s → km/h
      descripcion: a.weather[0].description,
      icono: a.weather[0].icon,
      id: a.weather[0].id,
      amanecer: a.sys.sunrise, atardecer: a.sys.sunset, tz,
    },
    dias: [...dias.values()].slice(0, 5).map((d) => ({
      ...d, min: Math.round(d.min), max: Math.round(d.max), lluvia: Math.round(d.lluvia * 100),
    })),
  };
}

// GET /api/ubicacion/ip → ubicación aproximada cuando el usuario niega el GPS.
router.get('/ubicacion/ip', async (req, res) => {
  const ip = req.ip?.replace('::ffff:', '');
  const publica = ip && !/^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$)/.test(ip);
  const url = `https://api.geoapify.com/v1/ipinfo?${publica ? `ip=${encodeURIComponent(ip)}&` : ''}apiKey=${process.env.GEOAPIFY_KEY}`;
  try {
    const d = await conCache(`ip:${publica ? ip : 'servidor'}`, async () => {
      const r = await fetch(url, { signal: AbortSignal.timeout(6000) });
      if (!r.ok) throw new Error(`Geoapify ${r.status}`);
      return r.json();
    });
    res.json({ lat: d.location.latitude, lon: d.location.longitude, ciudad: d.city?.name ?? null, fuente: 'ip' });
  } catch {
    // Último recurso: centro de Ciudad Juárez, para que la página nunca quede vacía.
    res.json({ lat: 31.6904, lon: -106.4245, ciudad: 'Ciudad Juárez', fuente: 'predeterminada' });
  }
});

export default router;
