import './sesion.js';
import { leerAjustes, guardarAjustes } from './ajustes-locales.js';

const $ = (s) => document.querySelector(s);

// Pantalla: se aplica y guarda al instante, sin botón de "guardar".
const actuales = leerAjustes();
$('#a-ambiente').checked = actuales.ambiente;
document.querySelector(`input[name="texto"][value="${actuales.texto}"]`).checked = true;
document.querySelector(`input[name="unidades"][value="${actuales.unidades}"]`).checked = true;

let temporizador;
function guardar() {
  guardarAjustes({
    ambiente: $('#a-ambiente').checked,
    texto: document.querySelector('input[name="texto"]:checked').value,
    unidades: document.querySelector('input[name="unidades"]:checked').value,
  });
  const aviso = $('#aviso-pantalla');
  aviso.textContent = 'Guardado en este dispositivo.';
  clearTimeout(temporizador);
  temporizador = setTimeout(() => { aviso.textContent = ''; }, 2500);
}
for (const input of document.querySelectorAll('.ajustes input')) input.addEventListener('change', guardar);
// Las partículas se crean al cargar la página: al reactivarlas, se recarga para verlas.
$('#a-ambiente').addEventListener('change', (e) => { if (e.target.checked) location.reload(); });

// Seguridad: sesiones abiertas
const avisoSeg = $('#aviso-seguridad');
async function contarSesiones() {
  const r = await fetch('/api/cuenta');
  if (!r.ok) return;
  const { sesiones } = await r.json();
  $('#sesiones-texto').textContent = sesiones > 1
    ? `Tienes ${sesiones} sesiones abiertas, contando esta.`
    : 'Solo tienes abierta esta sesión.';
  $('#btn-sesiones').disabled = sesiones <= 1;
}
$('#btn-sesiones').addEventListener('click', async (e) => {
  e.currentTarget.disabled = true;
  const r = await fetch('/api/cuenta/cerrar-sesiones', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  const d = await r.json();
  avisoSeg.className = `aviso aviso--${r.ok ? 'ok' : 'error'}`;
  avisoSeg.textContent = r.ok ? `Listo: cerramos ${d.cerradas} ${d.cerradas === 1 ? 'sesión' : 'sesiones'}.` : d.error;
  contarSesiones();
});
contarSesiones();

// Eliminar cuenta: confirmación con contraseña en un diálogo.
const dialogo = $('#dialogo-eliminar');
$('#btn-eliminar').addEventListener('click', () => { $('#aviso-eliminar').textContent = ''; dialogo.showModal(); });
$('#form-eliminar').addEventListener('submit', async (e) => {
  if (e.submitter?.value !== 'ok') return;
  e.preventDefault();
  const aviso = $('#aviso-eliminar');
  const password = $('#e-password').value;
  if (!password) { aviso.className = 'aviso aviso--error'; aviso.textContent = 'Escribe tu contraseña.'; return; }
  e.submitter.disabled = true;
  try {
    const r = await fetch('/api/cuenta', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error);
    localStorage.removeItem('bh.ajustes');
    location.assign('/login.html');
  } catch (err) {
    aviso.className = 'aviso aviso--error';
    aviso.textContent = err.message;
    e.submitter.disabled = false;
  }
});
