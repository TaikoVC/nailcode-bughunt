// Formularios de "Olvidé mi contraseña" y "Contraseña nueva".
const aviso = document.querySelector('#aviso');
function mostrar(mensaje, tipo = 'error') {
  aviso.textContent = mensaje;          // textContent: nunca interpreta HTML
  aviso.className = `aviso aviso--${tipo}`;
}
async function enviar(url, datos) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) });
  const json = await r.json();
  if (!r.ok) throw new Error(json.error || 'No se pudo completar.');
  return json;
}

const formRecuperar = document.querySelector('#form-recuperar');
formRecuperar?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!formRecuperar.checkValidity()) { formRecuperar.reportValidity(); return; }
  const boton = formRecuperar.querySelector('button');
  boton.disabled = true;
  try {
    const d = await enviar('/api/auth/recuperar', { email: formRecuperar.email.value });
    mostrar(d.mensaje, 'ok');
  } catch (err) {
    mostrar(err.message);
    boton.disabled = false;
  }
});

const formRestablecer = document.querySelector('#form-restablecer');
if (formRestablecer) {
  // El token se lee una vez y se borra de la barra de direcciones (no queda en el historial).
  const token = new URLSearchParams(location.search).get('t');
  history.replaceState(null, '', location.pathname);
  if (!token) mostrar('Este enlace no es válido. Pide uno nuevo desde "¿Olvidaste tu contraseña?".');
  formRestablecer.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!formRestablecer.checkValidity()) { formRestablecer.reportValidity(); return; }
    if (formRestablecer.nueva.value !== formRestablecer.confirmar.value) { mostrar('Las contraseñas no coinciden.'); return; }
    const boton = formRestablecer.querySelector('button');
    boton.disabled = true;
    try {
      await enviar('/api/auth/restablecer', { token, nueva: formRestablecer.nueva.value });
      mostrar('Listo. Ya puedes entrar con tu contraseña nueva.', 'ok');
      setTimeout(() => location.assign('/login.html'), 1800);
    } catch (err) {
      mostrar(err.message);
      boton.disabled = false;
    }
  });
}
