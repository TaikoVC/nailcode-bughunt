import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import session from 'express-session';
import MySQLStoreFactory from 'express-mysql-session';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from './src/db.js';
import authRoutes from './src/routes/auth.js';
import climaRoutes from './src/routes/clima.js';
import lugaresRoutes from './src/routes/lugares.js';
import productosRoutes from './src/routes/productos.js';
import cuentaRoutes from './src/routes/cuenta.js';
import { requiereSesion, soloJsonMismoOrigen } from './src/middleware/auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;
const enProduccion = process.env.NODE_ENV === 'production';

if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
  throw new Error('Falta SESSION_SECRET (mínimo 32 caracteres) en .env');
}

app.disable('x-powered-by');
if (enProduccion) app.set('trust proxy', 1); // Render pone un proxy HTTPS delante
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      // Permite solo las imágenes del mapa oscuro de CARTO (basado en OpenStreetMap).
      'img-src': ["'self'", 'data:', 'https://tile.openstreetmap.org'],
      // Fuentes y estilos solo de nuestro servidor (ya no se usa Google Fonts).
      'font-src': ["'self'"],
      'style-src': ["'self'", "'unsafe-inline'"],
    },
  },
}));
app.use(compression());
app.use(express.json({ limit: '10kb' }));

// Sesiones guardadas en MySQL (sobreviven a reinicios del servidor).
const MySQLStore = MySQLStoreFactory(session);
app.use(session({
  name: 'bh.sid',
  secret: process.env.SESSION_SECRET,
  store: new MySQLStore({ clearExpired: true }, pool),
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: enProduccion, maxAge: 8 * 60 * 60 * 1000 },
}));

app.use('/api', soloJsonMismoOrigen);
app.use('/api/auth', authRoutes);
app.use(['/api/clima', '/api/ubicacion', '/api/lugares', '/api/reuniones', '/api/productos', '/api/pagos', '/api/pedidos', '/api/suscripciones'], requiereSesion);
app.use('/api', climaRoutes);
app.use('/api', lugaresRoutes);
app.use('/api', productosRoutes);
app.use('/api/cuenta', requiereSesion, cuentaRoutes);

app.get('/api/salud', (req, res) => {
  res.json({ ok: true, servicio: 'BugHunt', hora: new Date().toISOString() });
});

// Páginas privadas: viven en /views y solo se entregan con sesión.
const privadas = {
  '/inicio': 'inicio.html',
  '/busqueda': 'busqueda.html',
  '/productos': 'productos.html',
  '/acerca': 'acerca.html',
  '/pago-exitoso': 'pago-exitoso.html',
  '/perfil': 'perfil.html',
  '/ajustes': 'ajustes.html',
};
for (const [ruta, archivo] of Object.entries(privadas)) {
  app.get(ruta, requiereSesion, (req, res) => res.sendFile(path.join(__dirname, 'views', archivo)));
}

// Leaflet se sirve desde nuestro servidor (no desde un CDN externo): menos riesgo y CSP más estricta.
app.use('/vendor/leaflet', express.static(path.join(__dirname, 'node_modules/leaflet/dist'), { maxAge: '7d' }));
// Fuentes: nunca cambian de contenido, así que se guardan un año en el navegador.
app.use('/fuentes', express.static(path.join(__dirname, 'public/fuentes'), { maxAge: '365d', immutable: true }));
// En desarrollo sin caché (ves tus cambios al instante); en producción 10 min + ETag.
app.use(express.static(path.join(__dirname, 'public'), { maxAge: enProduccion ? '10m' : 0 }));

app.use((req, res) => res.status(404).json({ error: 'No encontrado' }));

// Errores: al usuario un mensaje genérico, el detalle solo en la consola del servidor.
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Algo falló de nuestro lado. Intenta de nuevo.' });
});

app.listen(PORT, () => console.log(`BugHunt corriendo en http://localhost:${PORT}`));
