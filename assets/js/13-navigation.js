'use strict';

/* Android back handler, tab switching, horizontal swipe gestures, sheet drag, and pull-to-refresh */

/* ===== ANDROID BACK HANDLER ===== */
$('closeSubjectHubBtn').addEventListener('click', closeSubjectHub);

window.__pulseHandleBack = function () {
  if ($('sheet') && $('sheet').classList.contains('open')) {
    closeSheet();
    return true;
  }
  if ($('subjectHubOverlay') && $('subjectHubOverlay').classList.contains('open')) {
    closeSubjectHub();
    return true;
  }
  const onboard = $('onboardOverlay');
  if (onboard && onboard.classList.contains('open')) {
    if (onboard.classList.contains('show-details') || onboard.classList.contains('show-features')) {
      onboard.classList.remove('show-details', 'show-features');
      return true;
    }
    if (state.onboardingSeen) {
      closeOnboarding();
      return true;
    }
    return true;
  }
  if (state.activeTab !== 'today') {
    switchTab('today');
    return true;
  }
  return false;
};

/* ===== NAVIGATION & GESTURES ===== */
function updateDockIndicator(idx) {
  const ind = $('dockIndicator');
  if (ind) ind.style.transform = `translate3d(${idx * 100}%, 0, 0)`;
}

let swipeCleanupTimer = null;

function clearSwipeInlineStyles() {
  if (swipeCleanupTimer) {
    clearTimeout(swipeCleanupTimer);
    swipeCleanupTimer = null;
  }
  TAB_ORDER.forEach((name) => {
    const el = $(`view-${name}`);
    if (!el) return;
    el.style.transition = '';
    el.style.transform = '';
    el.style.opacity = '';
    el.style.pointerEvents = '';
  });
  const ind = $('dockIndicator');
  if (ind) ind.style.transition = '';
}

function switchTab(tabName, keepInlineTransition) {
  const nextIdx = TAB_ORDER.indexOf(tabName);
  if (nextIdx < 0) return;

  if (!keepInlineTransition) {
    clearSwipeInlineStyles();
  }

  state.activeTab = tabName;
  saveState();

  TAB_ORDER.forEach((name, idx) => {
    const el = $(`view-${name}`);
    if (!el) return;
    el.classList.remove('from-left', 'from-right');
    if (name === tabName) el.classList.add('active');
    else {
      el.classList.remove('active');
      el.classList.add(idx < nextIdx ? 'from-left' : 'from-right');
    }
  });

  document.querySelectorAll('.dock-item').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tabName);
  });

  updateDockIndicator(nextIdx);

  if (tabName === 'schedule') {
    requestAnimationFrame(() => scrollToGlobalDay(state.activeGlobalDayIdx, false));
  }
  if (state.deadlinesEnabled && (tabName === 'today' || tabName === 'schedule' || (tabName === 'diary' && state.diarySubTab === 'deadlines'))) {
    requestAnimationFrame(() => DeadlineFireEngine.syncCanvases());
  } else {
    DeadlineFireEngine.stop();
  }
}
document.querySelectorAll('.dock-item').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

const tabStageEl = $('tabStage');
const swipe = {
  active: false,
  axis: null, // null | 'x' | 'y'
  startX: 0,
  startY: 0,
  lastX: 0,
  lastTime: 0,
  vx: 0,
  dx: 0,
  curIdx: 0,
  neighborIdx: -1,
  width: 360
};

function resetNeighborStyle(idx) {
  if (idx < 0 || idx >= TAB_ORDER.length) return;
  const el = $(`view-${TAB_ORDER[idx]}`);
  if (!el) return;
  el.style.transition = 'none';
  el.style.opacity = '0';
  el.style.transform = '';
  el.style.pointerEvents = 'none';
}

tabStageEl.addEventListener('touchstart', (e) => {
  if (!e.touches || e.touches.length !== 1) return;
  if ($('sheet').classList.contains('open') || $('subjectHubOverlay').classList.contains('open')) return;
  if ($('onboardOverlay').classList.contains('open')) return;
  if (e.target.closest('input, textarea, .day-rail')) return;

  clearSwipeInlineStyles();

  const t = e.touches[0];
  if (t.clientX < 22 || t.clientX > (window.innerWidth || 360) - 22) return;
  swipe.active = true;
  swipe.axis = null;
  swipe.startX = t.clientX;
  swipe.startY = t.clientY;
  swipe.lastX = t.clientX;
  swipe.lastTime = Date.now();
  swipe.vx = 0;
  swipe.dx = 0;
  swipe.curIdx = TAB_ORDER.indexOf(state.activeTab);
  swipe.neighborIdx = -1;
  swipe.width = tabStageEl.clientWidth || window.innerWidth || 360;
}, { passive: true });

tabStageEl.addEventListener('touchmove', (e) => {
  if (!swipe.active) return;
  if (!e.touches || e.touches.length !== 1) {
    swipe.active = false;
    clearSwipeInlineStyles();
    return;
  }

  const t = e.touches[0];
  const rawDx = t.clientX - swipe.startX;
  const rawDy = t.clientY - swipe.startY;
  const absX = Math.abs(rawDx);
  const absY = Math.abs(rawDy);

  // Определяем ось один раз после выхода из мёртвой зоны 10px
  if (swipe.axis === null) {
    if (absX < 10 && absY < 10) return;
    if (absX > absY * 1.55) {
      swipe.axis = 'x';
    } else {
      swipe.axis = 'y';
      return;
    }
  }

  if (swipe.axis !== 'x') return;

  // Блокируем вертикальный скролл только после точного определения горизонтального свайпа
  e.preventDefault();

  const now = Date.now();
  const dt = Math.max(1, now - swipe.lastTime);
  const instVx = (t.clientX - swipe.lastX) / dt;
  swipe.vx = swipe.vx * 0.65 + instVx * 0.35;
  swipe.lastX = t.clientX;
  swipe.lastTime = now;

  const w = swipe.width;
  const nextNeighbor = rawDx < 0 ? swipe.curIdx + 1 : (rawDx > 0 ? swipe.curIdx - 1 : -1);
  const hasNeighbor = nextNeighbor >= 0 && nextNeighbor < TAB_ORDER.length;

  if (swipe.neighborIdx !== nextNeighbor) {
    resetNeighborStyle(swipe.neighborIdx);
    swipe.neighborIdx = hasNeighbor ? nextNeighbor : -1;
  }

  // Резинка на краях, свободный ход между вкладками
  const offsetX = hasNeighbor
    ? Math.max(-w, Math.min(w, rawDx))
    : Math.max(-w * 0.28, Math.min(w * 0.28, rawDx * 0.24));
  swipe.dx = offsetX;

  const curEl = $(`view-${TAB_ORDER[swipe.curIdx]}`);
  if (curEl) {
    curEl.style.transition = 'none';
    curEl.style.transform = `translate3d(${offsetX}px, 0, 0)`;
    curEl.style.opacity = '1';
  }

  if (hasNeighbor) {
    const nbEl = $(`view-${TAB_ORDER[swipe.neighborIdx]}`);
    if (nbEl) {
      const baseX = offsetX < 0 ? w : -w;
      nbEl.style.transition = 'none';
      nbEl.style.pointerEvents = 'none';
      nbEl.style.transform = `translate3d(${baseX + offsetX}px, 0, 0)`;
      nbEl.style.opacity = '1';
    }
    const ind = $('dockIndicator');
    if (ind) {
      ind.style.transition = 'none';
      const dockPos = swipe.curIdx - (offsetX / w);
      ind.style.transform = `translate3d(${dockPos * 100}%, 0, 0)`;
    }
  }
}, { passive: false });

function finishTabSwipe() {
  if (!swipe.active) return;
  const wasHorizontal = swipe.axis === 'x';
  swipe.active = false;
  swipe.axis = null;

  if (!wasHorizontal) return;

  const w = swipe.width;
  const offsetX = swipe.dx;
  const curEl = $(`view-${TAB_ORDER[swipe.curIdx]}`);
  const hasNeighbor = swipe.neighborIdx >= 0 && swipe.neighborIdx < TAB_ORDER.length;
  const nbEl = hasNeighbor ? $(`view-${TAB_ORDER[swipe.neighborIdx]}`) : null;
  const ind = $('dockIndicator');

  const fastFlick = Math.abs(swipe.vx) > 0.42 && Math.sign(swipe.vx) === Math.sign(offsetX);
  const shouldSwitch = hasNeighbor && (Math.abs(offsetX) > w * 0.24 || fastFlick);

  const springTr = 'transform 0.38s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.28s cubic-bezier(0.22, 1, 0.36, 1)';
  if (curEl) void curEl.offsetWidth;
  if (nbEl) void nbEl.offsetWidth;
  if (ind) ind.style.transition = '';

  if (shouldSwitch) {
    const exitX = offsetX < 0 ? -w : w;
    if (curEl) {
      curEl.style.transition = springTr;
      curEl.style.transform = `translate3d(${exitX}px, 0, 0)`;
      curEl.style.opacity = '0';
    }
    if (nbEl) {
      nbEl.style.transition = springTr;
      nbEl.style.transform = 'translate3d(0, 0, 0)';
      nbEl.style.opacity = '1';
    }
    switchTab(TAB_ORDER[swipe.neighborIdx], true);
  } else {
    if (curEl) {
      curEl.style.transition = springTr;
      curEl.style.transform = 'translate3d(0, 0, 0)';
      curEl.style.opacity = '1';
    }
    if (nbEl) {
      const backX = offsetX < 0 ? w : -w;
      nbEl.style.transition = springTr;
      nbEl.style.transform = `translate3d(${backX}px, 0, 0)`;
      nbEl.style.opacity = '0';
    }
    updateDockIndicator(swipe.curIdx);
  }

  swipeCleanupTimer = setTimeout(clearSwipeInlineStyles, 380);
}

tabStageEl.addEventListener('touchend', finishTabSwipe, { passive: true });
tabStageEl.addEventListener('touchcancel', finishTabSwipe, { passive: true });

let sheetStartY = 0, sheetDragY = 0, sheetDragging = false;
$('sheetHandleZone').addEventListener('touchstart', (e) => {
  sheetStartY = e.touches[0].clientY;
  sheetDragY = 0;
  sheetDragging = true;
  $('sheet').classList.add('dragging');
}, { passive: true });

$('sheetHandleZone').addEventListener('touchmove', (e) => {
  if (!sheetDragging) return;
  sheetDragY = Math.max(0, e.touches[0].clientY - sheetStartY);
  $('sheet').style.transform = `translate3d(0, ${sheetDragY}px, 0)`;
}, { passive: true });

$('sheetHandleZone').addEventListener('touchend', () => {
  if (!sheetDragging) return;
  sheetDragging = false;
  $('sheet').classList.remove('dragging');
  if (sheetDragY > 80) closeSheet();
  else $('sheet').style.transform = '';
});

// Theme toggle removed from Today tab; available in Settings & Onboarding

/* ===== PULL-TO-REFRESH (Browser-style Circular Orb + Live Retract) ===== */
function attachPullToRefresh(scrollEl, indicatorEl, onRefresh) {
  if (!scrollEl || !indicatorEl) return;
  let startX = 0, startY = 0, pulling = false, pullDist = 0, refreshing = false;
  const THRESHOLD = 66;
  const orbEl = indicatorEl.querySelector('.ptr-orb');
  const svgEl = indicatorEl.querySelector('.ptr-ring-svg');

  function resetIndicator() {
    indicatorEl.classList.remove('pulling', 'ready', 'refreshing');
    indicatorEl.style.height = '0px';
    indicatorEl.style.opacity = '0';
    if (svgEl) svgEl.style.transform = '';
    if (orbEl) orbEl.style.transform = '';
    pullDist = 0;
  }

  scrollEl.addEventListener('touchstart', (e) => {
    if (refreshing || !e.touches || e.touches.length !== 1) return;
    if ($('sheet').classList.contains('open') || $('onboardOverlay').classList.contains('open')) return;
    if (scrollEl.scrollTop > 2) return;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    pulling = true;
    pullDist = 0;
  }, { passive: true });

  scrollEl.addEventListener('touchmove', (e) => {
    if (!pulling || refreshing || !e.touches || e.touches.length !== 1) return;
    if (scrollEl.scrollTop > 2) {
      pulling = false;
      resetIndicator();
      return;
    }
    const dx = e.touches[0].clientX - startX;
    const dy = e.touches[0].clientY - startY;

    if (Math.abs(dx) > Math.abs(dy) * 0.9 && pullDist === 0) {
      pulling = false;
      return;
    }

    if (dy <= 6) {
      pullDist = 0;
      indicatorEl.classList.remove('ready');
      indicatorEl.style.height = '0px';
      indicatorEl.style.opacity = '0';
      return;
    }

    pullDist = Math.min(110, dy * 0.52);
    const progress = Math.min(1, pullDist / THRESHOLD);
    indicatorEl.classList.add('pulling');
    indicatorEl.style.height = `${Math.round(progress * 48)}px`;
    indicatorEl.style.opacity = String(progress.toFixed(2));
    if (orbEl) orbEl.style.transform = `scale(${(0.72 + progress * 0.28).toFixed(3)})`;
    if (svgEl) svgEl.style.transform = `rotate(${Math.round(progress * 270)}deg)`;
    indicatorEl.classList.toggle('ready', pullDist >= THRESHOLD);
  }, { passive: true });

  function endPull() {
    if (!pulling) return;
    const triggered = pullDist >= THRESHOLD;
    pulling = false;
    indicatorEl.classList.remove('pulling', 'ready');
    if (triggered) {
      refreshing = true;
      indicatorEl.classList.add('refreshing');
      indicatorEl.style.height = '48px';
      indicatorEl.style.opacity = '1';
      if (orbEl) orbEl.style.transform = 'scale(1)';
      if (svgEl) svgEl.style.transform = '';
      onRefresh();
      setTimeout(() => {
        refreshing = false;
        resetIndicator();
      }, 950);
    } else {
      resetIndicator();
    }
  }

  scrollEl.addEventListener('touchend', endPull, { passive: true });
  scrollEl.addEventListener('touchcancel', endPull, { passive: true });
}

attachPullToRefresh($('todayContent'), $('ptr-today'), () => {
  if (!requireBackendConnected()) return;
  window.AndroidBridge.syncAll();
  showToast('Синхронизация с ЛК...');
});

attachPullToRefresh($('messagesContent'), $('ptr-messages'), () => {
  if (!requireBackendConnected()) return;
  window.AndroidBridge.syncMessagesNow();
  showToast('Обновление сообщений и файлов...');
});

attachPullToRefresh($('diaryContent'), $('ptr-diary'), () => {
  if (!requireBackendConnected()) return;
  window.AndroidBridge.checkDiaryNow('', '', '', '');
  showToast('Обновление дневника...');
});

attachPullToRefresh($('settingsContent'), $('ptr-settings'), () => {
  if (!requireBackendConnected()) return;
  window.AndroidBridge.syncAll();
  showToast('Синхронизация с ЛК...');
});

$('sheetBackdrop').addEventListener('click', closeSheet);

if (window.ResizeObserver) {
  new ResizeObserver(() => {
    if (state.activeTab === 'schedule') scrollToGlobalDay(state.activeGlobalDayIdx, false);
  }).observe($('dayFeed'));
}
