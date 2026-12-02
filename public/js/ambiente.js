// Ambiente visual común a todas las páginas: esporas de luz, barra que se
// solidifica al bajar, farol que sigue al cursor y revelado al hacer scroll.
// Todo es decorativo: si algo falla, la página se sigue leyendo igual.

const raiz = document.documentElement;
const sinAmbiente = () => raiz.dataset.ambiente === 'no';   // Ajustes → efectos de ambiente

function seguro(fn, nombre) {
  try { fn(); } catch (err) { console.warn(`[ambiente] ${nombre}:`, err); }
}

// 1) Esporas: partículas de luz que suben despacio (canvas 2D, un solo bucle).
function iniciarEsporas() {
  const fondo = document.querySelector('.fondo');
  if (!fondo || fondo.querySelector('canvas') || sinAmbiente()) return;  // montaje idempotente
  const canvas = document.createElement('canvas');
  fondo.append(canvas);
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);               // tope: pantallas 4K no pagan de más
  const lento = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.35 : 1;

  // Sprite de brillo dibujado una vez (más barato que shadowBlur en cada cuadro).
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 32;
  const s = sprite.getContext('2d');
  const g = s.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(200,244,255,1)');
  g.addColorStop(0.25, 'rgba(143,227,255,.55)');
  g.addColorStop(1, 'rgba(143,227,255,0)');
  s.fillStyle = g;
  s.fillRect(0, 0, 32, 32);

  let ancho = 0; let alto = 0; let esporas = [];
  const nueva = (y) => ({
    x: Math.random() * ancho, y: y ?? Math.random() * alto,
    r: 6 + Math.random() * 12, v: (0.12 + Math.random() * 0.35) * lento,
    fase: Math.random() * Math.PI * 2, brillo: 0.25 + Math.random() * 0.6,
  });
  function medir() {
    ancho = innerWidth; alto = innerHeight;
    canvas.width = ancho * dpr; canvas.height = alto * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cuantas = ancho < 700 ? 18 : 38;
    esporas = Array.from({ length: cuantas }, () => nueva());
  }
  medir();
  addEventListener('resize', medir, { passive: true });

  let t = 0; let animando = true;
  function cuadro() {
    if (!animando) return;
    t += 0.008;
    ctx.clearRect(0, 0, ancho, alto);
    for (const e of esporas) {
      e.y -= e.v;
      e.x += Math.sin(t + e.fase) * 0.25;
      if (e.y < -20) Object.assign(e, nueva(alto + 20));
      ctx.globalAlpha = e.brillo * (0.6 + 0.4 * Math.sin(t * 2 + e.fase));
      ctx.drawImage(sprite, e.x - e.r / 2, e.y - e.r / 2, e.r, e.r);
    }
    requestAnimationFrame(cuadro);
  }
  requestAnimationFrame(cuadro);
  // Pestaña oculta = cero trabajo de CPU/GPU.
  document.addEventListener('visibilitychange', () => {
    animando = !document.hidden;
    if (animando) requestAnimationFrame(cuadro);
  });
}

// 2) Barra transparente que se vuelve sólida al bajar.
function iniciarBarra() {
  const barra = document.querySelector('.barra');
  if (!barra) return;
  const revisar = () => barra.classList.toggle('barra--solida', scrollY > 12);
  revisar();
  addEventListener('scroll', revisar, { passive: true });
}

// 3) Farol: el halo de la pantalla de acceso sigue al cursor.
function iniciarFarol() {
  const escena = document.querySelector('.acceso__escena');
  if (!escena || sinAmbiente()) return;
  let pendiente = false;
  escena.addEventListener('pointermove', (e) => {
    if (pendiente) return;
    pendiente = true;
    requestAnimationFrame(() => {
      const r = escena.getBoundingClientRect();
      escena.style.setProperty('--x', `${e.clientX - r.left}px`);
      escena.style.setProperty('--y', `${e.clientY - r.top}px`);
      pendiente = false;
    });
  });
}

// 4) Revelado al hacer scroll. Umbral 0 y red de seguridad de 6 s:
//    nada se queda invisible aunque el observador falle.
function iniciarRevelado() {
  const elementos = document.querySelectorAll('.revelar');
  if (!elementos.length || !('IntersectionObserver' in window) || sinAmbiente()) return;
  raiz.classList.add('js-efectos');
  const io = new IntersectionObserver((entradas) => {
    for (const en of entradas) {
      if (en.isIntersecting) { en.target.classList.add('visto'); io.unobserve(en.target); }
    }
  }, { threshold: 0, rootMargin: '0px 0px -8% 0px' });
  elementos.forEach((el) => io.observe(el));
  setTimeout(() => elementos.forEach((el) => el.classList.add('visto')), 6000);
}

seguro(iniciarEsporas, 'esporas');
seguro(iniciarBarra, 'barra');
seguro(iniciarFarol, 'farol');
seguro(iniciarRevelado, 'revelado');
