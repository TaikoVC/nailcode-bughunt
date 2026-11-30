// Revisa tu archivo .env sin mostrar las llaves: node scripts/verificar-env.js
import 'dotenv/config';
import fs from 'node:fs';

const ok = (m) => console.log(`  OK     ${m}`);
const mal = (m) => console.log(`  REVISA ${m}`);
const e = process.env;

console.log('\nFormato');
for (const k of ['PORT', 'SESSION_SECRET', 'DB_HOST', 'DB_PORT', 'DB_USER', 'DB_PASSWORD', 'DB_NAME', 'OPENWEATHER_KEY', 'GEOAPIFY_KEY', 'STRIPE_SECRET_KEY']) {
  const v = e[k];
  if (!v) mal(`${k} está vacío`);
  else if (/^\s|\s$|^["']/.test(v)) mal(`${k} tiene espacios o comillas de más`);
  else ok(`${k} tiene valor (${v.length} caracteres)`);
}
if ((e.SESSION_SECRET || '').length < 32) mal('SESSION_SECRET debe tener al menos 32 caracteres');
if (e.DB_PORT && !/^\d+$/.test(e.DB_PORT)) mal('DB_PORT debe ser solo números');
if (e.STRIPE_SECRET_KEY && !e.STRIPE_SECRET_KEY.startsWith('sk_test_')) mal('STRIPE_SECRET_KEY debe empezar con sk_test_ (modo de pruebas)');

console.log('\nConexiones');
async function probar(nombre, url, opciones) {
  try {
    const r = await fetch(url, opciones);
    r.ok ? ok(`${nombre} acepta tu llave`) : mal(`${nombre} respondió ${r.status} (llave incorrecta o aún no activa)`);
  } catch (err) { mal(`${nombre}: sin conexión (${err.message})`); }
}
await probar('OpenWeather', `https://api.openweathermap.org/data/2.5/weather?q=Ciudad%20Juarez,MX&appid=${e.OPENWEATHER_KEY}`);
await probar('Geoapify', `https://api.geoapify.com/v1/ipinfo?apiKey=${e.GEOAPIFY_KEY}`);
await probar('Stripe', 'https://api.stripe.com/v1/balance', { headers: { Authorization: `Bearer ${e.STRIPE_SECRET_KEY}` } });

try {
  const mysql = (await import('mysql2/promise')).default;
  const ca = new URL('../certs/ca.pem', import.meta.url);
  const conn = await mysql.createConnection({
    host: e.DB_HOST, port: Number(e.DB_PORT), user: e.DB_USER, password: e.DB_PASSWORD, database: e.DB_NAME,
    ssl: fs.existsSync(ca) ? { ca: fs.readFileSync(ca) } : { rejectUnauthorized: true }, connectTimeout: 10000,
  });
  const [[fila]] = await conn.query('SELECT VERSION() AS v');
  ok(`MySQL conectado (versión ${fila.v})`);
  await conn.end();
} catch (err) {
  err.code === 'ERR_MODULE_NOT_FOUND' ? console.log('  ...    MySQL se prueba en el paso 3, al instalar mysql2')
    : mal(`MySQL: ${err.code || err.message}`);
}
console.log('');
