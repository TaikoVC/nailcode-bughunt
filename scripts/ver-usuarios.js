// Muestra los usuarios registrados y cómo quedó guardada su contraseña: npm run db:usuarios
import 'dotenv/config';
import { pool } from '../src/db.js';

const [filas] = await pool.query(
  'SELECT id, nombre, email, password_hash, creado_en FROM usuarios ORDER BY id DESC LIMIT 10');
console.table(filas.map((u) => ({
  id: u.id,
  nombre: u.nombre,
  email: u.email,
  hash: `${u.password_hash.slice(0, 20)}…`,
  largo: u.password_hash.length,
  creado: u.creado_en.toLocaleString('es-MX'),
})));
await pool.end();
