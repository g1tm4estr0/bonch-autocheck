'use strict';

/* Deadlines persistence, urgency stages, Canvas DeadlineFireEngine, and deadline editor/detail sheets */

let lastLocalDeadlinesWriteAt = 0;

function syncDeadlinesFromBridge() {
  if (!HAS_BRIDGE) return;
  if (Date.now() - lastLocalDeadlinesWriteAt < 3500) return;
  const raw = bridgeRead('getDeadlines', '');
  const fromDisk = safeParse(raw, null);
  if (Array.isArray(fromDisk) && fromDisk.length > 0) {
    state.deadlines = fromDisk;
    saveState();
  } else if (Array.isArray(state.deadlines) && state.deadlines.length > 0) {
    try {
      if (window.AndroidBridge.saveDeadlines) {
        window.AndroidBridge.saveDeadlines(JSON.stringify(state.deadlines));
      }
    } catch (e) {}
  }
}

function persistDeadlines() {
  lastLocalDeadlinesWriteAt = Date.now();
  saveState();
  if (HAS_BRIDGE && window.AndroidBridge.saveDeadlines) {
    try { window.AndroidBridge.saveDeadlines(JSON.stringify(state.deadlines || [])); } catch (e) {}
  }
}

function getDeadlineStageInfo(dueDateStr) {
  const now = new Date();
  const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
  const parts = String(dueDateStr || '').split('-');
  let daysLeft = 14;
  if (parts.length === 3) {
    const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10), 0, 0, 0, 0);
    if (!Number.isNaN(d.getTime())) {
      daysLeft = Math.round((d.getTime() - todayMid) / 86400000);
    }
  }
  if (daysLeft < 0) {
    return { stage: 'ember', daysLeft, label: `Просрочен · ${Math.abs(daysLeft)} дн.`, badgeCls: 'danger', pct: 100 };
  }
  if (daysLeft === 0) {
    return { stage: 'ultra', daysLeft, label: 'Сегодня!', badgeCls: 'accent', pct: 12 };
  }
  if (daysLeft === 1) {
    return { stage: 'burning', daysLeft, label: 'Завтра · 1 дн.', badgeCls: 'danger', pct: 24 };
  }
  if (daysLeft <= 7) {
    return { stage: 'melting', daysLeft, label: `${daysLeft} дн.`, badgeCls: 'warn', pct: Math.min(72, Math.max(30, Math.round((daysLeft / 10) * 100))) };
  }
  return { stage: 'calm', daysLeft, label: `${daysLeft} дн.`, badgeCls: '', pct: Math.min(100, Math.max(76, Math.round((Math.min(daysLeft, 21) / 21) * 100))) };
}

function formatIsoDueShort(dueDateStr) {
  const p = String(dueDateStr || '').split('-');
  if (p.length !== 3) return dueDateStr || '';
  const dd = parseInt(p[2], 10);
  const mm = parseInt(p[1], 10);
  return `${dd} ${MONTHS_GEN[mm - 1] || p[1]}`;
}

function sortDeadlinesList(items) {
  return items.slice().sort((a, b) => {
    const sa = getDeadlineStageInfo(a.dueDate);
    const sb = getDeadlineStageInfo(b.dueDate);
    if (sa.daysLeft !== sb.daysLeft) return sa.daysLeft - sb.daysLeft;
    const aSubj = a.subject ? 1 : 0;
    const bSubj = b.subject ? 1 : 0;
    if (aSubj !== bSubj) return bSubj - aSubj;
    return (a.createdAt || 0) - (b.createdAt || 0);
  });
}

function dateStrToIso(dateStr) {
  const parts = String(dateStr || '').split('.');
  if (parts.length < 3) return '';
  return `${parts[2]}-${String(parts[1]).padStart(2, '0')}-${String(parts[0]).padStart(2, '0')}`;
}

function getActiveDeadlinesForDate(dateStr) {
  if (!state.deadlinesEnabled || !dateStr) return [];
  const iso = dateStrToIso(dateStr);
  if (!iso) return [];
  const matches = (state.deadlines || []).filter((dl) => dl && !dl.done && dl.dueDate === iso);
  return sortDeadlinesList(matches);
}

function getDeadlineLessonTypes(dl) {
  if (!dl) return [];
  if (Array.isArray(dl.lessonTypes) && dl.lessonTypes.length) {
    return dl.lessonTypes.map((t) => String(t || '').trim()).filter(Boolean);
  }
  const single = String(dl.lessonType || '').trim();
  return single ? [single] : [];
}

function renderDeadlineTypePillsHtml(dl) {
  return getDeadlineLessonTypes(dl)
    .map((tp) => `<span class="type-pill type-${getTypeKey(tp)}">${escapeHtml(tp)}</span>`)
    .join('');
}

function doesDeadlineMatchLesson(dl, lesson) {
  if (!dl || !dl.subject || !lesson || !lesson.subject) return false;
  const ds = String(dl.subject).trim().toLowerCase().replace(/ё/g, 'е');
  const ls = String(lesson.subject).trim().toLowerCase().replace(/ё/g, 'е');
  if (!ds || !ls) return false;
  const subjMatch = ls === ds || ls.includes(ds) || ds.includes(ls);
  if (!subjMatch) return false;
  const dlTypes = getDeadlineLessonTypes(dl);
  if (dlTypes.length && !dlTypes.includes(String(lesson.type || '').trim())) return false;
  return true;
}

function pickMostUrgentDeadlineInfo(deadlinesArr) {
  const rank = { ultra: 5, burning: 4, ember: 3, melting: 2, calm: 1 };
  let best = null;
  (deadlinesArr || []).forEach((dl) => {
    const info = getDeadlineStageInfo(dl.dueDate);
    if (!best || (rank[info.stage] || 0) > (rank[best.stage] || 0)) best = info;
  });
  return best || { stage: 'calm', daysLeft: 14, label: '', badgeCls: '', pct: 100 };
}

function getAvailableLessonTypesForSubject(subjectName) {
  const norm = String(subjectName || '').trim().toLowerCase().replace(/ё/g, 'е');
  if (!norm) return [];
  const found = new Set();

  (SUBJECT_CATALOG || []).forEach((s) => {
    if (!s || !s.name) return;
    const sn = String(s.name).trim().toLowerCase().replace(/ё/g, 'е');
    if (sn === norm) {
      (s.types || []).forEach((t) => { if (t) found.add(t); });
    }
  });

  (rawSemesterDays || []).forEach((d) => {
    (d.lessons || []).forEach((l) => {
      const ln = String(l.subjectTitle || '').trim().toLowerCase().replace(/ё/g, 'е');
      if (ln && (ln === norm || ln.includes(norm) || norm.includes(ln)) && l.lessonType) {
        found.add(l.lessonType);
      }
    });
  });

  const order = ['Лекция', 'Практика', 'Лаба'];
  const ordered = order.filter((t) => found.has(t));
  found.forEach((t) => { if (!ordered.includes(t)) ordered.push(t); });
  return ordered;
}

function attachAutoGrowTextarea(el, maxHeight) {
  if (!el) return;
  const cap = maxHeight || 160;
  function resize() {
    el.style.height = 'auto';
    el.style.height = Math.min(cap, Math.max(38, el.scrollHeight)) + 'px';
    el.style.overflowY = el.scrollHeight > cap ? 'auto' : 'hidden';
  }
  el.addEventListener('input', resize);
  requestAnimationFrame(resize);
  return resize;
}

function openDateDeadlinesSheet(dateStr) {
  const list = getActiveDeadlinesForDate(dateStr);
  if (!list.length) return;
  if (list.length === 1) {
    openDeadlineDetailSheet(list[0].id);
    return;
  }
  const iso = dateStrToIso(dateStr);
  openSheet(`
    <div class="sheet-title">Дедлайны · ${escapeHtml(formatIsoDueShort(iso) || dateStr)}</div>
    <div class="sheet-sub">${list.length} активных задач на эту дату</div>
    <div class="dl-list" style="margin-bottom:12px;">
      ${list.map((dl) => {
        const info = getDeadlineStageInfo(dl.dueDate);
        const tasks = Array.isArray(dl.tasks) ? dl.tasks : [];
        const doneCnt = tasks.filter((t) => t.done).length;
        return `
          <article class="dl-card tap dl-stage-${info.stage}" data-pick-date-dl="${escapeHtml(dl.id)}">
            <div class="dl-card-inner">
              <div class="dl-top">
                <div class="dl-title">${escapeHtml(dl.title)}</div>
                <span class="badge ${info.badgeCls} tabular">${escapeHtml(info.label)}</span>
              </div>
              ${dl.details ? `<div class="dl-desc-preview">${escapeHtml(dl.details)}</div>` : ''}
              <div class="dl-meta-row" style="margin-bottom:0;">
                ${dl.subject ? `<span class="badge accent">${escapeHtml(dl.subject)}</span>` : '<span class="badge">Дедлайн</span>'}
                ${renderDeadlineTypePillsHtml(dl)}
                ${tasks.length ? `<span class="badge tabular">✓ ${doneCnt}/${tasks.length}</span>` : ''}
              </div>
            </div>
          </article>
        `;
      }).join('')}
    </div>
    <button type="button" class="full-btn secondary" id="closeDateDlBtn">Закрыть</button>
  `);
  $('sheetContent').querySelectorAll('[data-pick-date-dl]').forEach((card) => {
    card.addEventListener('click', () => openDeadlineDetailSheet(card.dataset.pickDateDl));
  });
  $('closeDateDlBtn').addEventListener('click', closeSheet);
}

function renderFireplaceFlamesHtml(stage) {
  if (stage !== 'burning' && stage !== 'ultra') return '';
  return `<canvas class="dl-fire-canvas ${stage === 'ultra' ? 'is-ultra' : ''}" data-fire-stage="${stage}" aria-hidden="true"></canvas>`;
}

const DeadlineFireEngine = (() => {
  let instances = [];
  let rafId = 0;
  let lastFrameTs = 0;
  const FRAME_INTERVAL_MS = 32; // ~31 FPS: плавно и бережёт батарею

  function parseCssColorToRgb(raw) {
    const s = String(raw || '').trim();
    const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (hex) {
      let h = hex[1];
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    }
    const rgb = s.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
    return [124, 58, 237];
  }

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
    }
    return [h, s * 100, l * 100];
  }

  function hslStr(h, s, l, a) {
    const hh = ((h % 360) + 360) % 360;
    const ss = Math.max(0, Math.min(100, s)).toFixed(1);
    const ll = Math.max(0, Math.min(100, l)).toFixed(1);
    return `hsla(${hh.toFixed(1)}, ${ss}%, ${ll}%, ${a.toFixed(3)})`;
  }

  function getPalette(stage, isDark) {
    if (stage !== 'ultra') {
      return isDark
        ? {
            glow: (a) => `rgba(234, 88, 12, ${a.toFixed(3)})`,
            outer: (a) => `rgba(220, 38, 38, ${a.toFixed(3)})`,
            mid: (a) => `rgba(249, 115, 22, ${a.toFixed(3)})`,
            core: (a) => `rgba(254, 240, 138, ${a.toFixed(3)})`,
            spark: (a) => `rgba(254, 243, 199, ${a.toFixed(3)})`
          }
        : {
            glow: (a) => `rgba(234, 88, 12, ${(a * 0.85).toFixed(3)})`,
            outer: (a) => `rgba(220, 38, 38, ${a.toFixed(3)})`,
            mid: (a) => `rgba(249, 115, 22, ${a.toFixed(3)})`,
            core: (a) => `rgba(250, 204, 21, ${a.toFixed(3)})`,
            spark: (a) => `rgba(234, 88, 12, ${a.toFixed(3)})`
          };
    }

    const cs = getComputedStyle(document.documentElement);
    const raw = (cs.getPropertyValue('--dl-ultra-color') || '').trim()
      || (cs.getPropertyValue('--accent') || '').trim()
      || '#7c3aed';
    const [r, g, b] = parseCssColorToRgb(raw);
    const [h, s] = rgbToHsl(r, g, b);
    const isMono = s < 8;

    if (isMono) {
      return isDark
        ? {
            glow: (a) => `rgba(212, 212, 216, ${(a * 0.7).toFixed(3)})`,
            outer: (a) => `rgba(161, 161, 170, ${a.toFixed(3)})`,
            mid: (a) => `rgba(228, 228, 231, ${a.toFixed(3)})`,
            core: (a) => `rgba(255, 255, 255, ${a.toFixed(3)})`,
            spark: (a) => `rgba(255, 255, 255, ${a.toFixed(3)})`
          }
        : {
            glow: (a) => `rgba(82, 82, 91, ${(a * 0.7).toFixed(3)})`,
            outer: (a) => `rgba(39, 39, 42, ${a.toFixed(3)})`,
            mid: (a) => `rgba(113, 113, 122, ${a.toFixed(3)})`,
            core: (a) => `rgba(212, 212, 216, ${a.toFixed(3)})`,
            spark: (a) => `rgba(63, 63, 70, ${a.toFixed(3)})`
          };
    }

    const sat = Math.max(78, Math.min(98, s + 12));
    return isDark
      ? {
          glow: (a) => hslStr(h - 10, sat, 46, a),
          outer: (a) => hslStr(h - 12, sat, 44, a),
          mid: (a) => hslStr(h, sat, 58, a),
          core: (a) => hslStr(h + 14, Math.min(100, sat + 5), 86, a),
          spark: (a) => hslStr(h + 16, 100, 90, a)
        }
      : {
          glow: (a) => hslStr(h - 8, sat, 44, a * 0.85),
          outer: (a) => hslStr(h - 12, sat, 40, a),
          mid: (a) => hslStr(h, sat, 52, a),
          core: (a) => hslStr(h + 16, sat, 72, a),
          spark: (a) => hslStr(h - 4, sat, 46, a)
        };
  }

  function createInstance(canvas) {
    const isUltra = canvas.dataset.fireStage === 'ultra';
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.max(180, canvas.clientWidth || 320);
    const h = Math.max(36, canvas.clientHeight || (isUltra ? 62 : 44));
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Живые органические языки пламени (S-кривые Безье)
    const tongueCount = isUltra ? 19 : 14;
    const tongues = [];
    for (let i = 0; i < tongueCount; i++) {
      const normX = (i + 0.5) / tongueCount;
      tongues.push({
        x: (normX + (Math.random() - 0.5) * 0.05) * w,
        baseW: (isUltra ? 20 : 16) + Math.random() * (isUltra ? 16 : 12),
        maxH: h * ((isUltra ? 0.52 : 0.44) + Math.random() * (isUltra ? 0.40 : 0.34)),
        phase: Math.random() * Math.PI * 2,
        speed: (isUltra ? 3.2 : 2.3) + Math.random() * 2.1,
        swayAmp: (isUltra ? 9 : 6) + Math.random() * 7,
        layer: i % 3 // 0 = внешний, 1 = средний, 2 = горячее ядро
      });
    }

    // Конвекционные всполохи (поднимающиеся язычки-капли)
    const wispCount = isUltra ? 26 : 16;
    const wisps = [];
    function spawnWisp(randomProgress) {
      return {
        x: Math.random() * w,
        y: randomProgress ? h - Math.random() * h * 0.72 : h + 4 + Math.random() * 6,
        vy: (isUltra ? 26 : 18) + Math.random() * (isUltra ? 24 : 14),
        rx: (isUltra ? 7 : 5.5) + Math.random() * (isUltra ? 7 : 5),
        ry: (isUltra ? 13 : 9) + Math.random() * (isUltra ? 10 : 7),
        life: randomProgress ? Math.random() : 0,
        lifeSpeed: (isUltra ? 0.75 : 0.62) + Math.random() * 0.55,
        phase: Math.random() * Math.PI * 2,
        drift: (Math.random() - 0.5) * 14
      };
    }
    for (let i = 0; i < wispCount; i++) wisps.push(spawnWisp(true));

    // Искры с хвостиками
    const sparkCount = isUltra ? 14 : 4;
    const sparks = [];
    function spawnSpark(randomY) {
      return {
        x: 10 + Math.random() * Math.max(20, w - 20),
        y: randomY ? h - Math.random() * h * 0.85 : h - 4 - Math.random() * 10,
        vx: (Math.random() - 0.5) * 16,
        vy: (isUltra ? 28 : 18) + Math.random() * 26,
        r: (isUltra ? 1.1 : 0.9) + Math.random() * 1.2,
        life: randomY ? Math.random() : 0,
        lifeSpeed: 0.55 + Math.random() * 0.65,
        phase: Math.random() * Math.PI * 2
      };
    }
    for (let i = 0; i < sparkCount; i++) sparks.push(spawnSpark(true));

    return { canvas, ctx, w, h, dpr, isUltra, tongues, wisps, sparks, spawnWisp, spawnSpark };
  }

  function drawTongue(ctx, x, baseY, halfW, height, bend1, tipShift, fillStyle) {
    const tipX = x + tipShift;
    const tipY = baseY - height;
    ctx.beginPath();
    ctx.moveTo(x - halfW, baseY + 3);
    ctx.bezierCurveTo(
      x - halfW * 1.05 + bend1 * 0.45, baseY - height * 0.34,
      x - halfW * 0.28 + bend1, baseY - height * 0.72,
      tipX, tipY
    );
    ctx.bezierCurveTo(
      x + halfW * 0.34 + bend1 * 0.85, baseY - height * 0.68,
      x + halfW * 1.02 + bend1 * 0.35, baseY - height * 0.30,
      x + halfW, baseY + 3
    );
    ctx.closePath();
    ctx.fillStyle = fillStyle;
    ctx.fill();
  }

  function renderInstance(inst, t, dt, isDark) {
    const { canvas, ctx, isUltra, tongues, wisps, sparks } = inst;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.bottom < -20 || rect.top > window.innerHeight + 20) return;

    if (Math.abs(rect.width - inst.w) > 8) {
      inst.w = Math.round(rect.width);
      canvas.width = Math.round(inst.w * inst.dpr);
      ctx.setTransform(inst.dpr, 0, 0, inst.dpr, 0, 0);
    }

    const w = inst.w;
    const h = inst.h;
    const pal = getPalette(isUltra ? 'ultra' : 'burning', isDark);

    ctx.clearRect(0, 0, w, h);

    // 1. Тёплое пульсирующее основание (жар у кромки)
    const pulse = 0.88 + Math.sin(t * 4.2) * 0.12;
    const baseGrad = ctx.createLinearGradient(0, h, 0, h * 0.18);
    baseGrad.addColorStop(0, pal.glow((isDark ? 0.50 : 0.34) * pulse));
    baseGrad.addColorStop(0.55, pal.glow((isDark ? 0.16 : 0.11) * pulse));
    baseGrad.addColorStop(1, pal.glow(0));
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, w, h);

    // В тёмной теме включаем аддитивное свечение, в светлой — сочное наложение
    ctx.globalCompositeOperation = isDark ? 'lighter' : 'source-over';

    // 2. Внешний и средний слои живых языков пламени
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < tongues.length; i++) {
        const tg = tongues[i];
        if (pass === 2 && tg.layer !== 2) continue;
        if (pass === 1 && tg.layer === 2) continue;

        const wave1 = Math.sin(t * tg.speed + tg.phase);
        const wave2 = Math.sin(t * (tg.speed * 1.73) + tg.phase * 1.9);
        const breath = 0.78 + 0.22 * (wave1 * 0.65 + wave2 * 0.35);

        const layerScaleH = pass === 0 ? 1.0 : (pass === 1 ? 0.78 : 0.50);
        const layerScaleW = pass === 0 ? 1.08 : (pass === 1 ? 0.78 : 0.52);

        const curH = tg.maxH * breath * layerScaleH;
        const halfW = tg.baseW * 0.5 * layerScaleW;
        const bend1 = (wave1 * 0.65 + wave2 * 0.35) * tg.swayAmp * (pass === 2 ? 0.55 : 1);
        const tipShift = (wave2 * 0.7 - wave1 * 0.45) * tg.swayAmp * (pass === 2 ? 0.65 : 1.15);

        const grad = ctx.createLinearGradient(tg.x, h, tg.x + tipShift, h - curH);
        if (pass === 0) {
          grad.addColorStop(0, pal.outer(isDark ? 0.56 : 0.50));
          grad.addColorStop(0.55, pal.mid(isDark ? 0.34 : 0.32));
          grad.addColorStop(1, pal.outer(0));
        } else if (pass === 1) {
          grad.addColorStop(0, pal.mid(isDark ? 0.62 : 0.54));
          grad.addColorStop(0.6, pal.core(isDark ? 0.28 : 0.26));
          grad.addColorStop(1, pal.mid(0));
        } else {
          grad.addColorStop(0, pal.core(isDark ? 0.76 : 0.66));
          grad.addColorStop(0.55, pal.core(isDark ? 0.36 : 0.30));
          grad.addColorStop(1, pal.core(0));
        }

        drawTongue(ctx, tg.x, h, halfW, curH, bend1, tipShift, grad);
      }
    }

    // 3. Конвекционные всполохи, поднимающиеся вверх и тающие
    for (let i = 0; i < wisps.length; i++) {
      const p = wisps[i];
      p.life += dt * p.lifeSpeed;
      if (p.life >= 1) {
        wisps[i] = inst.spawnWisp(false);
        continue;
      }
      p.y -= p.vy * dt;
      const sway = Math.sin(t * 4.5 + p.phase + p.life * 4) * (isUltra ? 16 : 11);
      p.x += (p.drift + sway) * dt;

      const k = 1 - p.life;
      const alpha = Math.sin(p.life * Math.PI) * (isDark ? 0.36 : 0.30);
      const rx = Math.max(1.5, p.rx * (0.35 + k * 0.75));
      const ry = Math.max(3, p.ry * (0.45 + k * 0.75));

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(1, ry / rx);
      const rg = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      if (p.life < 0.35) {
        rg.addColorStop(0, pal.core(alpha * 1.15));
        rg.addColorStop(0.55, pal.mid(alpha * 0.65));
        rg.addColorStop(1, pal.mid(0));
      } else {
        rg.addColorStop(0, pal.mid(alpha));
        rg.addColorStop(0.6, pal.outer(alpha * 0.45));
        rg.addColorStop(1, pal.outer(0));
      }
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 4. Летящие искры с коротким хвостиком
    for (let i = 0; i < sparks.length; i++) {
      const sp = sparks[i];
      sp.life += dt * sp.lifeSpeed;
      if (sp.life >= 1 || sp.y < 3) {
        sparks[i] = inst.spawnSpark(false);
        continue;
      }
      const prevX = sp.x;
      const prevY = sp.y;
      sp.x += (sp.vx + Math.sin(t * 6 + sp.phase) * 14) * dt;
      sp.y -= sp.vy * dt;

      const alpha = Math.sin(sp.life * Math.PI) * (isDark ? 0.95 : 0.82);
      ctx.strokeStyle = pal.spark(alpha);
      ctx.lineWidth = sp.r * 1.25;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(prevX, prevY);
      ctx.lineTo(sp.x, sp.y);
      ctx.stroke();
    }

    ctx.globalCompositeOperation = 'source-over';
  }

  function isFireTabActive() {
    if (!state.deadlinesEnabled) return false;
    if (state.activeTab === 'diary' && state.diarySubTab === 'deadlines') return true;
    if (state.activeTab === 'schedule' || state.activeTab === 'today') return true;
    return false;
  }

  function tick(ts) {
    if (!instances.length || document.hidden || !isFireTabActive()) {
      rafId = 0;
      return;
    }
    rafId = requestAnimationFrame(tick);
    if (ts - lastFrameTs < FRAME_INTERVAL_MS) return;
    const dt = Math.min(0.06, Math.max(0.012, (ts - lastFrameTs) / 1000 || 0.032));
    lastFrameTs = ts;
    const t = ts * 0.001;
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';

    for (let i = instances.length - 1; i >= 0; i--) {
      if (!instances[i].canvas.isConnected) {
        instances.splice(i, 1);
        continue;
      }
      renderInstance(instances[i], t, dt, isDark);
    }
    if (!instances.length) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function stop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    instances = [];
  }

  function syncCanvases() {
    stop();
    if (document.hidden || !isFireTabActive()) return;
    const root = state.activeTab === 'today'
      ? $('todayContent')
      : (state.activeTab === 'schedule' ? $('dayFeed') : $('diaryContent'));
    if (!root) return;
    const nodes = root.querySelectorAll('canvas.dl-fire-canvas');
    if (!nodes.length) return;
    nodes.forEach((c) => instances.push(createInstance(c)));
    lastFrameTs = 0;
    rafId = requestAnimationFrame(tick);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else syncCanvases();
  });

  return { syncCanvases, stop };
})();

function applyUltraFlameColor() {
  if (state.ivt2612Unlocked && state.ultraFlameColor) {
    document.documentElement.style.setProperty('--dl-ultra-color', state.ultraFlameColor);
  } else {
    document.documentElement.style.removeProperty('--dl-ultra-color');
  }
}

function openFlameColorPickerSheet() {
  const swatches = [
    { name: 'Цвет профиля', val: '' },
    { name: 'Кибер-синий', val: '#2563eb' },
    { name: 'Изумрудный', val: '#10b981' },
    { name: 'Малиновый', val: '#ec4899' },
    { name: 'Золотой', val: '#f59e0b' },
    { name: 'Плазма', val: '#ef4444' },
    { name: 'Циан', val: '#06b6d4' }
  ];
  const cur = state.ultraFlameColor || '';
  openSheet(`
    <div class="sheet-title">Цвет ультра-огня 🔥</div>
    <div class="sheet-sub">Бонус ИВТ-2612 — выберите цвет пламени для дедлайнов на сегодня</div>
    <div style="display:flex;flex-wrap:wrap;gap:12px;margin-bottom:16px;justify-content:center;">
      ${swatches.map((s) => `
        <button type="button" class="flame-swatch ${cur === s.val ? 'active' : ''}" data-flame-swatch="${escapeHtml(s.val)}" title="${escapeHtml(s.name)}" style="background:${s.val || 'var(--accent)'};"></button>
      `).join('')}
    </div>
    <div class="field">
      <label for="customFlameColor">Свой цвет</label>
      <input type="color" id="customFlameColor" value="${cur || '#7c3aed'}" style="height:44px;padding:4px 8px;" />
    </div>
    <button type="button" class="full-btn accent" id="closeFlamePickerBtn">Готово</button>
  `);

  $('sheetContent').querySelectorAll('[data-flame-swatch]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.ultraFlameColor = btn.dataset.flameSwatch;
      applyUltraFlameColor();
      saveState();
      renderDiary();
      renderSchedule();
      openFlameColorPickerSheet();
    });
  });

  $('customFlameColor').addEventListener('input', (e) => {
    state.ultraFlameColor = e.target.value;
    applyUltraFlameColor();
    saveState();
    renderDiary();
    renderSchedule();
  });

  $('closeFlamePickerBtn').addEventListener('click', closeSheet);
}

function openDeadlineEditorSheet(editId) {
  const existing = editId ? (state.deadlines || []).find((x) => x.id === editId) : null;
  const subjectsSet = new Set();
  (SUBJECT_CATALOG || []).forEach((s) => { if (s && s.name) subjectsSet.add(s.name); });
  (state.diary || []).forEach((d) => { if (d && d.subject) subjectsSet.add(d.subject); });
  const subjects = Array.from(subjectsSet).sort((a, b) => a.localeCompare(b, 'ru'));

  const defDate = (() => {
    const d = new Date(Date.now() + 3 * 86400000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();

  let draftTasks = existing && Array.isArray(existing.tasks)
    ? existing.tasks.map((t) => Object.assign({}, t))
    : [];
  let editingDraftIdx = -1;
  let selSubject = existing ? (existing.subject || '') : '';
  let selTypes = existing ? getDeadlineLessonTypes(existing) : [];

  openSheet(`
    <div class="sheet-title">${existing ? 'Редактировать дедлайн' : 'Новый дедлайн'}</div>
    <div class="sheet-sub">При смене срочности придёт уведомление</div>
    <form id="dlForm" style="padding-bottom:8px;">
      <div class="field">
        <label for="dlTitleInput">Тема *</label>
        <div class="char-limit-hint" id="dlTitleLimitHint"></div>
        <textarea rows="1" class="auto-grow-textarea" id="dlTitleInput" required placeholder="Например: Сдать ЛР №4" autocomplete="off">${escapeHtml(existing ? existing.title : '')}</textarea>
      </div>
      <div class="field">
        <label for="dlDetailsInput">Описание задачи</label>
        <div class="char-limit-hint" id="dlDetailsLimitHint"></div>
        <textarea rows="3" class="auto-grow-textarea" id="dlDetailsInput" placeholder="Что именно нужно сделать...">${escapeHtml(existing ? (existing.details || '') : '')}</textarea>
      </div>
      <div class="field">
        <label for="dlDueInput">Дата сдачи *</label>
        <input id="dlDueInput" type="date" required value="${escapeHtml(existing ? existing.dueDate : defDate)}" />
      </div>
      <div class="field">
        <label for="dlSubjSelect">Предмет (необязательно)</label>
        <select id="dlSubjSelect">
          <option value="">Без предмета</option>
          ${subjects.map((s) => `<option value="${escapeHtml(s)}" ${s === selSubject ? 'selected' : ''}>${escapeHtml(s)}</option>`).join('')}
        </select>
      </div>
      <div class="field" id="dlTypeField" style="display:none;">
        <label>Тип пары (можно выбрать несколько)</label>
        <div class="chip-group" id="dlTypeChips" style="margin-top:0;"></div>
      </div>
      <div class="field">
        <label>Чек-лист подзадач</label>
        <div id="dlDraftTasks" style="display:flex;flex-direction:column;gap:6px;margin-bottom:8px;"></div>
        <div class="char-limit-hint" id="dlTaskLimitHint"></div>
        <div class="dl-add-task-row">
          <textarea rows="1" class="auto-grow-textarea" id="dlNewTaskInput" placeholder="Новая подзадача..." autocomplete="off" style="flex:1;min-width:0;"></textarea>
          <button type="button" class="pill-btn" id="dlAddTaskBtn" style="height:40px;padding:0 14px;flex-shrink:0;color:var(--accent);border-color:var(--accent-ring);background:var(--accent-soft);font-weight:600;">+ Добавить</button>
        </div>
        <div class="row-sub" style="margin-top:4px;font-size:11px;">Нажмите «+ Добавить» или Enter, чтобы добавить пункт. Нажмите на пункт для правки.</div>
      </div>
      <button type="submit" class="full-btn accent" style="margin-top:6px;">${existing ? 'Сохранить изменения' : 'Создать дедлайн'}</button>
    </form>
  `);

  function renderTypeChips() {
    const field = $('dlTypeField');
    const box = $('dlTypeChips');
    if (!field || !box) return;
    if (!selSubject) {
      field.style.display = 'none';
      selTypes = [];
      return;
    }
    const availTypes = getAvailableLessonTypesForSubject(selSubject);
    if (!availTypes.length) {
      field.style.display = 'none';
      selTypes = [];
      return;
    }
    selTypes = selTypes.filter((tp) => availTypes.includes(tp));
    field.style.display = 'block';
    const isAny = selTypes.length === 0;
    const options = [''].concat(availTypes);
    box.innerHTML = options.map((tp) => {
      const colorCls = tp ? `c-${getTypeKey(tp)}` : '';
      const dot = tp ? `<span class="color-dot dot-${getTypeKey(tp)}"></span>` : '';
      const active = tp ? selTypes.includes(tp) : isAny;
      return `<button type="button" class="toggle-chip ${colorCls} ${active ? 'active' : ''}" data-dl-type="${escapeHtml(tp)}">${dot}${tp || 'Любой'}</button>`;
    }).join('');
    box.querySelectorAll('[data-dl-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.dlType;
        if (!val) {
          selTypes = [];
        } else {
          const idx = selTypes.indexOf(val);
          if (idx >= 0) selTypes.splice(idx, 1);
          else selTypes.push(val);
        }
        renderTypeChips();
      });
    });
  }
  renderTypeChips();

  function renderDraftTasks() {
    const box = $('dlDraftTasks');
    if (!box) return;
    box.innerHTML = draftTasks.map((t, i) => {
      if (editingDraftIdx === i) {
        return `
          <div class="note-sheet-row is-editing" style="padding:7px 9px;align-items:flex-end;">
            <textarea rows="1" class="dl-draft-edit-input auto-grow-textarea" id="dlDraftEditInput" maxlength="160" autocomplete="off">${escapeHtml(t.text)}</textarea>
            <div style="display:flex;align-items:center;gap:4px;flex-shrink:0;padding-bottom:2px;">
              <button type="button" class="note-edit-btn" data-save-draft-task="${i}" aria-label="Сохранить" style="width:26px;height:26px;color:var(--accent);border-color:var(--accent-ring);">✓</button>
              <button type="button" class="note-del-btn" data-cancel-draft-task="${i}" aria-label="Отмена" style="width:26px;height:26px;font-size:11px;">✕</button>
            </div>
          </div>
        `;
      }
      return `
        <div class="note-sheet-row" style="padding:8px 10px;align-items:center;">
          <span class="dl-draft-task-text" data-edit-draft-task="${i}">${escapeHtml(t.text)}</span>
          <div style="display:flex;align-items:center;gap:4px;flex-shrink:0;">
            <button type="button" class="note-edit-btn" data-edit-draft-task="${i}" aria-label="Изменить" title="Изменить" style="width:24px;height:24px;">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
            </button>
            <button type="button" class="note-del-btn" data-rm-draft-task="${i}" aria-label="Удалить" style="width:24px;height:24px;font-size:11px;">✕</button>
          </div>
        </div>
      `;
    }).join('');

    const editInp = $('dlDraftEditInput');
    if (editInp) {
      attachAutoGrowTextarea(editInp, 120);
      editInp.focus();
      editInp.selectionStart = editInp.selectionEnd = editInp.value.length;
      editInp.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' && !ev.shiftKey) {
          ev.preventDefault();
          const val = editInp.value.trim();
          if (val) draftTasks[editingDraftIdx].text = val.slice(0, 160);
          editingDraftIdx = -1;
          renderDraftTasks();
        } else if (ev.key === 'Escape') {
          editingDraftIdx = -1;
          renderDraftTasks();
        }
      });
    }

    box.querySelectorAll('[data-edit-draft-task]').forEach((el) => {
      el.addEventListener('click', () => {
        editingDraftIdx = Number(el.dataset.editDraftTask);
        renderDraftTasks();
      });
    });

    box.querySelectorAll('[data-save-draft-task]').forEach((b) => {
      b.addEventListener('click', () => {
        const idx = Number(b.dataset.saveDraftTask);
        const inp = $('dlDraftEditInput');
        const val = inp ? inp.value.trim() : '';
        if (val && draftTasks[idx]) draftTasks[idx].text = val.slice(0, 160);
        editingDraftIdx = -1;
        renderDraftTasks();
      });
    });

    box.querySelectorAll('[data-cancel-draft-task]').forEach((b) => {
      b.addEventListener('click', () => {
        editingDraftIdx = -1;
        renderDraftTasks();
      });
    });

    box.querySelectorAll('[data-rm-draft-task]').forEach((b) => {
      b.addEventListener('click', () => {
        const idx = Number(b.dataset.rmDraftTask);
        const item = draftTasks[idx];
        const preview = item && item.text
          ? (item.text.length > 70 ? item.text.slice(0, 70) + '…' : item.text)
          : 'Пункт чек-листа будет удалён.';
        confirmDeleteAction({
          title: 'Удалить подзадачу?',
          message: preview,
          confirmLabel: 'Удалить',
          onConfirm: () => {
            draftTasks.splice(idx, 1);
            if (editingDraftIdx === idx) editingDraftIdx = -1;
            else if (editingDraftIdx > idx) editingDraftIdx -= 1;
            renderDraftTasks();
          }
        });
      });
    });
  }
  renderDraftTasks();

  $('dlSubjSelect').addEventListener('change', (e) => {
    selSubject = e.target.value;
    renderTypeChips();
  });

  const checkDlTitle = attachCharLimitHint($('dlTitleInput'), $('dlTitleLimitHint'), 120);
  const checkDlDetails = attachCharLimitHint($('dlDetailsInput'), $('dlDetailsLimitHint'), 2000);
  const checkDlTask = attachCharLimitHint($('dlNewTaskInput'), $('dlTaskLimitHint'), 160);

  attachAutoGrowTextarea($('dlTitleInput'), 110);
  attachAutoGrowTextarea($('dlDetailsInput'), 240);
  const resizeNewTask = attachAutoGrowTextarea($('dlNewTaskInput'), 120);

  $('dlTitleInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') e.preventDefault();
  });

  function addDraftTaskFromInput() {
    const inp = $('dlNewTaskInput');
    const txt = inp ? inp.value.trim() : '';
    if (!txt) return true;
    if (!checkDlTask()) {
      showToast('Пункт чек-листа длиннее 160 символов', 'error');
      return false;
    }
    draftTasks.push({ id: 't_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5), text: txt, done: false });
    inp.value = '';
    if (resizeNewTask) resizeNewTask();
    checkDlTask();
    renderDraftTasks();
    return true;
  }

  $('dlAddTaskBtn').addEventListener('click', () => {
    if (!$('dlNewTaskInput').value.trim()) {
      $('dlNewTaskInput').focus();
      showToast('Введите текст подзадачи');
      return;
    }
    addDraftTaskFromInput();
    $('dlNewTaskInput').focus();
  });

  $('dlNewTaskInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addDraftTaskFromInput();
    }
  });

  $('dlForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (editingDraftIdx >= 0) {
      const editInp = $('dlDraftEditInput');
      const val = editInp ? editInp.value.trim() : '';
      if (val && draftTasks[editingDraftIdx]) draftTasks[editingDraftIdx].text = val.slice(0, 160);
      editingDraftIdx = -1;
    }
    if (!addDraftTaskFromInput()) return;
    if (!checkDlTitle() || !checkDlDetails()) {
      showToast('Превышен лимит символов — сократите текст', 'error');
      return;
    }
    const title = $('dlTitleInput').value.trim();
    const details = $('dlDetailsInput').value.trim();
    const dueDate = $('dlDueInput').value;
    if (!title || !dueDate) return;

    const finalTypes = selSubject ? selTypes.slice() : [];
    const compatSingleType = finalTypes.length === 1 ? finalTypes[0] : '';

    if (!Array.isArray(state.deadlines)) state.deadlines = [];
    if (existing) {
      existing.title = title;
      existing.details = details;
      existing.dueDate = dueDate;
      existing.subject = selSubject;
      existing.lessonTypes = finalTypes;
      existing.lessonType = compatSingleType;
      existing.tasks = draftTasks;
    } else {
      state.deadlines.push({
        id: 'dl_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        title,
        details,
        dueDate,
        subject: selSubject,
        lessonTypes: finalTypes,
        lessonType: compatSingleType,
        tasks: draftTasks,
        done: false,
        doneAt: 0,
        createdAt: Date.now()
      });
    }
    persistDeadlines();
    renderToday();
    renderDiary();
    renderSchedule();
    closeSheet();
    showToast(existing ? 'Дедлайн обновлён' : 'Дедлайн создан', 'success');
  });
}

function openDeadlineDetailSheet(dlId) {
  const dl = (state.deadlines || []).find((x) => x.id === dlId);
  if (!dl) return;
  const info = getDeadlineStageInfo(dl.dueDate);
  const tasks = Array.isArray(dl.tasks) ? dl.tasks : [];
  const doneTasks = tasks.filter((t) => t.done).length;

  const tasksHtml = tasks.length
    ? `<div class="section-label" style="margin-top:4px;"><span>Чек-лист (удерживайте пункт)</span><span class="tabular" id="dlTasksCounter">${doneTasks} из ${tasks.length}</span></div>
       <div style="display:flex;flex-direction:column;gap:7px;margin-bottom:14px;">
         ${tasks.map((t, idx) => `
           <div class="dl-check-row ${t.done ? 'is-done' : ''}" data-toggle-dl-task="${idx}">
             <span class="dl-check-fill"></span>
             <span class="dl-check-box">${t.done ? '✓' : ''}</span>
             <span class="dl-check-text" style="font-size:13.5px;flex:1;">${escapeHtml(t.text)}</span>
           </div>
         `).join('')}
       </div>`
    : '';

  const holdBtnHtml = dl.done
    ? `<button type="button" class="full-btn secondary" id="reopenDeadlineBtn">Вернуть в активные</button>`
    : `<button type="button" class="hold-btn" id="holdCompleteBtn">
         <span class="hold-btn-fill" id="holdCompleteFill"></span>
         <span class="hold-btn-label" id="holdCompleteLabel">Удерживайте, чтобы закрыть дедлайн</span>
       </button>`;

  openSheet(`
    <div class="dl-detail-head">
      <div class="sheet-title dl-detail-title" style="margin-bottom:0;">${escapeHtml(dl.title)}</div>
      <span class="badge ${dl.done ? 'success' : info.badgeCls} tabular" style="flex-shrink:0;">${dl.done ? 'Выполнен ✓' : escapeHtml(info.label)}</span>
    </div>
    <div class="dl-meta-row" style="margin-bottom:12px;">
      <span class="badge tabular">До ${escapeHtml(formatIsoDueShort(dl.dueDate))}</span>
      ${dl.subject ? `<span class="badge accent">${escapeHtml(dl.subject)}</span>` : ''}
      ${renderDeadlineTypePillsHtml(dl)}
    </div>
    ${dl.details ? `<div class="dl-detail-body">${escapeHtml(dl.details)}</div>` : ''}
    ${tasksHtml}
    <div style="display:flex;flex-direction:column;gap:8px;">
      ${holdBtnHtml}
      <div style="display:flex;gap:8px;">
        <button type="button" class="full-btn secondary" id="editDeadlineBtn" style="flex:1;height:40px;font-size:13px;">Изменить</button>
        <button type="button" class="full-btn danger" id="deleteDeadlineBtn" style="flex:1;height:40px;font-size:13px;">Удалить</button>
      </div>
    </div>
  `);

  $('sheetContent').querySelectorAll('[data-toggle-dl-task]').forEach((row) => {
    const idx = Number(row.dataset.toggleDlTask);
    const fill = row.querySelector('.dl-check-fill');
    const box = row.querySelector('.dl-check-box');
    let tRaf = 0;
    let tStart = 0;
    let tLockedUntil = 0;
    const TASK_HOLD_MS = 380;

    function resetFill() {
      cancelAnimationFrame(tRaf);
      tRaf = 0;
      if (fill) fill.style.width = '0%';
    }

    function stepTaskHold(ts) {
      if (!tStart) tStart = ts;
      const pct = Math.min(100, ((ts - tStart) / TASK_HOLD_MS) * 100);
      if (fill) fill.style.width = pct.toFixed(1) + '%';
      if (pct >= 100) {
        tLockedUntil = Date.now() + 260;
        resetFill();
        if (dl.tasks && dl.tasks[idx]) {
          const nextDone = !dl.tasks[idx].done;
          dl.tasks[idx].done = nextDone;
          row.classList.toggle('is-done', nextDone);
          if (box) box.textContent = nextDone ? '✓' : '';
          const cntEl = $('dlTasksCounter');
          if (cntEl) {
            const doneNow = dl.tasks.filter((x) => x.done).length;
            cntEl.textContent = `${doneNow} из ${dl.tasks.length}`;
          }
          persistDeadlines();
          renderToday();
          renderDiary();
          renderSchedule();
          if (nextDone && dl.tasks.every((x) => x.done)) {
            showToast('Все пункты готовы — можно закрыть дедлайн!', 'success');
          }
        }
        return;
      }
      tRaf = requestAnimationFrame(stepTaskHold);
    }

    row.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (Date.now() < tLockedUntil) return;
      tStart = 0;
      cancelAnimationFrame(tRaf);
      tRaf = requestAnimationFrame(stepTaskHold);
    });
    row.addEventListener('pointerup', resetFill);
    row.addEventListener('pointerleave', resetFill);
    row.addEventListener('pointercancel', resetFill);
  });

  const holdBtn = $('holdCompleteBtn');
  if (holdBtn) {
    const fillEl = $('holdCompleteFill');
    const labelEl = $('holdCompleteLabel');
    let rafId = 0;
    let startTs = 0;
    let finished = false;
    const HOLD_MS = 850;

    function cancelHold() {
      if (finished) return;
      cancelAnimationFrame(rafId);
      holdBtn.classList.remove('holding');
      if (fillEl) fillEl.style.width = '0%';
      if (labelEl) labelEl.textContent = 'Удерживайте, чтобы закрыть дедлайн';
    }

    function stepHold(ts) {
      if (!startTs) startTs = ts;
      const pct = Math.min(100, ((ts - startTs) / HOLD_MS) * 100);
      if (fillEl) fillEl.style.width = pct.toFixed(1) + '%';
      if (pct >= 100) {
        finished = true;
        holdBtn.classList.remove('holding');
        holdBtn.classList.add('completed');
        if (labelEl) labelEl.textContent = 'Дедлайн закрыт ✓';
        dl.done = true;
        dl.doneAt = Date.now();
        if (Array.isArray(dl.tasks)) dl.tasks.forEach((t) => { t.done = true; });
        persistDeadlines();
        renderToday();
        renderDiary();
        renderSchedule();
        setTimeout(() => {
          closeSheet();
          showToast('Дедлайн закрыт — не выгорит!', 'success');
        }, 420);
        return;
      }
      rafId = requestAnimationFrame(stepHold);
    }

    holdBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (finished) return;
      startTs = 0;
      holdBtn.classList.add('holding');
      if (labelEl) labelEl.textContent = 'Удерживайте...';
      rafId = requestAnimationFrame(stepHold);
    });
    holdBtn.addEventListener('pointerup', cancelHold);
    holdBtn.addEventListener('pointerleave', cancelHold);
    holdBtn.addEventListener('pointercancel', cancelHold);
  }

  const reopenBtn = $('reopenDeadlineBtn');
  if (reopenBtn) {
    reopenBtn.addEventListener('click', () => {
      dl.done = false;
      dl.doneAt = 0;
      persistDeadlines();
      renderToday();
      renderDiary();
      renderSchedule();
      closeSheet();
      showToast('Дедлайн возвращён в активные');
    });
  }

  $('editDeadlineBtn').addEventListener('click', () => openDeadlineEditorSheet(dlId));
  $('deleteDeadlineBtn').addEventListener('click', () => {
    confirmDeleteAction({
      title: 'Удалить дедлайн?',
      message: `«${dl.title}» будет удалён без возможности восстановления.`,
      confirmLabel: 'Удалить',
      onConfirm: () => {
        state.deadlines = (state.deadlines || []).filter((x) => x.id !== dlId);
        persistDeadlines();
        renderToday();
        renderDiary();
        renderSchedule();
        closeSheet();
        showToast('Дедлайн удалён');
      }
    });
  });
}
