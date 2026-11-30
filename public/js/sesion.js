// Común a todas las páginas privadas: usuario, menú activo, menú móvil y salir.
async function cargarUsuario() {
  const r = await fetch('/api/auth/yo');
  if (!r.ok) { location.assign('/login.html'); throw new Error('sin sesión'); }
  return r.json();
}

export const usuario = await cargarUsuario();
document.querySelector('#nombre-usuario').textContent = usuario.nombre;

for (const a of document.querySelectorAll('.barra__nav a')) {
  if (a.getAttribute('href') === location.pathname) a.setAttribute('aria-current', 'page');
}

const btnMenu = document.querySelector('#btn-menu');
btnMenu.addEventListener('click', () => {
  const abierto = btnMenu.getAttribute('aria-expanded') === 'true';
  btnMenu.setAttribute('aria-expanded', String(!abierto));
  document.querySelector('.barra').classList.toggle('barra--abierta', !abierto);
});

document.querySelector('#salir').addEventListener('click', async () => {
  await fetch('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  location.assign('/login.html');
});
