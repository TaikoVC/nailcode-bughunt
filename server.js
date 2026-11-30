import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

app.disable('x-powered-by');                 // no revelar que usamos Express
app.use(helmet());                           // cabeceras de seguridad (CSP, etc.)
app.use(compression());                      // respuestas comprimidas (rendimiento)
app.use(express.json({ limit: '10kb' }));    // evita cuerpos gigantes
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));

app.get('/api/salud', (req, res) => {
  res.json({ ok: true, servicio: 'BugHunt', hora: new Date().toISOString() });
});

app.use((req, res) => res.status(404).json({ error: 'No encontrado' }));

app.listen(PORT, () => console.log(`BugHunt corriendo en http://localhost:${PORT}`));