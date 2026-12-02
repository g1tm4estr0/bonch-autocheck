'use strict';

/* Continuous multi-week Schedule tab, vertical day rail, calendar sheet, and schedule listeners */

/* ===== RENDER TAB 2: CONTINUOUS MULTI-WEEK SCHEDULE ===== */
function renderScheduleHeaderControls(flatDays) {
  const activeDay = flatDays[state.activeGlobalDayIdx] || flatDays[0];
  if (!activeDay) {
    $('weekLabel').textContent = '—';
    $('dayRail').innerHTML = '';
    const jumpBtn = $('jumpTodayBtn');
    if (jumpBtn) jumpBtn.style.display = 'none';
    return;
  }

  $('weekLabel').textContent = `${activeDay.week} нед.`;
  const targetTodayIdx = getTodayGlobalIdx();
  const jumpBtn = $('jumpTodayBtn');
  if (jumpBtn) {
    const targetDay = flatDays[targetTodayIdx];
    jumpBtn.textContent = targetDay && targetDay.isToday ? 'Сегодня' : 'След. нед.';
    jumpBtn.style.display = state.activeGlobalDayIdx === targetTodayIdx ? 'none' : 'inline-flex';
  }

  const weekDays = state.semesterWeeks[activeDay.week] || [];
  const weekStartGlobalIdx = flatDays.findIndex((d) => d.week === activeDay.week && d.dayInWeek === 0);

  const rail = $('dayRail');
  const activeInWeek = activeDay.dayInWeek;
  const buttonsHtml = weekDays.map((d, i) => {
    const gIdx = weekStartGlobalIdx + i;
    const isActive = gIdx === state.activeGlobalDayIdx;
    return `<button class="rail-day ${isActive ? 'active' : ''} ${d.isToday ? 'is-today' : ''}" data-rail-global="${gIdx}" aria-label="${DAY_SHORTS[i] || ''}, ${d.num}">${DAY_SHORTS[i] || ''}</button>`;
  }).join('');

  if (!rail.querySelector('.rail-pill') || rail.dataset.week !== String(activeDay.week)) {
    rail.dataset.week = String(activeDay.week);
    rail.innerHTML = `<div class="rail-pill" id="railPill"></div>${buttonsHtml}`;
    rail.querySelectorAll('[data-rail-global]').forEach((btn) => {
      btn.addEventListener('click', () => scrollToGlobalDay(Number(btn.dataset.railGlobal), true));
    });
  } else {
    rail.querySelectorAll('.rail-day').forEach((btn, i) => {
      btn.classList.toggle('active', i === activeInWeek);
    });
  }

  const pill = $('railPill');
  if (pill) {
    pill.classList.remove('tracking');
    pill.style.transform = `translate3d(0, ${activeInWeek * 38}px, 0)`;
  }
}

function renderSchedule() {
  const flatDays = getAllDaysFlat();
  const feed = $('dayFeed');

  state.scheduleFilter = 'Все';

  const schedBanner = $('scheduleSyncBanner');
  if (schedBanner) {
    if (state.scanningSemester) {
      schedBanner.innerHTML = `
        <div class="sync-banner" style="margin-bottom:6px;">
          <span class="spinner" style="flex-shrink:0;"></span>
          <span>${escapeHtml(state.scanStatus || 'Идёт загрузка расписания с сервера lk.sut.ru…')} В начале интерфейс может слегка подтормаживать.</span>
        </div>
      `;
    } else {
      schedBanner.innerHTML = '';
    }
  }

  if (!flatDays.length) {
    renderScheduleHeaderControls([]);
    feed.innerHTML = `
      <div class="day-slide full-width">
        <div class="empty-day anim-in">
          <div class="empty-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="4"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/></svg>
          </div>
          <strong>Расписание не загружено</strong>
          <span style="margin-bottom:10px;">${state.scanningSemester ? escapeHtml(state.scanStatus) : (HAS_BRIDGE ? 'Загрузите расписание семестра из ЛК СПбГУТ' : 'Подключите Android-приложение для загрузки расписания')}</span>
          ${HAS_BRIDGE ? '<button class="pill-btn primary" id="scanSemesterEmptyBtn">Загрузить семестр</button>' : ''}
        </div>
      </div>
    `;
    const btn = $('scanSemesterEmptyBtn');
    if (btn) {
      btn.addEventListener('click', () => {
        if (!requireBackendConnected()) return;
        window.AndroidBridge.scanSemesterNow('', '', '', '');
        showToast('Загрузка расписания семестра...');
      });
    }
    return;
  }

  state.activeGlobalDayIdx = Math.max(0, Math.min(state.activeGlobalDayIdx, flatDays.length - 1));
  renderScheduleHeaderControls(flatDays);

  feed.innerHTML = flatDays.map((day, idx) => {
    const filtered = state.scheduleFilter === 'Все'
      ? day.lessons
      : day.lessons.filter((l) => l.type === state.scheduleFilter);

    const nextDay = flatDays[idx + 1];
    const isWeekBoundary = nextDay && nextDay.week !== day.week;

    const dayDeadlines = getActiveDeadlinesForDate(day.dateStr);
    const attachedByLessonIdx = {};
    const standaloneDeadlines = [];
    dayDeadlines.forEach((dl) => {
      let matchedAny = false;
      filtered.forEach((l, lIdx) => {
        if (doesDeadlineMatchLesson(dl, l)) {
          if (!attachedByLessonIdx[lIdx]) attachedByLessonIdx[lIdx] = [];
          attachedByLessonIdx[lIdx].push(dl);
          matchedAny = true;
        }
      });
      if (!matchedAny) standaloneDeadlines.push(dl);
    });

    const renderedLessons = filtered.map((l, lIdx) => {
      const tKey = getTypeKey(l);
      const isCtrl = isControlLesson(l);
      const lessonPast = isLessonPast(day.dateStr, l.start, l.end);
      const lessonGrades = findDiaryGradesForLesson(day.dateStr, l.subject);
      const absMeta = findDiaryAbsenceForLesson(day.dateStr, l.subject);
      const ordBadge = getLessonOrderBadgeHtml(day.dateStr, l.start, l.subject, l.type);
      const attachedDls = attachedByLessonIdx[lIdx] || [];
      const hasMergedDl = attachedDls.length > 0;
      const mergedUrgent = hasMergedDl ? pickMostUrgentDeadlineInfo(attachedDls) : null;
      const mergedFlames = mergedUrgent ? renderFireplaceFlamesHtml(mergedUrgent.stage) : '';

      const gradeBadgeHtml = lessonGrades.length
        ? `<div style="display:inline-flex;gap:4px;">${lessonGrades.map((g) => `<span class="grade-pill ${getGradePillClass(g)}" style="min-width:24px;height:24px;font-size:12px;">${escapeHtml(g.value || g.display)}</span>`).join('')}</div>`
        : '';

      const absBadgeHtml = absMeta
        ? `<span class="badge ${absMeta.badgeClass}" title="${escapeHtml(absMeta.label)}">${escapeHtml(absMeta.code)}</span>`
        : '';

      const teacherHtml = l.teacher && l.teacher !== 'Преподаватель не указан'
        ? `<div class="mini-teacher">${escapeHtml(l.teacher)}</div>`
        : '';

      const waitBadgeHtml = (!l.checked && l.waitingTeacher)
        ? '<span class="badge warn" title="Преподаватель ещё не начал пару">Не начата</span>'
        : '';
      const rightBadges = (gradeBadgeHtml || absBadgeHtml || waitBadgeHtml || l.checked)
        ? `<div class="mini-right">${absBadgeHtml}${waitBadgeHtml}${gradeBadgeHtml}${l.checked ? '<span class="badge accent">✓</span>' : ''}</div>`
        : '';

      const mergedDlStripHtml = hasMergedDl
        ? `<div class="sched-dl-merged-list">${attachedDls.map((dl) => {
            const info = getDeadlineStageInfo(dl.dueDate);
            const tasks = Array.isArray(dl.tasks) ? dl.tasks : [];
            const doneCnt = tasks.filter((t) => t.done).length;
            return `
              <div class="sched-dl-strip tap" data-open-sched-dl="${escapeHtml(dl.id)}">
                <div class="sched-dl-strip-main">
                  <span class="sched-dl-strip-title">${escapeHtml(dl.title)}</span>
                  ${tasks.length ? `<span class="badge tabular" style="font-size:10.5px;padding:2px 7px;">✓ ${doneCnt}/${tasks.length}</span>` : ''}
                </div>
                ${info.daysLeft === 0 ? '' : `<span class="badge ${info.badgeCls} tabular" style="font-size:10.5px;padding:2px 8px;">${escapeHtml(info.label)}</span>`}
              </div>
            `;
          }).join('')}</div>`
        : '';

      const mergedCls = hasMergedDl ? `dl-lesson-merged dl-stage-${mergedUrgent.stage}` : '';
      const ctrlCls = isCtrl ? `is-control control-${tKey}` : '';
      return `
        <div class="mini-lesson tap ${lessonPast && !hasMergedDl ? 'is-past' : ''} ${mergedCls} ${ctrlCls}" data-sched-lesson="${encodeURIComponent(JSON.stringify(l))}">
          ${mergedFlames}
          <div class="mini-lesson-row">
            <div class="mini-time tabular">
              <strong>${escapeHtml(l.start)}</strong>
              <span>${escapeHtml(l.end)}</span>
            </div>
            <div class="mini-divider bar-${tKey}"></div>
            <div class="mini-info">
              <div class="title-with-ord">
                <div class="mini-title">${escapeHtml(l.subject)}</div>
                ${ordBadge ? `<span class="ord-chip">${ordBadge}</span>` : ''}
              </div>
              <div class="mini-sub-row">
                <span class="type-pill type-${tKey}">${escapeHtml(formatLessonTypePillText(l.type, l.subject, l.teacher))}</span>
                <span class="mini-sub">${escapeHtml(l.room)}</span>
              </div>
              ${teacherHtml}
            </div>
            ${rightBadges}
          </div>
          ${mergedDlStripHtml}
        </div>
      `;
    }).join('');

    const standaloneDlHtml = standaloneDeadlines.map((dl) => {
      const info = getDeadlineStageInfo(dl.dueDate);
      const tasks = Array.isArray(dl.tasks) ? dl.tasks : [];
      const doneCnt = tasks.filter((t) => t.done).length;
      const flames = renderFireplaceFlamesHtml(info.stage);
      return `
        <article class="dl-card tap dl-stage-${info.stage} sched-dl-card" data-open-sched-dl="${escapeHtml(dl.id)}">
          ${flames}
          <div class="dl-card-inner">
            <div class="dl-top">
              <div class="dl-title">${escapeHtml(dl.title)}</div>
              ${info.daysLeft === 0 ? '' : `<span class="badge ${info.badgeCls} tabular">${escapeHtml(info.label)}</span>`}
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
    }).join('');

    const lessonsHtml = (filtered.length || standaloneDeadlines.length)
      ? renderedLessons + standaloneDlHtml
      : `<div class="empty-day">
          <strong>Свободный день</strong>
          <span>${state.scheduleFilter === 'Все' ? 'Пар нет — листай вниз дальше' : `Нет занятий типа «${escapeHtml(state.scheduleFilter)}»`}</span>
        </div>`;

    let hintHtml = '';
    if (nextDay) {
      const label = isWeekBoundary
        ? `Неделя ${nextDay.week} · ${nextDay.weekday}, ${nextDay.num}`
        : `${nextDay.weekday}, ${nextDay.num} · ${pluralPairs(nextDay.lessons.length)}`;
      hintHtml = `
        <div class="next-day-hint">
          <button class="next-day-pill ${isWeekBoundary ? 'week-jump' : ''}" data-snap-to="${idx + 1}">
            ${escapeHtml(label)}
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
          </button>
        </div>`;
    } else {
      hintHtml = `
        <div class="next-day-hint">
          <button class="next-day-pill" data-snap-to="0">
            К началу семестра
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>
          </button>
        </div>`;
    }

    const dayNotes = state.notesEnabled ? getNotesForDate(day.dateStr) : [];
    const dayNotesTitle = `${day.weekday}, ${day.num} ${day.month}`;
    const notesBlockHtml = state.notesEnabled
      ? renderDayNotesBoxHtml(day.dateStr, dayNotes, {
          heading: `Заметки (${dayNotes.length})`,
          actionLabel: '+',
          titleLabel: dayNotesTitle
        })
      : '';

    return `
      <article class="day-slide" data-global-idx="${idx}">
        <div class="day-hero">
          <div class="day-num-row">
            <span class="day-big-num tabular">${escapeHtml(day.num)}</span>
            <div class="day-name-col">
              <span class="day-weekday">${escapeHtml(day.weekday)}</span>
              <span class="day-month">${escapeHtml(day.month)} · ${day.week} нед.</span>
            </div>
          </div>
          <div class="day-hero-right">
            ${state.notesEnabled ? `<button class="note-add-btn ${dayNotes.length ? 'has-notes' : ''}" data-open-notes="${escapeHtml(day.dateStr)}" data-notes-title="${escapeHtml(dayNotesTitle)}" aria-label="Заметки к дню" title="Заметки к дню">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
            </button>` : ''}
            ${day.isToday ? '<span class="badge accent"><span class="badge-dot"></span>Сегодня</span>' : `<span class="badge tabular">${pluralPairs(filtered.length)}</span>`}
          </div>
        </div>
        ${notesBlockHtml}
        <div class="day-cards">${lessonsHtml}</div>
        ${hintHtml}
      </article>
    `;
  }).join('');

  feed.querySelectorAll('[data-snap-to]').forEach((btn) => {
    btn.addEventListener('click', () => scrollToGlobalDay(Number(btn.dataset.snapTo), true));
  });

  feed.querySelectorAll('[data-sched-lesson]').forEach((el) => {
    el.addEventListener('click', () => {
      const l = safeParse(decodeURIComponent(el.dataset.schedLesson), null);
      const slide = el.closest('[data-global-idx]');
      const gIdx = slide ? Number(slide.dataset.globalIdx) : state.activeGlobalDayIdx;
      const dayObj = flatDays[gIdx];
      if (l) openScheduleLessonSheet(l.subject, l.type, `${l.start}–${l.end}`, l.room, l.teacher, dayObj ? dayObj.dateStr : '', l.start);
    });
  });

  feed.querySelectorAll('[data-toggle-notes-expand]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const ds = btn.dataset.toggleNotesExpand;
      expandedNoteDates[ds] = !expandedNoteDates[ds];
      renderSchedule();
    });
  });

  feed.querySelectorAll('[data-open-notes-modal]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openDayNotesSheet(btn.dataset.openNotesModal, btn.dataset.notesTitle);
    });
  });

  feed.querySelectorAll('[data-open-sched-dl]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      openDeadlineDetailSheet(el.dataset.openSchedDl);
    });
  });

  feed.querySelectorAll('[data-open-notes]').forEach((el) => {
    el.addEventListener('click', () => {
      openDayNotesSheet(el.dataset.openNotes, el.dataset.notesTitle);
    });
  });

  requestAnimationFrame(() => {
    scrollToGlobalDay(state.activeGlobalDayIdx, false);
    if (state.activeTab === 'schedule') DeadlineFireEngine.syncCanvases();
  });
}

function openScheduleLessonSheet(subject, type, time, room, teacher, dateStr, startTime) {
  const ruleOn = isSubjectTypeAuto(subject, type);
  const tKey = getTypeKey(type);
  const nextMatch = findNextLessonForSubject(subject, dateStr || '', startTime || '', type);

  const nextRowHtml = nextMatch
    ? `<div class="settings-row tap" id="schedNextLessonRow">
        <div style="min-width:0;flex:1;">
          <div class="row-title">Следующая · ${escapeHtml(type)}</div>
          <div class="row-sub tabular">${escapeHtml(nextMatch.day.weekday)}, ${escapeHtml(nextMatch.day.num)} ${escapeHtml(nextMatch.day.month)} · ${escapeHtml(nextMatch.lesson.start)}</div>
        </div>
        <span class="badge accent">Перейти →</span>
      </div>`
    : `<div class="settings-row">
        <div>
          <div class="row-title">Следующая · ${escapeHtml(type)}</div>
          <div class="row-sub">Это последняя пара этого типа в семестре</div>
        </div>
      </div>`;

  openSheet(`
    <div class="sheet-title">${escapeHtml(subject)}</div>
    <div class="class-meta-row" style="margin-bottom:14px;">
      <span class="type-pill type-${tKey}">${escapeHtml(formatLessonTypePillText(type, subject, teacher))}</span>
      <span class="class-meta tabular">${escapeHtml(time)} · ${escapeHtml(room)}</span>
    </div>
    <div class="settings-group">
      <div class="settings-row">
        <div>
          <div class="row-title">Преподаватель</div>
          <div class="row-sub">${escapeHtml(resolveFullTeacherName(teacher))}</div>
        </div>
      </div>
      ${nextRowHtml}
      <div class="settings-row">
        <div>
          <div class="row-title">Автоотметка · ${escapeHtml(type)}</div>
          <div class="row-sub">${ruleOn ? 'Включена для этого предмета' : 'Выключена для этого предмета'}</div>
        </div>
        <button class="switch" id="sheetSubjectTypeToggle" role="switch" aria-checked="${ruleOn}"></button>
      </div>
    </div>
    <div style="display:flex;flex-direction:column;gap:8px;">
      <button class="full-btn accent" id="sheetOpenSubjectHub">О предмете</button>
      <button class="full-btn secondary" id="sheetOpenAllRules">Правила</button>
    </div>
  `);

  const nextRow = $('schedNextLessonRow');
  if (nextRow && nextMatch) nextRow.addEventListener('click', () => jumpToScheduleDay(nextMatch.dayIdx));

  $('sheetOpenSubjectHub').addEventListener('click', () => openSubjectHubSheet(subject, teacher, dateStr, startTime, type));

  $('sheetSubjectTypeToggle').addEventListener('click', () => {
    setSubjectTypeRule(subject, type, !ruleOn);
    renderSchedule();
    renderToday();
    renderSettings();
    openScheduleLessonSheet(subject, type, time, room, teacher, dateStr, startTime);
    showToast(`${type} (${subject}): ${!ruleOn ? 'вкл' : 'выкл'}`);
  });

  $('sheetOpenAllRules').addEventListener('click', openSubjectRulesSheet);
}

let programmaticTargetIdx = -1;
let isFeedTouching = false;
let feedRafId = 0;
let feedTrackEndTimer = null;

function snapRailPillToCurrent() {
  const flatDays = getAllDaysFlat();
  const cur = flatDays[state.activeGlobalDayIdx];
  const pEl = $('railPill');
  if (cur && pEl) {
    pEl.classList.remove('tracking');
    pEl.style.transform = `translate3d(0, ${cur.dayInWeek * 38}px, 0)`;
  }
}

function scrollToGlobalDay(idx, smooth) {
  const feed = $('dayFeed');
  const flatDays = getAllDaysFlat();
  if (!flatDays.length) return;
  const clamped = Math.max(0, Math.min(idx, flatDays.length - 1));
  state.activeGlobalDayIdx = clamped;
  programmaticTargetIdx = clamped;
  programmaticScrollUntil = smooth ? (Date.now() + 900) : (Date.now() + 140);
  clearTimeout(feedTrackEndTimer);
  const h = feed.clientHeight || 500;
  feed.scrollTo({ top: clamped * h, behavior: smooth ? 'smooth' : 'auto' });
  renderScheduleHeaderControls(flatDays);
}

$('dayFeed').addEventListener('touchstart', () => {
  isFeedTouching = true;
  programmaticTargetIdx = -1;
  programmaticScrollUntil = 0;
  clearTimeout(feedTrackEndTimer);
}, { passive: true });

function onFeedTouchEnd() {
  isFeedTouching = false;
  clearTimeout(feedTrackEndTimer);
  feedTrackEndTimer = setTimeout(() => {
    if (!isFeedTouching && programmaticTargetIdx < 0) {
      snapRailPillToCurrent();
    }
  }, 160);
}
$('dayFeed').addEventListener('touchend', onFeedTouchEnd, { passive: true });
$('dayFeed').addEventListener('touchcancel', onFeedTouchEnd, { passive: true });

$('dayFeed').addEventListener('scroll', () => {
  const feed = $('dayFeed');
  const h = feed.clientHeight || 1;
  if (programmaticTargetIdx >= 0) {
    const dist = Math.abs(feed.scrollTop - programmaticTargetIdx * h);
    if (dist < 2 || Date.now() > programmaticScrollUntil) {
      programmaticTargetIdx = -1;
      programmaticScrollUntil = 0;
      snapRailPillToCurrent();
    }
    return;
  }
  if (feedRafId) return;
  feedRafId = requestAnimationFrame(() => {
    feedRafId = 0;
    if (programmaticTargetIdx >= 0) return;
    const flatDays = getAllDaysFlat();
    if (!flatDays.length) return;
    const fh = feed.clientHeight || 1;
    const exactIdx = feed.scrollTop / fh;
    const idx = Math.max(0, Math.min(Math.round(exactIdx), flatDays.length - 1));
    if (idx !== state.activeGlobalDayIdx) {
      state.activeGlobalDayIdx = idx;
      renderScheduleHeaderControls(flatDays);
    }
    const activeDay = flatDays[state.activeGlobalDayIdx];
    const pill = $('railPill');
    if (activeDay && pill) {
      const weekStartIdx = flatDays.findIndex((d) => d.week === activeDay.week && d.dayInWeek === 0);
      const weekDaysCount = (state.semesterWeeks[activeDay.week] || []).length;
      const relPos = Math.max(0, Math.min(exactIdx - weekStartIdx, Math.max(0, weekDaysCount - 1)));
      pill.classList.add('tracking');
      pill.style.transform = `translate3d(0, ${relPos * 38}px, 0)`;
      if (!isFeedTouching) {
        clearTimeout(feedTrackEndTimer);
        feedTrackEndTimer = setTimeout(() => {
          if (!isFeedTouching && programmaticTargetIdx < 0) {
            snapRailPillToCurrent();
          }
        }, 140);
      }
    }
  });
}, { passive: true });

function findDiaryAbsenceForLesson(dateStr, subject) {
  if (!dateStr || !subject || !Array.isArray(state.diary) || !state.diary.length) return null;
  const parts = String(dateStr).split('.');
  if (parts.length < 3) return null;
  const shortDate = `${parts[0]}.${parts[1]}`;
  const isoDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
  const subjNorm = String(subject).trim().toLowerCase();

  const matchedDiary = state.diary.find((d) => {
    const dn = String(d.subject || '').trim().toLowerCase();
    if (!dn) return false;
    return dn === subjNorm || dn.includes(subjNorm) || subjNorm.includes(dn);
  });
  if (!matchedDiary || !Array.isArray(matchedDiary.sessions)) return null;

  const sess = matchedDiary.sessions.find((s) =>
    (s.dateIso && s.dateIso === isoDate) || (s.date && s.date === shortDate)
  );
  if (!sess || !sess.status || sess.status === 'present') return null;
  return getAbsenceMeta(sess.status, sess.value);
}

function findDiaryGradesForLesson(dateStr, subject) {
  if (!dateStr || !subject || !Array.isArray(state.diary) || !state.diary.length) return [];
  const parts = String(dateStr).split('.');
  if (parts.length < 3) return [];
  const shortDate = `${parts[0]}.${parts[1]}`;
  const isoDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
  const subjNorm = String(subject).trim().toLowerCase();

  const matchedDiary = state.diary.find((d) => {
    const dn = String(d.subject || '').trim().toLowerCase();
    if (!dn) return false;
    return dn === subjNorm || dn.includes(subjNorm) || subjNorm.includes(dn);
  });
  if (!matchedDiary) return [];

  return getSubjectGradeEntries(matchedDiary).filter((e) =>
    (e.dateIso && e.dateIso === isoDate) || (e.date && e.date === shortDate)
  );
}

function openScheduleCalendarSheet() {
  const flatDays = getAllDaysFlat();
  if (!flatDays.length) {
    showToast('Расписание ещё не загружено');
    return;
  }
  const activeDay = flatDays[state.activeGlobalDayIdx] || flatDays[0];
  const todayIdx = getTodayGlobalIdx();
  const todayTarget = flatDays[todayIdx];
  const hasExactToday = !!(todayTarget && todayTarget.isToday);
  const todayDateStr = getTodayDateStr();

  const dayByDateStr = {};
  let minDate = null;
  let maxDate = null;
  flatDays.forEach((d, gIdx) => {
    dayByDateStr[d.dateStr] = { day: d, gIdx };
    const dt = parseDateStrToMidnight(d.dateStr);
    if (dt) {
      if (!minDate || dt < minDate) minDate = dt;
      if (!maxDate || dt > maxDate) maxDate = dt;
    }
  });

  const monthsHtml = [];
  if (minDate && maxDate) {
    let curY = minDate.getFullYear();
    let curM = minDate.getMonth();
    const endY = maxDate.getFullYear();
    const endM = maxDate.getMonth();

    while (curY < endY || (curY === endY && curM <= endM)) {
      const firstOfMonth = new Date(curY, curM, 1);
      const daysInMonth = new Date(curY, curM + 1, 0).getDate();
      const leadEmpty = (firstOfMonth.getDay() + 6) % 7; // 0 = Пн .. 6 = Вс
      const totalSlots = Math.ceil((leadEmpty + daysInMonth) / 7) * 7;

      const weekRows = [];
      for (let rowStart = 0; rowStart < totalSlots; rowStart += 7) {
        const cells = [];
        let rowWeekNum = 0;
        let isCurWeekRow = false;

        for (let col = 0; col < 7; col++) {
          const dayNum = rowStart + col - leadEmpty + 1;
          if (dayNum < 1 || dayNum > daysInMonth) {
            cells.push('<div class="cal-cell is-empty"></div>');
            continue;
          }

          const dStr = `${String(dayNum).padStart(2, '0')}.${String(curM + 1).padStart(2, '0')}.${curY}`;
          if (col === 6) {
            const isSunToday = dStr === todayDateStr;
            const sunHasDl = getActiveDeadlinesForDate(dStr).length > 0;
            if (sunHasDl) {
              cells.push(`
                <button class="cal-cell tabular is-sunday ${isSunToday ? 'is-sunday-today' : ''} has-dl-only" data-cal-dl-date="${escapeHtml(dStr)}" aria-label="Воскресенье, ${dayNum} ${escapeHtml(MONTHS_GEN[curM] || '')} · дедлайн">
                  <span>${dayNum}</span>
                  <span class="cal-dots"><span class="cal-dot dot-deadline"></span></span>
                </button>
              `);
            } else {
              cells.push(`
                <div class="cal-cell tabular is-sunday ${isSunToday ? 'is-sunday-today' : ''}" aria-hidden="true">
                  <span>${dayNum}</span>
                  <span class="cal-dots"></span>
                </div>
              `);
            }
            continue;
          }

          const entry = dayByDateStr[dStr];
          if (!entry) {
            const outHasDl = getActiveDeadlinesForDate(dStr).length > 0;
            if (outHasDl) {
              cells.push(`
                <button class="cal-cell tabular is-outside has-dl-only" data-cal-dl-date="${escapeHtml(dStr)}" aria-label="${dayNum} ${escapeHtml(MONTHS_GEN[curM] || '')} · дедлайн">
                  <span>${dayNum}</span>
                  <span class="cal-dots"><span class="cal-dot dot-deadline"></span></span>
                </button>
              `);
            } else {
              cells.push(`
                <div class="cal-cell tabular is-outside" aria-hidden="true">
                  <span>${dayNum}</span>
                  <span class="cal-dots"></span>
                </div>
              `);
            }
            continue;
          }

          const d = entry.day;
          const gIdx = entry.gIdx;
          if (!rowWeekNum && d.week) rowWeekNum = d.week;
          if (activeDay && d.week === activeDay.week) isCurWeekRow = true;

          const isAct = gIdx === state.activeGlobalDayIdx;
          const isPast = !d.isToday && isDatePast(d.dateStr);
          const dayLessons = d.lessons || [];
          const lessonTypesList = dayLessons.map((l) => getTypeKey(l)).slice(0, 5);
          const dayControls = dayLessons
            .filter((l) => isControlLesson(l))
            .sort((a, b) => getLessonTypeOrder(b) - getLessonTypeOrder(a));
          const topControlKey = dayControls.length ? getTypeKey(dayControls[0]) : '';
          const hasNotes = state.notesEnabled && getNotesForDate(d.dateStr).length > 0;
          const hasDeadlines = getActiveDeadlinesForDate(d.dateStr).length > 0;
          const dots = lessonTypesList
            .map((t) => `<span class="cal-dot dot-${t}"></span>`)
            .join('')
            + (hasNotes ? '<span class="cal-dot dot-note"></span>' : '')
            + (hasDeadlines ? '<span class="cal-dot dot-deadline"></span>' : '');

          const ctrlCellCls = topControlKey ? `has-control cal-control-${topControlKey}` : '';
          cells.push(`
            <button class="cal-cell tabular ${isAct ? 'is-active' : ''} ${d.isToday ? 'is-today' : ''} ${isPast ? 'is-past' : ''} ${ctrlCellCls}" data-cal-idx="${gIdx}" aria-label="${escapeHtml(d.weekday)}, ${dayNum} ${escapeHtml(MONTHS_GEN[curM] || '')}${topControlKey ? ' · ' + escapeHtml(dayControls[0].type) : ''}">
              <span>${dayNum}</span>
              <span class="cal-dots">${dots}</span>
            </button>
          `);
        }

        weekRows.push(`
          <div class="cal-week-row ${isCurWeekRow ? 'is-current-week' : ''}">
            <span class="cal-week-tag tabular">${rowWeekNum ? rowWeekNum + 'н' : ''}</span>
            ${cells.join('')}
          </div>
        `);
      }

      monthsHtml.push(`
        <div class="cal-month-block">
          <div class="cal-month-head">
            <span>${escapeHtml(MONTHS_NOM[curM] || '')} ${curY}</span>
          </div>
          <div class="cal-month-rows">${weekRows.join('')}</div>
        </div>
      `);

      curM += 1;
      if (curM > 11) {
        curM = 0;
        curY += 1;
      }
    }
  }

  const calUpcomingControls = getUpcomingControlEvents();
  const calSessionStripHtml = calUpcomingControls.length
    ? `<div class="cal-session-strip" style="flex-shrink:0;">
        ${calUpcomingControls.map((ev) => `
          <button type="button" class="cal-session-chip tap cal-control-${ev.typeKey}" data-cal-idx="${ev.dayIdx}">
            <span class="color-dot dot-${ev.typeKey}"></span>
            <span class="tabular"><strong>${escapeHtml(ev.day.num)} ${escapeHtml(ev.day.month.slice(0, 3))}</strong> · ${escapeHtml(ev.lesson.type)} · ${escapeHtml(ev.lesson.subject)}</span>
          </button>
        `).join('')}
      </div>`
    : '';

  openSheet(`
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;flex-shrink:0;">
      <div class="sheet-title" style="margin-bottom:0;">Календарь</div>
      <span class="badge accent tabular">${activeDay ? activeDay.week + ' нед. · ' + escapeHtml(activeDay.month) : ''}</span>
    </div>
    ${calSessionStripHtml}
    <div class="cal-header-row" style="flex-shrink:0;">
      <span>Нед</span><span>Пн</span><span>Вт</span><span>Ср</span><span>Чт</span><span>Пт</span><span>Сб</span><span style="opacity:0.5;">Вс</span>
    </div>
    <div class="cal-weeks" id="calWeeksScroll">${monthsHtml.join('')}</div>
  `, { tall: true });

  const calBox = $('calWeeksScroll');
  const activeRow = calBox ? calBox.querySelector('.is-current-week') : null;
  if (calBox && activeRow) {
    calBox.scrollTop = Math.max(0, activeRow.offsetTop - calBox.clientHeight / 2 + activeRow.clientHeight / 2);
  }

  $('sheetContent').querySelectorAll('[data-cal-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = Number(btn.dataset.calIdx);
      closeSheet();
      scrollToGlobalDay(target, true);
    });
  });

  $('sheetContent').querySelectorAll('[data-cal-dl-date]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openDateDeadlinesSheet(btn.dataset.calDlDate);
    });
  });
}

$('scheduleCalendarBtn').addEventListener('click', openScheduleCalendarSheet);

function jumpWeekKeepingWeekday(deltaWeek) {
  const flatDays = getAllDaysFlat();
  if (!flatDays.length) return;
  const cur = flatDays[state.activeGlobalDayIdx] || flatDays[0];
  const targetWeek = cur.week + deltaWeek;
  let targetIdx = flatDays.findIndex((d) => d.week === targetWeek && d.dayInWeek === cur.dayInWeek);
  if (targetIdx < 0) {
    // Если в целевой неделе меньше дней, берём ближайший доступный день той же недели
    for (let i = flatDays.length - 1; i >= 0; i--) {
      if (flatDays[i].week === targetWeek) { targetIdx = i; break; }
    }
  }
  if (targetIdx >= 0) scrollToGlobalDay(targetIdx, true);
  else showToast(deltaWeek < 0 ? 'Начало доступного расписания' : 'Конец доступного расписания');
}

$('prevWeekBtn').addEventListener('click', () => jumpWeekKeepingWeekday(-1));
$('nextWeekBtn').addEventListener('click', () => jumpWeekKeepingWeekday(1));

$('jumpTodayBtn').addEventListener('click', () => {
  scrollToGlobalDay(getTodayGlobalIdx(), true);
  showToast('Переход к сегодняшнему дню');
});

function openScheduleFilterSheet() {
  const opts = [
    { label: 'Все', desc: 'Показывать все занятия', dot: '' },
    { label: 'Лекция', desc: 'Только лекции', dot: 'dot-lecture' },
    { label: 'Практика', desc: 'Только практические занятия', dot: 'dot-practice' },
    { label: 'Лаба', desc: 'Только лабораторные работы', dot: 'dot-lab' }
  ];
  const rows = opts.map((o) => `
    <div class="settings-row tap" data-pick-filter="${o.label}">
      <div style="display:flex;align-items:center;gap:10px;">
        ${o.dot ? `<span class="color-dot ${o.dot}" style="width:9px;height:9px;"></span>` : '<span class="color-dot" style="width:9px;height:9px;background:var(--text-muted);"></span>'}
        <div>
          <div class="row-title">${o.label}</div>
          <div class="row-sub">${o.desc}</div>
        </div>
      </div>
      ${state.scheduleFilter === o.label ? '<span class="badge accent">Выбрано</span>' : ''}
    </div>
  `).join('');

  openSheet(`
    <div class="sheet-title">Фильтр расписания</div>
    <div class="sheet-sub">Выберите тип занятий для отображения</div>
    <div class="settings-group">${rows}</div>
    ${HAS_BRIDGE ? '<button class="full-btn secondary" id="rescanSemSheetBtn">Обновить расписание семестра</button>' : ''}
  `);

  $('sheetContent').querySelectorAll('[data-pick-filter]').forEach((row) => {
    row.addEventListener('click', () => {
      state.scheduleFilter = row.dataset.pickFilter;
      saveState();
      renderSchedule();
      closeSheet();
      showToast(state.scheduleFilter === 'Все' ? 'Показаны все пары' : `Фильтр: ${state.scheduleFilter}`);
    });
  });

  const rescanBtn = $('rescanSemSheetBtn');
  if (rescanBtn) {
    rescanBtn.addEventListener('click', () => {
      closeSheet();
      if (!requireBackendConnected()) return;
      window.AndroidBridge.scanSemesterNow('', '', '', '');
      showToast('Загрузка расписания семестра...');
    });
  }
}

// Filter button removed from Schedule per user request
// Schedule auto-updates in background
