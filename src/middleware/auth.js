// Protege rutas: solo pasan usuarios con sesión iniciada.
export function requiereSesion(req, res, next) {
  if (req.session?.usuario) return next();
  if (req.originalUrl.startsWith('/api/')) return res.status(401).json({ error: 'Inicia sesión para continuar.' });
  return res.redirect('/login.html');
}

// Defensa CSRF: las peticiones que cambian datos deben ser JSON del mismo origen.
export function soloJsonMismoOrigen(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origen = req.get('origin');
  const esperado = `${req.protocol}://${req.get('host')}`;
  if (!req.is('application/json') || (origen && origen !== esperado)) {
    return res.status(403).json({ error: 'Petición no permitida.' });
  }
  next();
}
