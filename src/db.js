import fs from 'node:fs';
import mysql from 'mysql2/promise';

// Aiven exige conexión cifrada (TLS) y entrega un certificado CA público.
const ssl = process.env.DB_SSL === 'true'
  ? { ca: fs.readFileSync(new URL('../certs/ca.pem', import.meta.url)) }
  : undefined;

// Un "pool" reutiliza conexiones en lugar de abrir una por petición (rendimiento).
export const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  ssl,
  connectionLimit: 5,
  charset: 'utf8mb4',
  timezone: 'Z',        // fechas siempre en UTC; el navegador las muestra en hora local
});
