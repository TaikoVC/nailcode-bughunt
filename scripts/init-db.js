// Crea las tablas y carga los productos: npm run db:init
import 'dotenv/config';
import fs from 'node:fs';
import mysql from 'mysql2/promise';

const sql = fs.readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');
const conn = await mysql.createConnection({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  ssl: process.env.DB_SSL === 'true'
    ? { ca: fs.readFileSync(new URL('../certs/ca.pem', import.meta.url)) }
    : undefined,
  multipleStatements: true, // solo en este script, nunca en el servidor
});
await conn.query(sql);
const [tablas] = await conn.query('SHOW TABLES');
console.log('Tablas listas:', tablas.map((t) => Object.values(t)[0]).join(', '));
await conn.end();
