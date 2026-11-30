const resp = await fetch('/api/auth/yo');
if (!resp.ok) location.assign('/login.html');
const yo = await resp.json();
document.querySelector('#saludo').textContent = `Hola, ${yo.nombre}`;
document.querySelector('#salir').addEventListener('click', async () => {
  await fetch('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  location.assign('/login.html');
});
