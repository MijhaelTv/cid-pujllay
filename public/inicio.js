(() => {
  const year = document.getElementById('year'); if(year) year.textContent = new Date().getFullYear();
  const bee = document.getElementById('beebot');
  const trail = document.getElementById('bee-path');
  const trailSvg = trail?.ownerSVGElement;
  if(!bee || !trail || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let x = -120, y = 160, targetX = 0, targetY = 0, landing = null, last = 0, nextWander = 0, angle = 0;
  let history = [];
  const targets = document.querySelectorAll('.bee-target');
  const randomTarget = () => {
    const margin = 105;
    targetX = margin + Math.random() * Math.max(1, window.innerWidth - margin*2);
    targetY = 110 + Math.random() * Math.max(1, Math.min(window.innerHeight - 130, 510) - 110);
  };
  randomTarget();
  targets.forEach(el => {
    el.addEventListener('pointerenter', e => { if(e.pointerType === 'touch') return; landing = el; });
    el.addEventListener('pointerleave', () => { if(landing === el){ landing = null; nextWander = 0; } });
    el.addEventListener('focus', () => { landing = el; });
    el.addEventListener('blur', () => { if(landing === el) landing = null; });
  });
  function frame(t) {
    const dt = Math.min(0.05, (t - (last || t))/1000); last=t;
    if(landing && landing.isConnected){
      const rect = landing.getBoundingClientRect();
      if(rect.bottom < 0 || rect.top > innerHeight){ landing=null; }
      else { targetX = rect.right - 20; targetY = rect.top - 30; }
    }
    if(!landing && t > nextWander){randomTarget();nextWander=t+5200+Math.random()*2800;}
    const dx=targetX-x, dy=targetY-y;
    const speed = 1 - Math.exp(-1.05 * dt);
    x += dx*speed; y += dy*speed;
    const hover = Math.sin(t/320)*(!landing ? 6 : 2);
    const desiredAngle = Math.max(-9, Math.min(9, dx * .035));
    angle += (desiredAngle - angle) * (1 - Math.exp(-1.8 * dt));
    bee.style.transform = `translate3d(${x-32}px,${y-30+hover}px,0) rotate(${angle}deg)`;
    if(Math.hypot(dx,dy)>6){history.push([x-19,y+12,t]);}
    // Los guiones comienzan a regresar mientras BeeBot sigue volando.
    // Conservamos la duración anterior; solo cambiamos el movimiento de retorno.
    const trailDuration = 3200;
    history = history.filter(p => t - p[2] < trailDuration).slice(-210);
    if(history.length > 1){
      const w = innerWidth, h = innerHeight;
      trailSvg.setAttribute('viewBox', `0 0 ${w} ${h}`);
      // Cada punto se desplaza poco a poco hacia la posición ACTUAL de BeeBot
      // en cada fotograma, incluso mientras la mascota se está moviendo.
      // Retorno muy gradual durante el vuelo, independiente de los FPS.
      const returnFactor = 1 - Math.exp(-0.14 * dt);
      const beeTailX = x - 19, beeTailY = y + 12;
      for(const point of history){
        point[0] += (beeTailX - point[0]) * returnFactor;
        point[1] += (beeTailY - point[1]) * returnFactor;
      }
      trail.setAttribute('d', history.map((p,i) =>
        `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' '));
      trail.style.opacity = '.85';
    }else trail.setAttribute('d','');
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
