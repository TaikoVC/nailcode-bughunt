// Envía los formularios de acceso al servidor como JSON.
const form = document.querySelector('#form-login, #form-registro');
const aviso = document.querySelector('#aviso');
const esRegistro = form.id === 'form-registro';

function mostrar(mensaje, tipo = 'error') {
  aviso.textContent = mensaje;          // textContent: nunca interpreta HTML (evita XSS)
  aviso.className = `aviso aviso--${tipo}`;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!form.checkValidity()) { form.reportValidity(); return; }
  const boton = form.querySelector('button[type="submit"]');
  boton.disabled = true;
  mostrar('');
  try {
    const datos = Object.fromEntries(new FormData(form));
    const resp = await fetch(`/api/auth/${esRegistro ? 'registro' : 'login'}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(datos),
    });
    const json = await resp.json();
    if (!resp.ok) throw new Error(json.error || 'No se pudo completar.');
    mostrar(esRegistro ? `¡Listo, ${json.nombre}! Entrando…` : 'Entrando…', 'ok');
    location.assign('/inicio');
  } catch (err) {
    mostrar(err.message);
    boton.disabled = false;
  }
});
