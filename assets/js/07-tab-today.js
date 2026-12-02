'use strict';

/* Today tab renderer, manual check-in, Subject Hub overlay, and class detail sheet */

/* ===== RENDER TAB 1: TODAY ===== */
function renderToday() {
  formatTodayHeader();
  const container = $('todayContent');
  if (!container) return;

  if (!HAS_BRIDGE) {
    container.innerHTML = `
      <div class="empty-day anim-in" style="margin-top:26px;">
        <div class="empty-icon">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="3"/><path d="M12 18h.01"/></svg>
        </div>
        <strong>Ожидание подключения</strong>
        <span>Откройте Pulse внутри Android-приложения — все пары, сообщения и дневник загружаются напрямую из бэкенда.</span>
      </div>
    `;
    return;
  }

  const hasLoadedData = state.todayClasses.length > 0
    || Object.keys(state.semesterWeeks || {}).length > 0
    || (Array.isArray(state.diary) && state.diary.length > 0)
    || (Array.isArray(state.messages) && state.messages.length > 0);

  if (!state.account.loggedIn && !hasLoadedData) {
    if (IS_IOS_BRIDGE) {
      container.innerHTML = `
        <div class="empty-day anim-in" style="margin-top:26px;">
          <div class="empty-icon" style="background:var(--accent-soft);border-color:var(--accent-ring);color:var(--accent);">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>
          </div>
          <strong>Подключите Apple-команду</strong>
          <span style="margin-bottom:12px;">Запустите команду Pulse AutoCheck на iPhone, затем нажмите «Принять данные» для загрузки расписания, дневника и сообщений.</span>
          <div style="display:flex;flex-direction:column;gap:8px;width:100%;max-width:260px;">
            <button class="full-btn accent" id="iosImportClipBtn">Принять данные из Команды</button>
            <button class="full-btn secondary" id="iosRunSyncBtn">Запустить синхронизацию</button>
            <a class="link-btn" href="./setup.html" style="text-decoration:none;">Инструкция и установка команды</a>
          </div>
        </div>
      `;
      $('iosImportClipBtn').addEventListener('click', handleIosClipboardImport);
      $('iosRunSyncBtn').addEventListener('click', () => window.AndroidBridge.syncAll());
      return;
    }
    container.innerHTML = `
      <div class="empty-day anim-in" style="margin-top:26px;">
        <div class="empty-icon" style="background:var(--accent-soft);border-color:var(--accent-ring);color:var(--accent);">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg>
        </div>
        <strong>Войдите в ЛК СПбГУТ</strong>
        <span style="margin-bottom:10px;">Подключите аккаунт, чтобы включить автоотметку и загрузить расписание, дневник и сообщения.</span>
        <button class="pill-btn primary" id="todayLoginBtn">Войти в аккаунт</button>
      </div>
    `;
    const loginBtn = $('todayLoginBtn');
    if (loginBtn) loginBtn.addEventListener('click', openAccountSheet);
    return;
  }

  const todayList = Array.isArray(state.todayClasses) ? state.todayClasses : [];
  const autoCount = todayList.filter((c) => c.status !== 'checked' && isClassAutoActive(c)).length;
  const checkedCount = todayList.filter((c) => c.status === 'checked').length;

  let autoDesc = state.autoCheckEnabled
    ? (state.daemonStatus || (autoCount > 0 ? `Активна · ещё ${autoCount}` : 'Все активные пары отмечены'))
    : 'Приостановлена';
  if (state.scanningSemester && state.scanStatus) {
    autoDesc = state.scanStatus;
  }

  const ecgPath = 'M0,17 L34,17 L42,17 L47,13 L52,19 L58,2 L66,31 L73,13 L79,17 L134,17 L142,17 L147,13 L152,19 L158,3 L166,30 L173,13 L179,17 L232,17 L238,14 L244,19 L250,4 L258,29 L264,14 L270,17 L280,17';
  let html = `
    <div class="auto-card tap anim-in ${state.autoCheckEnabled ? 'is-on' : ''}" id="masterAutoCard">
      <div class="auto-card-top">
        <div class="auto-left">
          <div class="pulse-wrap"><div class="pulse-dot"></div></div>
          <div style="min-width:0;">
            <div class="auto-title">Автоотметка</div>
            <div class="auto-desc" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(autoDesc)}</div>
          </div>
        </div>
        <button class="auto-toggle-btn ${state.autoCheckEnabled ? 'is-on' : ''}" id="masterAutoSwitch" aria-pressed="${state.autoCheckEnabled}">
          ${state.autoCheckEnabled ? 'Включена' : 'Включить'}
        </button>
      </div>
      <div class="pulse-ecg-wrap" aria-hidden="true">
        <svg class="pulse-ecg-svg" viewBox="0 0 280 34" preserveAspectRatio="none">
          <line class="pulse-ecg-grid" x1="0" y1="17" x2="280" y2="17" stroke-dasharray="3 4" />
          <line class="pulse-ecg-flat" x1="0" y1="17" x2="280" y2="17" />
          ${state.autoCheckEnabled ? `
          <path class="pulse-ecg-live" d="${ecgPath}" pathLength="1000" stroke-dasharray="280 1000" stroke-dashoffset="280">
            <animate attributeName="stroke-dashoffset" from="280" to="-1000" dur="3.0s" repeatCount="indefinite" />
          </path>
          <circle class="pulse-ecg-dot" r="2.7">
            <animateMotion dur="3.0s" repeatCount="indefinite" path="${ecgPath}" calcMode="linear" keyTimes="0;0.78125;1" keyPoints="0;1;1" />
            <animate attributeName="opacity" values="0;1;1;0;0" keyTimes="0;0.03;0.76;0.82;1" dur="3.0s" repeatCount="indefinite" />
          </circle>
          ` : ''}
        </svg>
      </div>
    </div>
  `;

  if (state.serverWarning) {
    html += `
      <div class="state-banner anim-in" style="border-color:var(--warn);padding:10px 12px;margin-bottom:10px;align-items:center;">
        <div class="state-banner-icon warn" style="width:30px;height:30px;border-radius:10px;">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
        </div>
        <div style="flex:1;min-width:0;">
          <div class="row-title" style="font-size:12.5px;">${escapeHtml(state.serverWarning)}</div>
        </div>
        <button type="button" class="pill-btn" id="restartDaemonBtn" style="height:28px;font-size:11px;padding:0 10px;">Перезапустить</button>
      </div>
    `;
  }

  const isInitialLoading = state.scanningSemester || /загрузк|проверк/i.test(state.daemonStatus || '');
  if (isInitialLoading) {
    const loadLabel = state.scanningSemester && state.scanStatus
      ? state.scanStatus
      : 'Идёт загрузка данных с сервера lk.sut.ru…';
    html += `
      <div class="sync-banner anim-in">
        <span class="spinner" style="flex-shrink:0;"></span>
        <span>${escapeHtml(loadLabel)} Расписание может обновляться несколько секунд.</span>
      </div>
    `;
  }
 const isTestUpdate = !!(state.updateInfo && (state.updateInfo.isTestRepo || state.updateInfo.isFallback));
  if (state.updateInfo && state.updateInfo.hasUpdate && !isTestUpdate && state.dismissedUpdateVersion !== state.updateInfo.latestVersion) {
    html += `
      <div class="state-banner tap anim-in" id="todayUpdateBanner" style="border-color:var(--accent-ring);align-items:center;">
        <div class="state-banner-icon">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
        </div>
        <div style="flex:1;min-width:0;">
          <div class="row-title" style="font-weight:600;">Вышла версия ${escapeHtml(state.updateInfo.latestVersion)}</div>
          <div class="row-sub">Нажмите, чтобы скачать и установить обновление</div>
        </div>
        <span class="badge accent">Обновить</span>
      </div>
    `;
  } else if (shouldShowStarBanner()) {
    html += `
      <div class="state-banner anim-in" id="todayStarBanner" style="flex-direction:column;gap:10px;">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;width:100%;">
          <div>
            <div class="row-title" style="font-weight:600;">Нравится Pulse? ⭐</div>
            <div class="row-sub" style="line-height:1.4;">Если приложение экономит тебе время, будем рады звёздочке на GitHub обоим разработчикам — это лучшая мотивация развивать проект.</div>
          </div>
          <button type="button" id="dismissStarBtn" aria-label="Скрыть" style="border:none;background:transparent;color:var(--text-muted);font-size:16px;padding:2px 4px;cursor:pointer;">✕</button>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="pill-btn" data-star-url="${PRIMARY_REPO_URL}">⭐ Daniitl</button>
          <button type="button" class="pill-btn" data-star-url="${FALLBACK_REPO_URL}">⭐ g1tm4estr0</button>
        </div>
      </div>
    `;
  }
  const todayDateStr = getTodayDateStr();
  const todayNotes = state.notesEnabled ? getNotesForDate(todayDateStr) : [];
  if (state.notesEnabled && todayNotes.length) {
    html += renderDayNotesBoxHtml(todayDateStr, todayNotes, {
      id: 'todayNotesBox',
      anim: true,
      heading: `Заметки (${todayNotes.length})`,
      actionLabel: 'Изменить',
      titleLabel: 'Сегодня · ' + todayDateStr
    });
  }

  const todayDeadlines = getActiveDeadlinesForDate(todayDateStr);
  const todayAttachedByIdx = {};
  const todayStandaloneDls = [];
  todayDeadlines.forEach((dl) => {
    let matchedAny = false;
    todayList.forEach((cls, idx) => {
      if (doesDeadlineMatchLesson(dl, cls)) {
        if (!todayAttachedByIdx[idx]) todayAttachedByIdx[idx] = [];
        todayAttachedByIdx[idx].push(dl);
        matchedAny = true;
      }
    });
    if (!matchedAny) todayStandaloneDls.push(dl);
  });

  if (todayStandaloneDls.length) {
    html += `
      <div class="section-label">
        <span>Дедлайны</span>
        <span class="tabular">${todayStandaloneDls.length}</span>
      </div>
      <div class="dl-list" style="margin-bottom:14px;">
        ${todayStandaloneDls.map((dl, idx) => {
          const info = getDeadlineStageInfo(dl.dueDate);
          const tasks = Array.isArray(dl.tasks) ? dl.tasks : [];
          const doneCnt = tasks.filter((t) => t.done).length;
          const flames = renderFireplaceFlamesHtml(info.stage);
          return `
            <article class="dl-card tap anim-in dl-stage-${info.stage}" style="--d:${Math.min(idx * 35, 180)}ms" data-open-today-dl="${escapeHtml(dl.id)}">
              ${flames}
              <div class="dl-card-inner">
                <div class="dl-top">
                  <div class="dl-title">${escapeHtml(dl.title)}</div>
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
    `;
  }

  const upcomingControls = getUpcomingControlEvents(14).filter((ev) => !ev.day.isToday);
  if (upcomingControls.length) {
    html += `
      <div class="section-label">
        <span>Ближайшие зачёты и экзамены</span>
        <button type="button" class="pill-btn" id="todayOpenCalControlsBtn" style="height:24px;font-size:11px;padding:0 9px;">Календарь →</button>
      </div>
      <div class="exam-upcoming-list anim-in" style="margin-bottom:14px;">
        ${upcomingControls.slice(0, 4).map((ev) => `
          <div class="exam-upcoming-row tap control-${ev.typeKey}" data-jump-control-day="${ev.dayIdx}">
            <div class="exam-upcoming-bar bar-${ev.typeKey}"></div>
            <div style="min-width:0;flex:1;">
              <div class="exam-upcoming-title">${escapeHtml(ev.lesson.subject)}</div>
              <div class="exam-upcoming-sub tabular">
                <span class="type-pill type-${ev.typeKey}">${escapeHtml(ev.lesson.type)}</span>
                <span>${escapeHtml(ev.day.weekday.slice(0, 2))}, ${escapeHtml(ev.day.num)} ${escapeHtml(ev.day.month)} · ${escapeHtml(ev.lesson.start)}${ev.lesson.room && ev.lesson.room !== '—' ? ' · ' + escapeHtml(ev.lesson.room) : ''}</span>
              </div>
            </div>
            <span class="badge ${ev.countdown.diffDays <= 2 ? 'warn' : 'accent'} tabular">${escapeHtml(ev.countdown.label)}</span>
          </div>
        `).join('')}
      </div>
    `;
  }

  html += `
    <div class="section-label">
      <span>Пары сегодня</span>
      <span class="tabular">${checkedCount} из ${todayList.length}</span>
    </div>
  `;

  if (!todayList.length) {
    html += `
      <div class="empty-day anim-in" style="--d:60ms;margin-top:${todayStandaloneDls.length ? '4px' : '16px'};">
        <div class="empty-icon">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>
        </div>
        <strong>На сегодня пар нет</strong>
        <span>Можно отдохнуть или нажать синхронизацию, чтобы проверить изменения.</span>
      </div>
    `;
  } else {
    html += `<div class="class-list">`;
    todayList.forEach((cls, idx) => {
      const isChecking = checkingIds.has(cls.id);
      const isChecked = cls.status === 'checked';
      const isLive = cls.status === 'live';
      const autoOn = isClassAutoActive(cls);
      const tKey = getTypeKey(cls);
      const isCtrl = isControlLesson(cls);
      const attachedDls = todayAttachedByIdx[idx] || [];
      const hasMergedDl = attachedDls.length > 0;
      const mergedUrgent = hasMergedDl ? pickMostUrgentDeadlineInfo(attachedDls) : null;
      const mergedFlames = mergedUrgent ? renderFireplaceFlamesHtml(mergedUrgent.stage) : '';

      let statusBadge = '';
      if (isChecked) {
        statusBadge = `<span class="badge accent"><span class="badge-dot"></span>Отмечен${cls.checkedAt ? ' · ' + escapeHtml(cls.checkedAt) : ''}</span>`;
      } else if (cls.waitingTeacher) {
        statusBadge = `<span class="badge warn"><span class="badge-dot"></span>Препод не начал пару</span>`;
      } else if (isLive) {
        statusBadge = `<span class="badge ink"><span class="badge-dot"></span>Идёт сейчас</span>`;
      } else if (isCtrl) {
        statusBadge = `<span class="type-pill type-${tKey}">${escapeHtml(cls.type)}</span>`;
      } else if (autoOn) {
        statusBadge = `<span class="badge accent">Авто</span>`;
      } else {
        statusBadge = `<span class="badge">Вручную</span>`;
      }

      const canCheckInNow = !!(cls.raspId && cls.weekId);
      let btnHtml = '';
      if (isChecking) {
        btnHtml = `<button class="check-btn primary" disabled><span class="spinner"></span>Отметка</button>`;
      } else if (isChecked) {
        btnHtml = `<button class="check-btn checked" data-action="toggle-check" data-id="${escapeHtml(cls.id)}">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
          Отмечен
        </button>`;
      } else if (cls.isPast) {
        btnHtml = `<span class="badge" style="opacity:0.7;">Завершена</span>`;
      } else if (canCheckInNow) {
        btnHtml = `<button class="check-btn primary" data-action="check-in" data-id="${escapeHtml(cls.id)}">Отметиться</button>`;
      } else {
        btnHtml = `<span class="badge ${(cls.waitingTeacher || isLive) ? 'warn' : ''}">Пара не началась</span>`;
      }

      const pastCls = (cls.isPast && !hasMergedDl) ? 'is-past' : (isChecked ? 'is-done' : '');
      const ordBadge = getLessonOrderBadgeHtml(todayDateStr, cls.start, cls.subject, cls.type);
      const absMeta = findDiaryAbsenceForLesson(todayDateStr, cls.subject);
      const absBadge = absMeta ? `<span class="badge ${absMeta.badgeClass}" title="${escapeHtml(absMeta.label)}">${escapeHtml(absMeta.code)}</span>` : '';
      const mergedDlStripHtml = hasMergedDl
        ? `<div class="sched-dl-merged-list" style="margin-top:8px;">${attachedDls.map((dl) => {
            const info = getDeadlineStageInfo(dl.dueDate);
            const tasks = Array.isArray(dl.tasks) ? dl.tasks : [];
            const doneCnt = tasks.filter((t) => t.done).length;
            return `
              <div class="sched-dl-strip tap" data-open-today-dl="${escapeHtml(dl.id)}">
                <div class="sched-dl-strip-main">
                  <span class="sched-dl-strip-title">${escapeHtml(dl.title)}</span>
                  ${tasks.length ? `<span class="badge tabular" style="font-size:10.5px;padding:2px 7px;">✓ ${doneCnt}/${tasks.length}</span>` : ''}
                </div>
              </div>
            `;
          }).join('')}</div>`
        : '';

      const mergedCls = hasMergedDl ? `dl-lesson-merged dl-stage-${mergedUrgent.stage}` : '';
      const ctrlCls = isCtrl ? `is-control control-${tKey}` : '';
      html += `
        <article class="class-card tap anim-in bar-${tKey} ${isLive ? 'is-live' : ''} ${pastCls} ${mergedCls} ${ctrlCls}" style="--d:${Math.min(idx * 40, 200)}ms" data-open-class="${escapeHtml(cls.id)}">
          ${mergedFlames}
          <div class="class-card-inner">
            <div class="class-top">
              <span class="class-time tabular">${escapeHtml(cls.start)}${cls.end ? ' – ' + escapeHtml(cls.end) : ''}</span>
              <div style="display:flex;align-items:center;gap:5px;">
                ${absBadge}
                ${statusBadge}
              </div>
            </div>
            <div class="title-with-ord">
              <div class="class-name">${escapeHtml(cls.subject)}</div>
              ${ordBadge ? `<span class="ord-chip">${ordBadge}</span>` : ''}
            </div>
            <div class="class-meta-row">
              <span class="type-pill type-${tKey}">${escapeHtml(formatLessonTypePillText(cls.type, cls.subject, cls.teacher))}</span>
              <span class="class-meta">${escapeHtml(cls.room)}</span>
            </div>
            <div class="class-footer">
              <span class="class-meta" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(cls.teacher)}</span>
              ${btnHtml}
            </div>
            ${mergedDlStripHtml}
          </div>
        </article>
      `;
    });
    html += `</div>`;
  }

  container.innerHTML = html;
  const restartBtn = $('restartDaemonBtn');
  if (restartBtn) {
    restartBtn.addEventListener('click', () => {
      if (!requireBackendConnected()) return;
      if (window.AndroidBridge.restartAutoCheck) {
        window.AndroidBridge.restartAutoCheck();
      } else {
        window.AndroidBridge.setAutoCheckEnabled(true);
      }
      showToast('Перезапуск автоотметки...');
    });
  }

  const updBanner = $('todayUpdateBanner');
  if (updBanner) updBanner.addEventListener('click', openUpdateSheet);

  const dismissStar = $('dismissStarBtn');
  if (dismissStar) dismissStar.addEventListener('click', dismissStarBanner);

  container.querySelectorAll('[data-star-url]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openExternalLink(btn.dataset.starUrl);
      dismissStarBanner();
    });
  });
  const todayNotesBox = $('todayNotesBox');
  if (todayNotesBox) {
    todayNotesBox.addEventListener('click', (e) => {
      const expBtn = e.target.closest('[data-toggle-notes-expand]');
      if (expBtn) {
        e.stopPropagation();
        const ds = expBtn.dataset.toggleNotesExpand;
        expandedNoteDates[ds] = !expandedNoteDates[ds];
        renderToday();
        return;
      }
      const modBtn = e.target.closest('[data-open-notes-modal]');
      if (modBtn) {
        e.stopPropagation();
        openDayNotesSheet(modBtn.dataset.openNotesModal, modBtn.dataset.notesTitle);
        return;
      }
      openDayNotesSheet(getTodayDateStr(), 'Сегодня · ' + getTodayDateStr());
    });
  }

  const autoSw = $('masterAutoSwitch');
  if (autoSw) autoSw.addEventListener('click', (e) => { e.stopPropagation(); toggleMasterAutoCheck(); });
  const autoCard = $('masterAutoCard');
  if (autoCard) autoCard.addEventListener('click', toggleMasterAutoCheck);

  container.querySelectorAll('[data-action="check-in"]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      performCheckIn(btn.dataset.id);
    });
  });

  container.querySelectorAll('[data-action="toggle-check"]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openClassSheet(btn.dataset.id);
    });
  });

  container.querySelectorAll('[data-open-today-dl]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      openDeadlineDetailSheet(el.dataset.openTodayDl);
    });
  });

  const openCalControlsBtn = $('todayOpenCalControlsBtn');
  if (openCalControlsBtn) {
    openCalControlsBtn.addEventListener('click', () => {
      switchTab('schedule');
      requestAnimationFrame(openScheduleCalendarSheet);
    });
  }

  container.querySelectorAll('[data-jump-control-day]').forEach((row) => {
    row.addEventListener('click', () => jumpToScheduleDay(Number(row.dataset.jumpControlDay)));
  });

  container.querySelectorAll('[data-open-class]').forEach((card) => {
    card.addEventListener('click', () => openClassSheet(card.dataset.openClass));
  });

  if (todayDeadlines.length && state.activeTab === 'today') {
    requestAnimationFrame(() => DeadlineFireEngine.syncCanvases());
  }
}

function performCheckIn(id) {
  if (!requireBackendConnected()) return;
  const cls = state.todayClasses.find((c) => c.id === id);
  if (!cls || cls.status === 'checked' || checkingIds.has(id)) return;
  checkingIds.add(id);
  renderToday();

  try {
    window.AndroidBridge.manualCheckIn(cls.raspId || '', cls.weekId || '', cls.start || '', cls.subject || '');
    showToast(`Отправка отметки: ${cls.subject}`);
  } catch (e) {
    checkingIds.delete(id);
    renderToday();
    showToast('Ошибка отправки отметки', 'error');
    return;
  }
  setTimeout(() => {
    checkingIds.delete(id);
    syncFromAndroid(true);
  }, 2600);
}

function extractSurname(name) {
  return String(name || '').trim().toLowerCase().replace(/ё/g, 'е').split(/[\s.,]+/)[0] || '';
}

function findGroupFilesForTeachers(teacherNames) {
  const surnames = new Set((teacherNames || []).map(extractSurname).filter((s) => s.length >= 3));
  if (!surnames.size) return [];
  return (state.groupFiles || []).filter((f) => {
    const authorSur = extractSurname(f.author);
    if (authorSur && surnames.has(authorSur)) return true;
    const lowAuthor = String(f.author || '').toLowerCase().replace(/ё/g, 'е');
    for (const s of surnames) {
      if (lowAuthor.includes(s)) return true;
    }
    return false;
  });
}

function findNextLessonForSubject(subjectName, afterDateStr, afterStartTime, filterType) {
  const flat = getAllDaysFlat();
  const subjLow = String(subjectName || '').trim().toLowerCase();
  const typeLow = String(filterType || '').trim().toLowerCase();
  if (!subjLow || !flat.length) return null;

  let refTs = 0;
  if (afterDateStr) {
    const d = parseDateStrToMidnight(afterDateStr);
    if (d) refTs = d.getTime() + Math.max(0, parseHmToMins(afterStartTime || '00:00')) * 60000;
  } else {
    refTs = Date.now();
  }

  for (let i = 0; i < flat.length; i++) {
    const day = flat[i];
    const dt = parseDateStrToMidnight(day.dateStr);
    if (!dt) continue;
    const lessons = day.lessons || [];
    for (let k = 0; k < lessons.length; k++) {
      const l = lessons[k];
      const ln = String(l.subject || '').trim().toLowerCase();
      if (ln !== subjLow && !ln.includes(subjLow) && !subjLow.includes(ln)) continue;
      if (typeLow && String(l.type || '').trim().toLowerCase() !== typeLow) continue;
      const lTs = dt.getTime() + Math.max(0, parseHmToMins(l.start || '00:00')) * 60000;
      if (lTs > refTs) {
        return { dayIdx: i, day, lesson: l };
      }
    }
  }
  return null;
}

function closeSubjectHub() {
  const ov = $('subjectHubOverlay');
  if (ov) {
    ov.classList.remove('open');
    ov.setAttribute('aria-hidden', 'true');
  }
}

function jumpToScheduleDay(dayIdx) {
  closeSheet();
  closeSubjectHub();
  switchTab('schedule');
  requestAnimationFrame(() => scrollToGlobalDay(dayIdx, true));
}

function openSubjectHubSheet(subjectName, optionalTeacher, refDateStr, refStart, filterType, showPast) {
  const subj = String(subjectName || '').trim();
  if (!subj) return;
  closeSheet();
  const subjNorm = normalizeSubjectName(subj);
  const flat = getAllDaysFlat();

  const exactOccurrences = [];
  const fuzzyOccurrences = [];
  const teacherMap = {}; // surname -> { fullName, types: Set }
  const typesSet = new Set();

  function regTeacher(rawT, tType) {
    if (!rawT || rawT === 'Преподаватель не указан') return;
    const full = resolveFullTeacherName(rawT);
    const sur = extractSurname(full) || full.toLowerCase();
    if (!teacherMap[sur]) teacherMap[sur] = { fullName: full, types: new Set() };
    if (full.length > teacherMap[sur].fullName.length) teacherMap[sur].fullName = full;
    if (tType) teacherMap[sur].types.add(tType);
  }

  if (optionalTeacher) regTeacher(optionalTeacher, filterType || '');

  flat.forEach((day, dayIdx) => {
    (day.lessons || []).forEach((l) => {
      const ln = normalizeSubjectName(l.subject);
      if (!ln) return;
      if (ln === subjNorm) {
        exactOccurrences.push({ dayIdx, day, lesson: l });
      } else if (ln.includes(subjNorm) || subjNorm.includes(ln)) {
        fuzzyOccurrences.push({ dayIdx, day, lesson: l });
      }
    });
  });

  const allOccurrences = exactOccurrences.length ? exactOccurrences : fuzzyOccurrences;
  allOccurrences.forEach((o) => {
    regTeacher(o.lesson.teacher, o.lesson.type);
    if (o.lesson.type) typesSet.add(o.lesson.type);
  });

  const teachersList = Object.values(teacherMap);
  const teacherNames = teachersList.map((t) => t.fullName);
  const nextMatch = findNextLessonForSubject(subj, refDateStr || '', refStart || '', filterType || '');

  const diaryMatch = (state.diary || []).find((d) => normalizeSubjectName(d.subject) === subjNorm)
    || (state.diary || []).find((d) => {
      const dn = normalizeSubjectName(d.subject);
      return dn && (dn.includes(subjNorm) || subjNorm.includes(dn));
    });
  const diaryStats = diaryMatch ? getEffectiveSubjectAttendance(diaryMatch) : null;
  const diaryGrades = diaryMatch ? getSubjectGradeEntries(diaryMatch) : [];
  const nums = diaryGrades.map((g) => Number(g.value)).filter((n) => !Number.isNaN(n) && n >= 2 && n <= 5);
  const avgStr = nums.length ? (nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2) : '';

  const matchedFiles = findGroupFilesForTeachers(teacherNames);

  const nextLabel = filterType ? `Ближайшая · ${filterType}` : 'Ближайшая пара';
  const nextHtml = nextMatch
    ? `<div class="hub-next-card tap" id="hubJumpNextBtn">
        <div style="min-width:0;flex:1;">
          <div style="font-size:11px;font-weight:600;color:var(--accent);margin-bottom:2px;">${escapeHtml(nextLabel)}</div>
          <div class="row-title tabular" style="font-size:14px;">${escapeHtml(nextMatch.day.weekday)}, ${escapeHtml(nextMatch.day.num)} ${escapeHtml(nextMatch.day.month)} · ${escapeHtml(nextMatch.lesson.start)}</div>
          <div class="row-sub">${escapeHtml(nextMatch.lesson.type)}${nextMatch.lesson.room ? ' · ' + escapeHtml(nextMatch.lesson.room) : ''}</div>
        </div>
        <span class="badge accent">Перейти →</span>
      </div>`
    : `<div class="hub-next-card" style="background:var(--surface);border-color:var(--border);">
        <div>
          <div style="font-size:11px;font-weight:600;color:var(--text-muted);">${escapeHtml(nextLabel)}</div>
          <div class="row-title" style="font-size:13px;">Больше нет в этом семестре</div>
        </div>
      </div>`;

  const diaryControls = diaryMatch ? getSubjectControls(diaryMatch) : [];
  const controlOccurrences = allOccurrences.filter((o) => isControlLesson(o.lesson));
  const finalDiaryControls = diaryControls.filter((c) => c.type && c.type !== 'Аттестация');
  let controlsBlockHtml = '';
  if (controlOccurrences.length) {
    controlsBlockHtml = `<div class="section-label" style="margin-bottom:8px;"><span>Зачёт и экзамен (${controlOccurrences.length})</span></div>
       <div class="diary-detail-list" style="margin-bottom:14px;">${controlOccurrences.map((o) => {
         const isPastCtrl = isLessonPast(o.day.dateStr, o.lesson.start, o.lesson.end);
         const tKey = getTypeKey(o.lesson);
         const cd = getControlDaysCountdown(o.day.dateStr);
         const matchedDiaryCtrl = diaryControls.find((c) => getTypeKey(c.type) === tKey && String(c.value || '').trim());
         const resultChip = matchedDiaryCtrl ? formatControlChipHtml(matchedDiaryCtrl) : '';
         const cdBadge = !isPastCtrl && cd.label
           ? `<span class="badge ${cd.diffDays <= 2 ? 'warn' : 'accent'} tabular" style="padding:1px 7px;font-size:10.5px;">${escapeHtml(cd.label)}</span>`
           : '';
         return `
           <div class="diary-detail-row tap" data-hub-day="${o.dayIdx}" style="padding:10px 12px;${isPastCtrl ? 'opacity:0.58;' : 'background:var(--type-' + tKey + '-soft);border-color:var(--type-' + tKey + '-ring);'}">
             <div style="min-width:0;flex:1;">
               <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px;">
                 <span class="type-pill type-${tKey}">${escapeHtml(o.lesson.type)}</span>
                 ${cdBadge}
                 ${resultChip}
               </div>
               <div class="row-title tabular" style="font-size:13.5px;">${escapeHtml(o.day.weekday)}, ${escapeHtml(o.day.num)} ${escapeHtml(o.day.month)} · ${escapeHtml(o.lesson.start)}</div>
               ${o.lesson.room && o.lesson.room !== '—' ? `<div class="row-sub">${escapeHtml(o.lesson.room)}</div>` : ''}
             </div>
             <span class="badge ${isPastCtrl ? '' : 'accent'}">${isPastCtrl ? 'Прошло' : 'Перейти →'}</span>
           </div>
         `;
       }).join('')}</div>`;
  } else if (finalDiaryControls.length) {
    controlsBlockHtml = `<div class="section-label" style="margin-bottom:8px;"><span>Зачёт и экзамен</span></div>
       <div class="diary-detail-list" style="margin-bottom:14px;">${finalDiaryControls.map((c) => {
         const tKey = getTypeKey(c.type);
         const resultChip = String(c.value || '').trim() ? formatControlChipHtml(c) : '';
         const dateText = c.date ? `${c.date}${c.dowFull ? ' · ' + c.dowFull : ''}` : 'Дата пока не назначена в расписании';
         return `
           <div class="diary-detail-row" style="padding:10px 12px;border-color:var(--type-${tKey}-ring);">
             <div style="min-width:0;flex:1;">
               <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:3px;">
                 <span class="type-pill type-${tKey}">${escapeHtml(c.label || c.type)}</span>
                 ${resultChip}
               </div>
               <div class="row-sub tabular">${escapeHtml(dateText)}</div>
             </div>
           </div>
         `;
       }).join('')}</div>`;
  }

  const statsHtml = (diaryStats || avgStr || (diaryMatch && diaryMatch.credit))
    ? `<div class="diary-kpi-chips" style="margin-bottom:14px;">
        ${diaryStats ? `<span class="badge accent tabular">Посещ. ${diaryStats.pct}% (${diaryStats.attended}/${diaryStats.total})</span>` : ''}
        ${avgStr ? `<span class="badge success tabular">Ср. балл ${avgStr}</span>` : ''}
        ${diaryMatch && diaryMatch.credit ? `<span class="badge">${escapeHtml(diaryMatch.credit)}</span>` : ''}
        ${diaryMatch ? `<button type="button" class="badge tap" id="hubOpenDiaryBtn" style="border:1px solid var(--border-strong);cursor:pointer;">Дневник →</button>` : ''}
      </div>`
    : '';

  const teachersHtml = teachersList.length
    ? `<div class="section-label" style="margin-bottom:8px;"><span>Преподаватели (${teachersList.length})</span></div>` +
      teachersList.map((t, idx) => {
        const sur = extractSurname(t.fullName);
        const existingChat = (state.messages || []).find((m) => extractSurname(m.sender) === sur);
        const tInit = getRealInitials(t.fullName) || 'ПР';
        const tPills = Array.from(t.types).map((tp) => `<span class="type-pill type-${getTypeKey(tp)}">${escapeHtml(tp)}</span>`).join('');
        return `
          <div class="hub-teacher-card">
            <div class="hub-teacher-left">
              <div class="avatar" style="width:36px;height:36px;font-size:12px;">${escapeHtml(tInit)}</div>
              <div style="min-width:0;flex:1;">
                <div class="row-title" style="font-size:13.5px;font-weight:600;line-height:1.25;">${escapeHtml(t.fullName)}</div>
                ${tPills ? `<div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px;">${tPills}</div>` : ''}
              </div>
            </div>
            <button type="button" class="pill-btn" data-hub-teacher-chat="${idx}" style="height:32px;padding:0 11px;flex-shrink:0;color:var(--accent);border-color:var(--accent-ring);background:var(--accent-soft);">
              ${existingChat ? 'Чат' : 'Написать'}
            </button>
          </div>
        `;
      }).join('')
    : '';

  const filesHtml = matchedFiles.length
    ? `<div class="section-label" style="margin-top:12px;margin-bottom:8px;">
        <span>Файлы преподавателей (${matchedFiles.length})</span>
        <button type="button" class="pill-btn" id="hubAllFilesBtn" style="height:24px;font-size:11px;padding:0 9px;">Все →</button>
      </div>` +
      matchedFiles.slice(0, 4).map((f) => `
        <div class="file-item tap" data-hub-file="${escapeHtml(f.id)}" style="padding:10px 12px;margin-bottom:6px;">
          <div class="file-ext" style="width:34px;height:34px;font-size:10px;">${escapeHtml(f.ext || 'FILE')}</div>
          <div class="msg-body">
            <div class="msg-name" style="font-size:13px;">${escapeHtml(f.name)}</div>
            <div class="msg-preview" style="font-size:11.5px;">${escapeHtml(f.author || '')} · ${escapeHtml(f.date || '')}</div>
          </div>
        </div>
      `).join('')
    : '';

  const typesArr = Array.from(typesSet);
  const rulesHtml = typesArr.length
    ? `<div class="section-label" style="margin-top:12px;margin-bottom:8px;"><span>Автоотметка</span></div>
       <div class="rule-pills" style="margin-bottom:14px;">${typesArr.map((t) => {
         const on = isSubjectTypeAuto(subj, t);
         const tKey = getTypeKey(t);
         return `<button type="button" class="toggle-chip c-${tKey} ${on ? 'active' : ''}" data-hub-rule="${escapeHtml(t)}"><span class="color-dot dot-${tKey}"></span>${escapeHtml(t)}</button>`;
       }).join('')}</div>`
    : '';

  const pastOccurrences = allOccurrences.filter((o) => isLessonPast(o.day.dateStr, o.lesson.start, o.lesson.end)).reverse();
  const upcomingDates = allOccurrences.filter((o) => !isLessonPast(o.day.dateStr, o.lesson.start, o.lesson.end)).slice(0, 14);
  const showingPast = !!showPast;

  const renderOccRow = (o, isPastRow) => `
    <div class="diary-detail-row tap" data-hub-day="${o.dayIdx}" style="padding:9px 12px;${isPastRow ? 'opacity:0.52;filter:saturate(0.65);' : ''}">
      <div style="min-width:0;">
        <div class="row-title tabular" style="font-size:13px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <span>${escapeHtml(o.day.weekday.slice(0, 2))}, ${escapeHtml(o.day.num)} ${escapeHtml(o.day.month)} · ${escapeHtml(o.lesson.start)}</span>
          ${o.day.isToday ? '<span class="badge accent" style="padding:1px 7px;font-size:10.5px;">Сегодня</span>' : ''}
        </div>
        <div class="row-sub">${escapeHtml(o.lesson.room || '')}</div>
      </div>
      <span class="type-pill type-${getTypeKey(o.lesson)}">${escapeHtml(o.lesson.type)}</span>
    </div>
  `;

  const upcomingBlockHtml = allOccurrences.length
    ? `<div class="section-label" style="margin-top:4px;margin-bottom:8px;">
        <span>Ближайшие занятия (${upcomingDates.length})</span>
        ${pastOccurrences.length ? `<button type="button" class="pill-btn" id="hubTogglePastBtn" style="height:26px;font-size:11.5px;padding:0 10px;">${showingPast ? 'Скрыть прошедшие' : `Прошедшие (+${pastOccurrences.length})`}</button>` : `<span class="tabular">${pluralPairs(allOccurrences.length)} всего</span>`}
      </div>`
      + (upcomingDates.length
          ? `<div class="diary-detail-list">${upcomingDates.map((o) => renderOccRow(o, false)).join('')}</div>`
          : '<div class="row-sub" style="margin-bottom:12px;">Предстоящих пар в семестре нет</div>')
    : '';

  const pastBlockHtml = (showingPast && pastOccurrences.length)
    ? `<div class="section-label" style="margin-top:6px;margin-bottom:8px;"><span>Прошедшие пары (${pastOccurrences.length})</span></div>
       <div class="diary-detail-list">${pastOccurrences.map((o) => renderOccRow(o, true)).join('')}</div>`
    : '';

  const datesHtml = upcomingBlockHtml + pastBlockHtml;

  const subjNote = state.notesEnabled ? getSubjectNote(subj) : '';
  const body = $('subjectHubBody');
  body.innerHTML = `
    <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:12px;">
      <div style="min-width:0;flex:1;">
        <h2 style="font-size:20px;font-weight:700;letter-spacing:-0.03em;line-height:1.2;">${escapeHtml(subj)}</h2>
        ${subjNote ? `<div style="margin-top:6px;">${renderSubjectNoteChipHtml(subj)}</div>` : ''}
      </div>
      ${state.notesEnabled ? `<button type="button" class="note-add-btn ${subjNote ? 'has-notes' : ''}" id="hubSubjNoteBtn" aria-label="Краткая заметка к предмету" title="Краткая заметка к предмету" style="margin-top:2px;">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
      </button>` : ''}
    </div>
    ${nextHtml}
    ${controlsBlockHtml}
    ${statsHtml}
    ${teachersHtml}
    ${filesHtml}
    ${rulesHtml}
    ${datesHtml}
  `;
  body.scrollTop = 0;

  const ov = $('subjectHubOverlay');
  ov.classList.add('open');
  ov.setAttribute('aria-hidden', 'false');

  const jumpNext = $('hubJumpNextBtn');
  if (jumpNext && nextMatch) jumpNext.addEventListener('click', () => jumpToScheduleDay(nextMatch.dayIdx));

  const openDiaryBtn = $('hubOpenDiaryBtn');
  if (openDiaryBtn && diaryMatch) {
    openDiaryBtn.addEventListener('click', () => {
      closeSubjectHub();
      openDiarySubjectSheet(diaryMatch);
    });
  }

  const togglePastBtn = $('hubTogglePastBtn');
  if (togglePastBtn) {
    togglePastBtn.addEventListener('click', () => {
      openSubjectHubSheet(subj, optionalTeacher, refDateStr, refStart, filterType, !showingPast);
    });
  }

  const hubNoteBtn = $('hubSubjNoteBtn');
  if (hubNoteBtn) {
    hubNoteBtn.addEventListener('click', () => {
      openSubjectNoteSheet(subj, () => {
        openSubjectHubSheet(subj, optionalTeacher, refDateStr, refStart, filterType, showingPast);
      });
    });
  }

  body.querySelectorAll('[data-hub-teacher-chat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tObj = teachersList[Number(btn.dataset.hubTeacherChat)];
      if (!tObj) return;
      const sur = extractSurname(tObj.fullName);
      const existingChat = (state.messages || []).find((m) => extractSurname(m.sender) === sur);
      closeSubjectHub();
      if (existingChat) openMessageSheet(existingChat.id);
      else openComposeMessageSheet(tObj.fullName);
    });
  });

  body.querySelectorAll('[data-hub-file]').forEach((el) => {
    el.addEventListener('click', () => openFileSheet(el.dataset.hubFile));
  });

  const allFilesBtn = $('hubAllFilesBtn');
  if (allFilesBtn) {
    allFilesBtn.addEventListener('click', () => {
      state.msgSubTab = 'files';
      state.filesTeacherFilter = { label: subj, surnames: teacherNames.map(extractSurname).filter(Boolean) };
      saveState();
      closeSubjectHub();
      switchTab('messages');
      renderMessages();
    });
  }

  body.querySelectorAll('[data-hub-rule]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = btn.dataset.hubRule;
      setSubjectTypeRule(subj, t, !isSubjectTypeAuto(subj, t));
      syncAfterRulesChange();
      openSubjectHubSheet(subj, optionalTeacher, refDateStr, refStart, filterType);
    });
  });

  body.querySelectorAll('[data-hub-day]').forEach((row) => {
    row.addEventListener('click', () => jumpToScheduleDay(Number(row.dataset.hubDay)));
  });
}

function openClassSheet(id) {
  const cls = state.todayClasses.find((c) => c.id === id);
  if (!cls) return;
  const isChecked = cls.status === 'checked';
  const ruleOn = isSubjectTypeAuto(cls.subject, cls.type);
  const tKey = getTypeKey(cls);
  const todayStr = getTodayDateStr();
  const nextMatch = findNextLessonForSubject(cls.subject, todayStr, cls.start, cls.type);

  const nextRowHtml = nextMatch
    ? `<div class="settings-row tap" id="sheetNextLessonRow">
        <div style="min-width:0;flex:1;">
          <div class="row-title">Следующая · ${escapeHtml(cls.type)}</div>
          <div class="row-sub tabular">${escapeHtml(nextMatch.day.weekday)}, ${escapeHtml(nextMatch.day.num)} ${escapeHtml(nextMatch.day.month)} · ${escapeHtml(nextMatch.lesson.start)}</div>
        </div>
        <span class="badge accent">Перейти →</span>
      </div>`
    : `<div class="settings-row">
        <div>
          <div class="row-title">Следующая · ${escapeHtml(cls.type)}</div>
          <div class="row-sub">Это последняя пара этого типа в семестре</div>
        </div>
      </div>`;

  openSheet(`
    <div class="sheet-title">${escapeHtml(cls.subject)}</div>
    <div class="class-meta-row" style="margin-bottom:14px;">
      <span class="type-pill type-${tKey}">${escapeHtml(formatLessonTypePillText(cls.type, cls.subject, cls.teacher))}</span>
      <span class="class-meta tabular">${escapeHtml(cls.start)}${cls.end ? '–' + escapeHtml(cls.end) : ''} · ${escapeHtml(cls.room)}</span>
    </div>

    <div class="settings-group">
      <div class="settings-row">
        <div>
          <div class="row-title">Преподаватель</div>
          <div class="row-sub">${escapeHtml(resolveFullTeacherName(cls.teacher))}</div>
        </div>
      </div>
      ${cls.waitingTeacher && !isChecked ? `
      <div class="settings-row">
        <div>
          <div class="row-title">Статус занятия</div>
          <div class="row-sub">Преподаватель ещё не начал пару в ЛК</div>
        </div>
        <span class="badge warn">Ожидание</span>
      </div>` : ''}
      ${nextRowHtml}
      <div class="settings-row">
        <div>
          <div class="row-title">Автоотметка · ${escapeHtml(cls.type)}</div>
          <div class="row-sub">${ruleOn ? 'Отмечаться на этом типе пар предмета' : 'Пропускать этот тип пар предмета'}</div>
        </div>
        <button class="switch" id="sheetClassAuto" role="switch" aria-checked="${ruleOn}"></button>
      </div>
    </div>

    <div style="display:flex;flex-direction:column;gap:8px;">
      ${isChecked
        ? `<button class="full-btn secondary" id="sheetDoneBtn">Отмечен${cls.checkedAt ? ' в ' + escapeHtml(cls.checkedAt) : ''}</button>`
        : (cls.isPast
            ? ''
            : ((cls.raspId && cls.weekId)
                ? `<button class="full-btn" id="sheetCheckBtn">Отметиться</button>`
                : `<button class="full-btn secondary" disabled>Пара не началась</button>`))
      }
      <button class="full-btn secondary" id="sheetOpenHubBtn">О предмете</button>
    </div>
  `);

  const nextRow = $('sheetNextLessonRow');
  if (nextRow && nextMatch) nextRow.addEventListener('click', () => jumpToScheduleDay(nextMatch.dayIdx));

  $('sheetOpenHubBtn').addEventListener('click', () => openSubjectHubSheet(cls.subject, cls.teacher, todayStr, cls.start, cls.type));

  $('sheetClassAuto').addEventListener('click', () => {
    setSubjectTypeRule(cls.subject, cls.type, !ruleOn);
    renderToday();
    renderSchedule();
    renderSettings();
    openClassSheet(id);
    showToast(`${cls.type} (${cls.subject}): ${!ruleOn ? 'авто вкл' : 'авто выкл'}`);
  });

  const checkBtn = $('sheetCheckBtn');
  if (checkBtn) {
    checkBtn.addEventListener('click', () => {
      closeSheet();
      performCheckIn(id);
    });
  }

  const doneBtn = $('sheetDoneBtn');
  if (doneBtn) doneBtn.addEventListener('click', closeSheet);
}
