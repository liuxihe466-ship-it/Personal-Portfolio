import { clamp, wrap, lerp, frameAt, orbitProject, projectAngle, FACE_STEP, PROJECT_STEP, ORBIT_ORIGIN } from './scene-math.js';

const navLinks = [...document.querySelectorAll('.site-nav a')];
const motion = window.matchMedia('(prefers-reduced-motion: reduce)');

function openDetails(hash, focus = false) {
  if (!hash.startsWith('#project-')) return;
  const detail = document.getElementById(hash.slice(1));
  if (!(detail instanceof HTMLDetailsElement)) return;
  detail.open = true;
  if (focus) detail.querySelector('summary')?.focus({preventScroll: true});
}

function updateHash() {
  const hash = window.location.hash;
  const sectionHash = hash.startsWith('#project-') ? '#work' : hash;
  for (const link of navLinks) {
    if (link.hash === sectionHash) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
  openDetails(hash);
}

updateHash();
window.addEventListener('hashchange', updateHash);

function makeTraces(canvas) {
  const context = canvas?.getContext('2d');
  if (!canvas || !context) return () => {};
  const stars = Array.from({length: 38}, (_, i) => [
    wrap(i * .68139 + .11, 1) * Math.PI * 2,
    wrap(i * .43765 + .31, 1),
    .07 + wrap(i * .37113, 1) * .22,
  ]);
  let w = 0, h = 0, density = 1;
  let clock = 0;
  return (width, height, dt, impulse, visible, animate) => {
    if (w !== width || h !== height) {
      w = width; h = height;
      density = Math.min(1.5, window.devicePixelRatio || 1);
      canvas.width = Math.round(w * density);
      canvas.height = Math.round(h * density);
      context.setTransform(density, 0, 0, density, 0, 0);
    }
    context.clearRect(0, 0, w, h);
    if (visible < .01 || w <= 0 || h <= 0) return;
    if (animate) clock += dt;
    const cx = w * .5, cy = h * .34;
    for (const [angle, start, alpha] of stars) {
      const phase = wrap(start + clock * (.000016 + alpha * .00004), 1);
      const radius = .1 + phase * 1.16;
      const x = Math.cos(angle) * w * .59, y = Math.sin(angle) * h * .70;
      const tail = Math.max(0, radius - (.004 + impulse * .095) * (.22 + phase));
      context.beginPath();
      context.strokeStyle = `rgba(231, 218, 255, ${alpha * Math.sin(phase * Math.PI) * visible})`;
      context.lineWidth = .66 + phase * .44;
      context.moveTo(cx + x * tail, cy + y * tail);
      context.lineTo(cx + x * radius, cy + y * radius);
      context.stroke();
    }
  };
}

const hero = document.querySelector('[data-hero]');
const stage = hero?.querySelector('[data-stage]');
const gallery = stage?.querySelector('[data-showcase]');
const rotor = gallery?.querySelector('[data-rotor]');
const header = document.querySelector('.site-header');
const art = gallery?.querySelector('.showcase-art');
const caption = gallery?.querySelector('[data-orbit-caption]');
const slides = [...(rotor?.querySelectorAll('[data-slide]') ?? [])];
const controls = stage?.querySelector('[data-controls]');
const previous = controls?.querySelector('[data-prev]');
const next = controls?.querySelector('[data-next]');
const play = controls?.querySelector('[data-play]');
const count = controls?.querySelector('[data-current]');
const platform = controls?.querySelector('[data-platform]');
const announcement = controls?.querySelector('[data-gallery-status]');
const view = stage?.querySelector('[data-view]');
const hint = stage?.querySelector('[data-hint]');

if (hero && stage && gallery && rotor && art && slides.length === 360 / PROJECT_STEP && controls && previous && next && play && count && platform && announcement && view && hint) {
  const labels = slides.map((slide) => slide.dataset.slide);
  const compact = window.matchMedia('(max-width: 700px)');
  const traces = makeTraces(stage.querySelector('[data-traces]'));
  const faces = [];
  for (let facet = 0; facet < 360 / FACE_STEP; facet++) {
    const project = Math.floor(facet / (PROJECT_STEP / FACE_STEP));
    const original = slides[project];
    const face = document.createElement('a');
    face.href = original.getAttribute('href');
    face.className = 'orbit-face';
    face.tabIndex = -1;
    face.draggable = false;
    face.setAttribute('aria-hidden', 'true');
    face.dataset.project = String(project);
    face.style.setProperty('--facet-angle', `${facet * FACE_STEP}deg`);
    face.style.setProperty('--texture-left', facet % 2 ? 'calc(-1 * var(--face-width))' : '0px');
    face.append(original.firstElementChild.cloneNode(true));
    faces.push(face);
  }
  rotor.append(...faces);
  slides.forEach((slide) => slide.classList.add('orbit-accessible'));
  gallery.setAttribute('aria-roledescription', '轮播');
  gallery.dataset.orbit = 'true';

  let playing = !motion.matches;
  let portraitMode = false;
  let portraitBlend = 0;
  let staticScene = false;
  let angle = ORBIT_ORIGIN;
  let angleTarget = angle;
  let displayed = -1;
  let velocity = 0;
  let hovered = false;
  let hoverPoint = null;
  let yaw = 0;
  let pitch = 0;
  let movingFocus = false;
  let drag = null;
  let blockClickUntil = 0;
  let request = 0;
  let lastTime = 0;
  let progress = 0;
  let impulse = 0;
  let dirty = true;
  let onstage = true;
  let completed = null;
  let geometry = {top: 0, run: 1, width: 0, height: 0};

  function invalidate() {
    if (!request && !document.hidden) request = window.requestAnimationFrame(render);
  }

  function measure() {
    const rect = hero.getBoundingClientRect();
    geometry = {
      top: rect.top + window.scrollY - (header?.offsetHeight ?? 0),
      run: Math.max(1, hero.offsetHeight - stage.offsetHeight),
      width: stage.clientWidth,
      height: stage.clientHeight,
    };
    dirty = true;
    invalidate();
  }

  function setScrollMode() {
    staticScene = motion.matches;
    if (staticScene) {
      setPlaying(false);
      velocity = 0;
      if (drag) endDrag({pointerId: drag.id}, true);
    }
    hero.dataset.scrollScene = String(!staticScene);
    hint.hidden = staticScene;
    measure();
  }

  function render(now) {
    request = 0;
    const dt = lastTime ? clamp(now - lastTime, 1, 36) : 16;
    lastTime = now;
    const target = staticScene ? 1 : clamp((window.scrollY - geometry.top) / geometry.run, 0, 1);
    const changed = Math.abs(progress - target);
    impulse = Math.max(impulse * Math.exp(-dt / 125), Math.min(1, changed * 8));
    progress = dirty || staticScene ? target : lerp(progress, target, 1 - Math.exp(-dt / 54));
    if (Math.abs(progress - target) < .0008) progress = target;
    dirty = false;

    const portraitTarget = portraitMode ? 1 : 0;
    portraitBlend = staticScene ? portraitTarget : lerp(portraitBlend, portraitTarget, 1 - Math.exp(-dt / 100));
    if (Math.abs(portraitBlend - portraitTarget) < .002) portraitBlend = portraitTarget;
    const framing = frameAt(progress, geometry.height, compact.matches, portraitBlend);
    stage.style.setProperty('--scene-scale', framing.scale.toFixed(4));
    stage.style.setProperty('--scene-y', `${framing.offset.toFixed(2)}px`);
    stage.style.setProperty('--copy-reveal', framing.copyOpacity.toFixed(3));
    stage.style.setProperty('--copy-y', `${framing.copyOffset.toFixed(2)}px`);
    stage.style.setProperty('--hint-reveal', clamp(1 - (progress - .73) * 7, 0, 1).toFixed(3));
    if (completed !== (progress > .86)) stage.dataset.complete = String(completed = progress > .86);

    const auto = playing && !hovered && !drag && !portraitMode && onstage;
    if (auto) angleTarget += dt * .01485;
    if (!drag && Math.abs(velocity) > .002 && !staticScene) {
      angleTarget += velocity * dt;
      velocity *= Math.exp(-dt / 235);
    } else if (!drag) velocity = 0;
    angle = staticScene || drag?.active ? angleTarget : lerp(angle, angleTarget, 1 - Math.exp(-dt / 90));
    if (!auto && !velocity && Math.abs(angle - angleTarget) < .03) angle = angleTarget;
    if (Math.abs(angleTarget) > 3600) {
      const shift = Math.trunc(angleTarget / 360) * 360;
      angleTarget -= shift; angle -= shift;
    }
    const orbit = angle + scrollSweep();
    const yawTarget = !staticScene && hoverPoint && !drag ? (hoverPoint.x - .5) * 5 : 0;
    const pitchTarget = !staticScene && hoverPoint && !drag ? (.5 - hoverPoint.y) * 4 : 0;
    const settle = (current, target) => Math.abs(current - target) < .02 ? target : lerp(current, target, 1 - Math.exp(-dt / 120));
    yaw = settle(yaw, yawTarget);
    pitch = settle(pitch, pitchTarget);
    rotor.style.setProperty('--orbit-angle', `${orbit.toFixed(3)}deg`);
    rotor.style.setProperty('--orbit-yaw', `${yaw.toFixed(2)}deg`);
    rotor.style.setProperty('--orbit-pitch', `${pitch.toFixed(2)}deg`);
    const project = orbitProject(orbit, slides.length);
    if (displayed !== project) {
      displayed = project;
      count.textContent = String(project + 1).padStart(2, '0');
      platform.textContent = labels[project];
    }
    if (onstage) traces(geometry.width, geometry.height, dt, impulse, (1 - portraitBlend) * (staticScene ? .45 : .21 + Math.sin(progress * Math.PI) * .79), auto || changed > .002);
    if ((onstage && (auto || changed > .001 || impulse > .016)) || portraitBlend !== portraitTarget || Math.abs(angle - angleTarget) > .04 || (!drag && velocity) || yaw !== yawTarget || pitch !== pitchTarget) invalidate();
    else lastTime = 0;
  }

  function scrollSweep() {
    return staticScene ? 0 : 360 * .67 * (1 - Math.cos(Math.PI * progress)) / 2;
  }

  function setPlaying(value) {
    playing = value;
    const label = playing ? '暂停轮播' : '播放轮播';
    play.setAttribute('aria-label', label);
    play.title = label;
    play.querySelector('use')?.setAttribute('href', playing ? '#i-pause' : '#i-play');
    if (!playing) velocity = 0;
    invalidate();
  }

  function focusProject(index, announce = true) {
    const project = wrap(index, slides.length);
    velocity = 0;
    const sweep = scrollSweep();
    angleTarget = projectAngle(angleTarget + sweep, project, slides.length) - sweep;
    if (announce) announcement.textContent = `第 ${project + 1} 项：${labels[project]}`;
    invalidate();
  }

  function step(delta) {
    if (playing) setPlaying(false);
    const sweep = scrollSweep();
    const project = orbitProject(angleTarget + sweep, slides.length);
    const label = wrap(project + delta, slides.length);
    angleTarget = projectAngle(angleTarget + sweep, project, slides.length) - PROJECT_STEP * delta - sweep;
    velocity = 0;
    announcement.textContent = `第 ${label + 1} 项：${labels[label]}`;
    invalidate();
    return label;
  }

  previous.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  play.addEventListener('click', () => setPlaying(!playing));
  gallery.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'mouse') { hovered = true; invalidate(); }
  });
  gallery.addEventListener('pointerleave', () => {
    hovered = false;
    hoverPoint = null;
    if (caption) caption.hidden = true;
    invalidate();
  });
  controls.addEventListener('focusin', (event) => {
    if (event.target.matches(':focus-visible')) setPlaying(false);
  });
  for (const group of [gallery, controls]) {
    group.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const target = step(event.key === 'ArrowLeft' ? -1 : 1);
      if (slides.includes(event.target)) {
        movingFocus = true;
        slides[target].focus({preventScroll: true});
        movingFocus = false;
      }
    });
  }
  function highlightProject(index) {
    for (const face of faces) face.classList.toggle('orbit-focus', Number(face.dataset.project) === index);
  }

  slides.forEach((slide, index) => {
    slide.addEventListener('focus', () => {
      if (slide.matches(':focus-visible')) {
        highlightProject(index);
        setPlaying(false);
        if (!movingFocus) focusProject(index, false);
      }
    });
    slide.addEventListener('blur', () => highlightProject(-1));
  });

  art.addEventListener('dragstart', (event) => event.preventDefault());
  art.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0 || event.target.closest('.orbit-accessible')) return;
    drag = {id: event.pointerId, x: event.clientX, y: event.clientY, lastX: event.clientX, time: event.timeStamp, active: false};
    velocity = 0;
    invalidate();
  });
  art.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'mouse' && !drag) {
      const rect = art.getBoundingClientRect();
      const face = event.target.closest('.orbit-face');
      hoverPoint = {x: clamp((event.clientX - rect.left) / rect.width, 0, 1), y: clamp((event.clientY - rect.top) / rect.height, 0, 1)};
      if (caption) {
        caption.hidden = !face;
        if (face) {
          const label = labels[Number(face.dataset.project)];
          if (caption.textContent !== label) caption.textContent = label;
          caption.style.left = `${clamp(hoverPoint.x * art.offsetWidth + 14, 15, art.offsetWidth - caption.offsetWidth - 15)}px`;
          caption.style.top = `${hoverPoint.y * art.offsetHeight + 13}px`;
        }
      }
      invalidate();
    }
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.active && Math.abs(dx) > 7 && Math.abs(dx) > Math.abs(dy) * 1.12) {
      drag.active = true;
      gallery.dataset.dragging = 'true';
      if (caption) caption.hidden = true;
      art.setPointerCapture(event.pointerId);
      angleTarget = angle;
    }
    if (!drag.active) return;
    const sensitivity = compact.matches ? .44 : .32;
    const delta = (event.clientX - drag.lastX) * sensitivity;
    angleTarget += delta;
    velocity = clamp(delta / Math.max(5, event.timeStamp - drag.time), -.9, .9);
    drag.lastX = event.clientX;
    drag.time = event.timeStamp;
    invalidate();
  });
  function endDrag(event, cancelled = false) {
    if (!drag || drag.id !== event.pointerId) return;
    if (drag.active) {
      blockClickUntil = performance.now() + 190;
      if (cancelled || staticScene || event.timeStamp - drag.time > 85) velocity = 0;
    }
    drag = null;
    delete gallery.dataset.dragging;
    invalidate();
  }
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', (event) => endDrag(event, true));
  art.addEventListener('click', (event) => {
    if (event.detail > 0 && performance.now() < blockClickUntil) { event.preventDefault(); return; }
    const link = event.target.closest('a');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (link.hash === '#about') document.getElementById('about')?.focus({preventScroll: true});
    else openDetails(link.hash, true);
  });

  view.addEventListener('click', () => {
    portraitMode = !portraitMode;
    velocity = 0;
    stage.dataset.portrait = String(portraitMode);
    gallery.inert = portraitMode;
    controls.inert = portraitMode;
    view.setAttribute('aria-pressed', String(portraitMode));
    view.querySelector('span').textContent = portraitMode ? '显示作品' : '看角色';
    invalidate();
  });

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => { onstage = entry.isIntersecting; invalidate(); }, {threshold: 0}).observe(stage);
  }
  window.addEventListener('scroll', invalidate, {passive: true});
  window.addEventListener('resize', measure, {passive: true});
  window.addEventListener('pageshow', measure);
  document.addEventListener('visibilitychange', () => {
    lastTime = 0;
    if (document.hidden) { window.cancelAnimationFrame(request); request = 0; }
    else invalidate();
  });
  motion.addEventListener('change', setScrollMode);
  controls.hidden = false;
  view.hidden = false;
  setScrollMode();
  if (!staticScene && window.location.hash === '#stage-reveal') {
    window.scrollTo({top: geometry.top + geometry.run, behavior: 'instant'});
  }
  setPlaying(playing);
}

const copyButton = document.querySelector('[data-copy-email]');
const email = document.querySelector('#contact-email');
const status = document.querySelector('.copy-status');

if (copyButton && email && status) {
  const icon = copyButton.querySelector('use');
  let resetTimer;
  copyButton.hidden = false;
  copyButton.addEventListener('click', async () => {
    window.clearTimeout(resetTimer);
    let copied = false;
    let selected = false;
    try {
      await navigator.clipboard.writeText(email.textContent.trim());
      copied = true;
    } catch {
      const selection = window.getSelection();
      if (selection) {
        const range = document.createRange();
        range.selectNodeContents(email);
        selection.removeAllRanges();
        selection.addRange(range);
        selected = true;
        try { copied = document.execCommand('copy'); } catch { /* Keep the selection. */ }
        if (copied) selection.removeAllRanges();
      }
    }
    status.textContent = copied ? '已复制邮箱' : selected ? '无法自动复制，请手动复制已选中的地址。' : '无法自动复制，请手动选中地址。';
    icon?.setAttribute('href', copied ? '#i-check' : '#i-copy');
    resetTimer = window.setTimeout(() => {
      status.textContent = '';
      icon?.setAttribute('href', '#i-copy');
    }, 3000);
  });
}
