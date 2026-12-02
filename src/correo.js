// Envío de correos con la API HTTP de Brevo (Render bloquea los puertos SMTP del plan gratuito).
// La llave vive solo en el servidor. Si falla un envío, se registra en consola y la app sigue.
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);   // evita HTML inyectado en el correo

export async function enviarCorreo({ para, nombre, asunto, html, texto }) {
  if (!process.env.BREVO_API_KEY || !process.env.CORREO_REMITENTE) {
    console.warn('[correo] Falta BREVO_API_KEY o CORREO_REMITENTE; no se envió:', asunto);
    return false;
  }
  try {
    const r = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: 'NailCode Studio', email: process.env.CORREO_REMITENTE },
        to: [{ email: para, name: nombre }],
        // Brevo reescribe el remitente de Gmail; así las respuestas del cliente llegan al correo de la empresa.
        replyTo: { email: process.env.CORREO_EMPRESA || process.env.CORREO_REMITENTE, name: 'NailCode Studio' },
        subject: asunto,
        htmlContent: html,
        textContent: texto,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) { console.error('[correo] Brevo respondió', r.status, await r.text()); return false; }
    return true;
  } catch (err) {
    console.error('[correo] No se pudo enviar:', err.message);
    return false;
  }
}

// Plantilla común: tablas y estilos en línea, que es lo único que respetan Gmail y Outlook.
export function plantilla({ sobretitulo, titulo, cuerpo }) {
  return `<!doctype html><html lang="es"><body style="margin:0;background:#06080f;padding:32px 12px;font-family:Arial,Helvetica,sans-serif;color:#ece6d6">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#101827;border:1px solid #2d3b56">
<tr><td style="padding:28px 32px 8px;font-family:Georgia,serif;letter-spacing:4px;font-size:12px;color:#8fe3ff;text-transform:uppercase">&#9670; ${esc(sobretitulo)}</td></tr>
<tr><td style="padding:0 32px 8px;font-family:Georgia,serif;font-size:30px;line-height:1.15;color:#ece6d6">${esc(titulo)}</td></tr>
<tr><td style="padding:8px 32px 32px;font-size:15px;line-height:1.6;color:#c9cfdb">${cuerpo}</td></tr>
<tr><td style="padding:18px 32px;border-top:1px solid #1d2739;font-size:12px;color:#9aa3b5">NailCode Studio · Local 14-B, Plaza Pinocelli, Ciudad Juárez, Chih.<br>Empresa ficticia de un proyecto escolar de la UTCJ.</td></tr>
</table></td></tr></table></body></html>`;
}

export const botonCorreo = (url, texto) =>
  `<p style="margin:24px 0"><a href="${esc(url)}" style="display:inline-block;background:#8fe3ff;color:#06080f;text-decoration:none;font-weight:bold;letter-spacing:2px;text-transform:uppercase;font-size:13px;padding:14px 26px">${esc(texto)}</a></p>`;
