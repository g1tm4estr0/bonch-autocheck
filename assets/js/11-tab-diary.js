'use strict';

/* Diary tab renderer, attendance/grades calculations, and subject detail sheets */

/* ===== RENDER TAB 4: DIARY ===== */
function getEffectiveSubjectAttendance(d) {
  const sessions = Array.isArray(d.sessions) ? d.sessions : [];
  const countExcused = !!state.countExcusedAsAttended;
  if (sessions.length) {
    let presentCount = 0;
    let sickCount = 0;
    let excusedCount = 0;
    let absentCount = 0;
    const missedSessions = [];

    sessions.forEach((s) => {
      const st = s.status || 'present';
      if (st === 'sick') {
        sickCount += 1;
        missedSessions.push(s);
      } else if (st === 'excused') {
        excusedCount += 1;
        missedSessions.push(s);
      } else if (st === 'absent') {
        absentCount += 1;
        missedSessions.push(s);
      } else {
        presentCount += 1;
      }
    });

    const total = sessions.length;
    const attended = presentCount + (countExcused ? (sickCount + excusedCount) : 0);
    const pct = total ? Math.round((attended / total) * 100) : 0;
    return { attended, total, presentCount, sickCount, excusedCount, absentCount, pct, missedSessions, sessions };
  }

  const total = d.total || 0;
  const baseAtt = d.attended || 0;
  const exc = d.excusedCount || 0;
  const attended = Math.min(total, baseAtt + (countExcused ? exc : 0));
  const pct = total ? Math.round((attended / total) * 100) : 0;
  return {
    attended,
    total,
    presentCount: baseAtt,
    sickCount: 0,
    excusedCount: exc,
    absentCount: Math.max(0, total - baseAtt - exc),
    pct,
    missedSessions: [],
    sessions: []
  };
}

function getAbsenceMeta(status, rawVal) {
  if (status === 'sick') {
    return { code: rawVal || 'Б', label: 'Болезнь', badgeClass: 'warn' };
  }
  if (status === 'excused') {
    return { code: rawVal || 'У', label: 'Уважительная', badgeClass: 'accent' };
  }
  return { code: rawVal || 'Н', label: 'Пропуск', badgeClass: 'danger' };
}

function getSubjectGradeEntries(d) {
  if (Array.isArray(d.gradeEntries)) {
    return d.gradeEntries.filter((e) => !e.kind || e.kind === 'lesson');
  }
  return (Array.isArray(d.grades) ? d.grades : [])
    .filter((g) => !String(g).toLowerCase().includes('атт') && !String(g).toLowerCase().includes('зач'))
    .map((g) => ({
      value: String(g),
      display: String(g),
      date: '',
      dateIso: '',
      dow: '',
      dowFull: '',
      kind: 'lesson',
      label: 'Занятие'
    }));
}

function getSubjectControls(d) {
  const list = Array.isArray(d.controls) ? d.controls.slice() : [];
  if (d.credit && !['Контроль', ''].includes(d.credit)) {
    const hasFinal = list.some((c) => c.type === d.credit);
    if (!hasFinal) {
      list.push({
        type: d.credit,
        label: d.credit,
        value: '',
        passed: '',
        date: '',
        dow: '',
        dowFull: ''
      });
    }
  }
  return list;
}

function formatControlChipHtml(c) {
  const val = String(c.value || '').trim();
  if (!val) return '';
  const isAtt = c.type === 'Аттестация';
  const isPass = c.passed === 'true' || c.passed === true;
  const isFail = c.passed === 'false' || c.passed === false;

  if (isAtt) {
    const mark = isPass ? '✓' : (isFail ? '✕' : val);
    const cls = isPass ? 'ok' : (isFail ? 'fail' : 'accent');
    return `<span class="ctrl-pill ${cls}">${escapeHtml(c.label || 'Аттестация')} ${escapeHtml(mark)}</span>`;
  }
  if (c.type === 'Зачёт') {
    const mark = isPass ? '✓' : (isFail ? '✕' : val);
    const cls = isPass ? 'ok' : (isFail ? 'fail' : 'accent');
    return `<span class="ctrl-pill ${cls}">Зачёт ${escapeHtml(mark)}</span>`;
  }
  const cls = isFail ? 'fail' : (val === '5' ? 'accent' : 'ok');
  return `<span class="ctrl-pill ${cls}">${escapeHtml(c.label || c.type)}: ${escapeHtml(val)}</span>`;
}

function getGradePillClass(entry) {
  const val = String(entry.value || entry.display || '');
  if (val === '2' || val === 'Незачёт') return 'fail';
  if (val === '5' || val === 'Зачёт') return 'top';
  return '';
}

function findLessonTypesForDiarySession(dateIso, shortDate, subject) {
  const subjNorm = String(subject || '').trim().toLowerCase();
  if (!subjNorm) return [];

  let targetDateStr = '';
  if (dateIso && /^\d{4}-\d{2}-\d{2}/.test(dateIso)) {
    const p = dateIso.slice(0, 10).split('-');
    targetDateStr = `${p[2]}.${p[1]}.${p[0]}`;
  }

  const flatDays = getAllDaysFlat();
  const types = [];
  flatDays.forEach((day) => {
    const matchDate = (targetDateStr && day.dateStr === targetDateStr)
      || (!targetDateStr && shortDate && day.dateStr && day.dateStr.startsWith(shortDate + '.'));
    if (!matchDate) return;

    (day.lessons || []).forEach((l) => {
      const ln = String(l.subject || '').trim().toLowerCase();
      if (!ln) return;
      if (ln === subjNorm || ln.includes(subjNorm) || subjNorm.includes(ln)) {
        if (l.type && !types.includes(l.type)) {
          types.push(l.type);
        }
      }
    });
  });
  return types;
}
function openDiaryAttendanceSheet(d) {
  const stats = getEffectiveSubjectAttendance(d);
  const countExcused = !!state.countExcusedAsAttended;
  const missed = stats.missedSessions.slice().reverse();

  let bodyHtml = '';
  if (!stats.sessions.length && (stats.total - stats.presentCount) > 0) {
    bodyHtml = `<div class="empty-day" style="padding:18px 8px;">
      <strong>Нужно обновить дневник</strong>
      <span>Нажмите кнопку обновления на вкладке «Дневник», чтобы подгрузить точные даты и типы пропусков.</span>
    </div>`;
  } else if (!missed.length) {
    bodyHtml = `<div class="empty-day" style="padding:20px 8px;">
      <strong>Пропусков нет</strong>
      <span>По этому предмету посещены все прошедшие занятия.</span>
    </div>`;
  } else {
    bodyHtml = `<div class="diary-detail-list">${missed.map((s) => {
      const meta = getAbsenceMeta(s.status, s.value);
      const isCounted = countExcused && (s.status === 'sick' || s.status === 'excused');
      const dowText = s.dowFull || s.dow || '';
      const dateLabel = dowText ? `${s.date} · ${dowText}` : (s.date || 'Дата не указана');
      const lessonTypes = findLessonTypesForDiarySession(s.dateIso, s.date, d.subject);
      const typesHtml = lessonTypes.length
        ? `<div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:5px;">${lessonTypes.map((t) => `<span class="type-pill type-${getTypeKey(t)}">${escapeHtml(t)}</span>`).join('')}</div>`
        : '';
      return `
        <div class="diary-detail-row">
          <div style="min-width:0;">
            <div class="row-title tabular">${escapeHtml(dateLabel)}</div>
            <div class="row-sub">${escapeHtml(meta.label)}${isCounted ? ' · засчитано как посещение' : ''}</div>
            ${typesHtml}
          </div>
          <span class="badge ${isCounted ? 'success' : meta.badgeClass}">${escapeHtml(meta.code)}</span>
        </div>
      `;
    }).join('')}</div>`;
  }

  openSheet(`
    <div class="sheet-title">${escapeHtml(d.subject)}</div>
    <div class="sheet-sub tabular">Посещаемость: ${stats.pct}% (${stats.attended} из ${stats.total} пар)</div>
    <div class="diary-kpi-chips">
      <span class="badge success tabular">Был: ${stats.presentCount}</span>
      <span class="badge danger tabular">Н: ${stats.absentCount}</span>
      <span class="badge warn tabular">Б: ${stats.sickCount}</span>
      <span class="badge accent tabular">У: ${stats.excusedCount}</span>
    </div>
    ${bodyHtml}
    <div style="display:flex;gap:8px;">
      <button class="full-btn secondary" id="closeDiaryAttBtn" style="flex:1;">Закрыть</button>
      <button class="full-btn accent" id="diaryAttOpenHubBtn" style="flex:1.2;">О предмете</button>
    </div>
  `);

  $('closeDiaryAttBtn').addEventListener('click', closeSheet);
  $('diaryAttOpenHubBtn').addEventListener('click', () => openSubjectHubSheet(d.subject));
}

function openDiaryGradesSheet(d) {
  const controls = getSubjectControls(d);
  const entries = getSubjectGradeEntries(d).slice().reverse();

  const controlsHtml = controls.length
    ? `
      <div class="section-label" style="margin-top:2px;"><span>Аттестация и контроль</span></div>
      <div class="diary-detail-list">${controls.map((c) => {
        const val = String(c.value || '').trim();
        const dowText = c.dowFull || c.dow || '';
        const dateInfo = c.date ? (dowText ? `${c.date} · ${dowText}` : c.date) : '';
        const isPass = c.passed === 'true' || c.passed === true;
        const isFail = c.passed === 'false' || c.passed === false;

        let rightHtml = '<span class="badge">Не выставлено</span>';
        let subText = dateInfo || 'Ожидается выставление';
        if (val) {
          if (c.type === 'Аттестация') {
            const mark = isPass ? '✓' : (isFail ? '✕' : val);
            const cls = isPass ? 'ok' : (isFail ? 'fail' : 'accent');
            rightHtml = `<span class="ctrl-pill ${cls}">${escapeHtml(mark)}</span>`;
            subText = dateInfo ? `${val} · ${dateInfo}` : val;
          } else if (c.type === 'Зачёт') {
            const mark = isPass ? '✓' : (isFail ? '✕' : val);
            const cls = isPass ? 'ok' : (isFail ? 'fail' : 'accent');
            rightHtml = `<span class="ctrl-pill ${cls}">${escapeHtml(mark)}</span>`;
            subText = dateInfo ? `${val} · ${dateInfo}` : val;
          } else {
            const cls = isFail ? 'fail' : (val === '5' ? 'accent' : 'ok');
            rightHtml = `<span class="ctrl-pill ${cls}">${escapeHtml(val)}</span>`;
            subText = dateInfo || 'Итоговая оценка';
          }
        }

        return `
          <div class="diary-detail-row">
            <div style="min-width:0;">
              <div class="row-title">${escapeHtml(c.label || c.type)}</div>
              <div class="row-sub tabular">${escapeHtml(subText)}</div>
            </div>
            ${rightHtml}
          </div>
        `;
      }).join('')}</div>
    `
    : '';

  const bodyHtml = entries.length
    ? `
      <div class="section-label"><span>Оценки за занятия</span></div>
      <div class="diary-detail-list">${entries.map((e) => {
        const dowText = e.dowFull || e.dow || '';
        const datePart = e.date
          ? (dowText ? `${e.date} · ${dowText}` : e.date)
          : 'Дата не указана';
        const pillCls = getGradePillClass(e);
        return `
          <div class="diary-detail-row">
            <div style="min-width:0;">
              <div class="row-title tabular">${escapeHtml(datePart)}</div>
              <div class="row-sub">${escapeHtml(e.label || 'Занятие')}</div>
            </div>
            <span class="grade-pill ${pillCls}">${escapeHtml(e.value || e.display)}</span>
          </div>
        `;
      }).join('')}</div>
    `
    : `<div class="empty-day" style="padding:16px 8px;">
        <strong>Оценок за занятия пока нет</strong>
        <span>Оценки появятся здесь с датой и днём недели.</span>
      </div>`;

  openSheet(`
    <div class="sheet-title">${escapeHtml(d.subject)}</div>
    <div class="sheet-sub">${d.credit && d.credit !== 'Контроль' ? 'Итоговый контроль: ' + escapeHtml(d.credit) : 'Аттестация и оценки по предмету'}</div>
    ${controlsHtml}
    ${bodyHtml}
    <div style="display:flex;gap:8px;">
      <button class="full-btn secondary" id="closeDiaryGradesBtn" style="flex:1;">Закрыть</button>
      <button class="full-btn accent" id="diaryGradesOpenHubBtn" style="flex:1.2;">О предмете</button>
    </div>
  `);

  $('closeDiaryGradesBtn').addEventListener('click', closeSheet);
  $('diaryGradesOpenHubBtn').addEventListener('click', () => openSubjectHubSheet(d.subject));
}

function openDiarySubjectSheet(d) {
  const stats = getEffectiveSubjectAttendance(d);
  const countExcused = !!state.countExcusedAsAttended;
  const missed = stats.missedSessions.slice().reverse();
  const controls = getSubjectControls(d);
  const entries = getSubjectGradeEntries(d).slice().reverse();
  const subjNote = state.notesEnabled ? getSubjectNote(d.subject) : '';

  const controlsHtml = controls.length
    ? `<div class="section-label" style="margin-top:2px;"><span>Аттестация и контроль</span></div>
       <div class="diary-detail-list">${controls.map((c) => {
         const val = String(c.value || '').trim();
         const dowText = c.dowFull || c.dow || '';
         const dateInfo = c.date ? (dowText ? `${c.date} · ${dowText}` : c.date) : '';
         const isPass = c.passed === 'true' || c.passed === true;
         const isFail = c.passed === 'false' || c.passed === false;
         let rightHtml = '<span class="badge">Не выставлено</span>';
         let subText = dateInfo || 'Ожидается выставление';
         if (val) {
           if (c.type === 'Аттестация' || c.type === 'Зачёт') {
             const mark = isPass ? '✓' : (isFail ? '✕' : val);
             const cls = isPass ? 'ok' : (isFail ? 'fail' : 'accent');
             rightHtml = `<span class="ctrl-pill ${cls}">${escapeHtml(mark)}</span>`;
             subText = dateInfo ? `${val} · ${dateInfo}` : val;
           } else {
             const cls = isFail ? 'fail' : (val === '5' ? 'accent' : 'ok');
             rightHtml = `<span class="ctrl-pill ${cls}">${escapeHtml(val)}</span>`;
             subText = dateInfo || 'Итоговая оценка';
           }
         }
         return `<div class="diary-detail-row"><div style="min-width:0;"><div class="row-title">${escapeHtml(c.label || c.type)}</div><div class="row-sub tabular">${escapeHtml(subText)}</div></div>${rightHtml}</div>`;
       }).join('')}</div>`
    : '';

  const gradesHtml = entries.length
    ? `<div class="section-label"><span>Оценки за занятия (${entries.length})</span></div>
       <div class="diary-detail-list">${entries.map((e) => {
         const dowText = e.dowFull || e.dow || '';
         const datePart = e.date ? (dowText ? `${e.date} · ${dowText}` : e.date) : 'Дата не указана';
         return `<div class="diary-detail-row"><div style="min-width:0;"><div class="row-title tabular">${escapeHtml(datePart)}</div><div class="row-sub">${escapeHtml(e.label || 'Занятие')}</div></div><span class="grade-pill ${getGradePillClass(e)}">${escapeHtml(e.value || e.display)}</span></div>`;
       }).join('')}</div>`
    : '';

  const missedHtml = missed.length
    ? `<div class="section-label"><span>Пропуски (${missed.length})</span></div>
       <div class="diary-detail-list">${missed.map((s) => {
         const meta = getAbsenceMeta(s.status, s.value);
         const isCounted = countExcused && (s.status === 'sick' || s.status === 'excused');
         const dowText = s.dowFull || s.dow || '';
         const dateLabel = dowText ? `${s.date} · ${dowText}` : (s.date || 'Дата не указана');
         const lessonTypes = findLessonTypesForDiarySession(s.dateIso, s.date, d.subject);
         const typesHtml = lessonTypes.length
           ? `<div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:5px;">${lessonTypes.map((t) => `<span class="type-pill type-${getTypeKey(t)}">${escapeHtml(t)}</span>`).join('')}</div>`
           : '';
         return `<div class="diary-detail-row"><div style="min-width:0;"><div class="row-title tabular">${escapeHtml(dateLabel)}</div><div class="row-sub">${escapeHtml(meta.label)}${isCounted ? ' · засчитано' : ''}</div>${typesHtml}</div><span class="badge ${isCounted ? 'success' : meta.badgeClass}">${escapeHtml(meta.code)}</span></div>`;
       }).join('')}</div>`
    : '';

  openSheet(`
    <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:4px;">
      <div style="min-width:0;flex:1;">
        <div class="sheet-title" style="margin-bottom:0;">${escapeHtml(d.subject)}</div>
        ${subjNote ? `<div style="margin-top:5px;">${renderSubjectNoteChipHtml(d.subject)}</div>` : ''}
      </div>
      ${state.notesEnabled ? `<button type="button" class="note-add-btn ${subjNote ? 'has-notes' : ''}" id="diarySubjNoteBtn" aria-label="Краткая заметка" title="Краткая заметка">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
      </button>` : ''}
    </div>
    <div class="sheet-sub tabular">Посещаемость: ${stats.pct}% (${stats.attended} из ${stats.total} пар)${d.credit && d.credit !== 'Контроль' ? ' · ' + escapeHtml(d.credit) : ''}</div>
    <div class="diary-kpi-chips">
      <span class="badge success tabular">Был: ${stats.presentCount}</span>
      <span class="badge danger tabular">Н: ${stats.absentCount}</span>
      <span class="badge warn tabular">Б: ${stats.sickCount}</span>
      <span class="badge accent tabular">У: ${stats.excusedCount}</span>
    </div>
    ${controlsHtml}
    ${gradesHtml}
    ${missedHtml}
    <div style="display:flex;gap:8px;margin-top:6px;">
      <button class="full-btn secondary" id="closeDiarySubjBtn" style="flex:1;">Закрыть</button>
      <button class="full-btn accent" id="diarySubjOpenHubBtn" style="flex:1.2;">О предмете</button>
    </div>
  `);

  const dNoteBtn = $('diarySubjNoteBtn');
  if (dNoteBtn) dNoteBtn.addEventListener('click', () => openSubjectNoteSheet(d.subject, () => openDiarySubjectSheet(d)));
  $('closeDiarySubjBtn').addEventListener('click', closeSheet);
  $('diarySubjOpenHubBtn').addEventListener('click', () => openSubjectHubSheet(d.subject));
}

function renderDiary() {
  applyUltraFlameColor();
  const container = $('diaryContent');
  const dlBar = $('diaryBottomBar');
  const dSub = $('diarySubtitle');
  const deadlinesOn = !!state.deadlinesEnabled;

  if (!deadlinesOn) {
    state.diarySubTab = 'performance';
  }
  if (dlBar) dlBar.style.display = deadlinesOn ? 'flex' : 'none';
  if (container) container.classList.toggle('has-bottom-bar', deadlinesOn);
  if (dSub) dSub.textContent = deadlinesOn ? 'Успеваемость и дедлайны' : 'Посещаемость и оценки';

  const isPerf = !deadlinesOn || state.diarySubTab !== 'deadlines';

  const dPerfBtn = $('segDiaryPerfBtn');
  const dDlBtn = $('segDiaryDeadlinesBtn');
  const addFab = $('addDeadlineFab');
  if (dPerfBtn) dPerfBtn.classList.toggle('active', isPerf);
  if (dDlBtn) dDlBtn.classList.toggle('active', !isPerf);
  if (addFab) addFab.style.display = (deadlinesOn && !isPerf) ? 'inline-flex' : 'none';
  updateSegmentPill('diarySegIndicator', isPerf ? 0 : 1);

  if (!isPerf) {
    const allDl = Array.isArray(state.deadlines) ? state.deadlines : [];
    const activeDl = sortDeadlinesList(allDl.filter((x) => !x.done));
    const doneDl = allDl.filter((x) => x.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));

    let html = `
      <div class="section-label">
        <span>Активные дедлайны (${activeDl.length})</span>
        <div style="display:flex;align-items:center;gap:6px;">
          ${state.ivt2612Unlocked ? '<button type="button" class="pill-btn" id="openFlameColorBtn" style="height:26px;font-size:11px;padding:0 10px;">🔥 Цвет</button>' : ''}
        </div>
      </div>
    `;

    if (!activeDl.length) {
      html += `
        <div class="empty-day anim-in" style="margin-top:20px;">
          <div class="empty-icon" style="background:var(--accent-soft);border-color:var(--accent-ring);color:var(--accent);">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
          </div>
          <strong>Активных дедлайнов нет</strong>
          <span style="margin-bottom:10px;">Добавьте задачу с датой сдачи и чек-листом — карточка начнёт разгораться по мере приближения срока.</span>
          <button type="button" class="pill-btn primary" id="emptyAddDlBtn">+ Добавить дедлайн</button>
        </div>
      `;
    } else {
      html += '<div class="dl-list">';
      activeDl.forEach((dl, idx) => {
        const info = getDeadlineStageInfo(dl.dueDate);
        const tasks = Array.isArray(dl.tasks) ? dl.tasks : [];
        const doneCnt = tasks.filter((t) => t.done).length;
        const flames = renderFireplaceFlamesHtml(info.stage);
        html += `
          <article class="dl-card tap anim-in dl-stage-${info.stage}" style="--d:${Math.min(idx * 35, 200)}ms" data-open-dl="${escapeHtml(dl.id)}">
            ${flames}
            <div class="dl-card-inner">
              <div class="dl-top">
                <div class="dl-title">${escapeHtml(dl.title)}</div>
                <span class="badge ${info.badgeCls} tabular">${escapeHtml(info.label)}</span>
              </div>
              ${dl.details ? `<div class="dl-desc-preview">${escapeHtml(dl.details)}</div>` : ''}
              <div class="dl-meta-row" style="margin-bottom:0;">
                <span class="badge tabular">${escapeHtml(formatIsoDueShort(dl.dueDate))}</span>
                ${dl.subject ? `<span class="badge accent">${escapeHtml(dl.subject)}</span>` : ''}
                ${renderDeadlineTypePillsHtml(dl)}
                ${tasks.length ? `<span class="badge tabular">✓ ${doneCnt}/${tasks.length}</span>` : ''}
              </div>
            </div>
          </article>
        `;
      });
      html += '</div>';
    }

    if (doneDl.length) {
      html += `<div class="section-label" style="margin-top:16px;"><span>Выполненные (${doneDl.length})</span></div><div class="dl-list">`;
      doneDl.forEach((dl) => {
        html += `
          <article class="dl-card tap" style="opacity:0.65;" data-open-dl="${escapeHtml(dl.id)}">
            <div class="dl-card-inner">
              <div class="dl-top">
                <div class="dl-title" style="text-decoration:line-through;">${escapeHtml(dl.title)}</div>
                <span class="badge success">Готово ✓</span>
              </div>
              <div class="dl-meta-row" style="margin-bottom:0;">
                ${dl.subject ? `<span class="badge">${escapeHtml(dl.subject)}</span>` : ''}
                <span class="badge tabular">${escapeHtml(formatIsoDueShort(dl.dueDate))}</span>
              </div>
            </div>
          </article>
        `;
      });
      html += '</div>';
    }

    container.innerHTML = html;

    const emptyAdd = $('emptyAddDlBtn');
    if (emptyAdd) emptyAdd.addEventListener('click', () => openDeadlineEditorSheet(null));
    // Выполненные дедлайны отображаются всегда по умолчанию
    const flameBtn = $('openFlameColorBtn');
    if (flameBtn) flameBtn.addEventListener('click', openFlameColorPickerSheet);

    container.querySelectorAll('[data-open-dl]').forEach((card) => {
      card.addEventListener('click', () => openDeadlineDetailSheet(card.dataset.openDl));
    });
    requestAnimationFrame(() => DeadlineFireEngine.syncCanvases());
    return;
  }

  DeadlineFireEngine.stop();
  const list = Array.isArray(state.diary) ? state.diary : [];

  if (!list.length) {
    container.innerHTML = `
      <div class="empty-day anim-in" style="margin-top:28px;">
        <div class="empty-icon">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/><path d="m9 9.5 2 2 4-4"/></svg>
        </div>
        <strong>Дневник пока пуст</strong>
        <span style="margin-bottom:10px;">${HAS_BRIDGE ? 'Синхронизируйте данные с ЛК СПбГУТ' : 'Посещаемость и оценки загрузятся из бэкенда ЛК'}</span>
        ${HAS_BRIDGE ? '<button class="pill-btn primary" id="diarySyncBtn">Обновить дневник</button>' : ''}
      </div>
    `;
    const btn = $('diarySyncBtn');
    if (btn) {
      btn.addEventListener('click', () => {
        if (!requireBackendConnected()) return;
        window.AndroidBridge.checkDiaryNow('', '', '', '');
        showToast('Обновление дневника...');
      });
    }
    return;
  }

  const perSubjectStats = list.map((d) => getEffectiveSubjectAttendance(d));
  const totalAtt = perSubjectStats.reduce((a, s) => a + s.attended, 0);
  const totalAll = perSubjectStats.reduce((a, s) => a + s.total, 0);
  const pct = totalAll ? Math.round((totalAtt / totalAll) * 100) : 0;

  const numericGrades = list.flatMap((d) =>
    getSubjectGradeEntries(d)
      .map((e) => Number(e.value))
      .filter((n) => !Number.isNaN(n) && n >= 2 && n <= 5)
  );
  const avgGrade = numericGrades.length
    ? (numericGrades.reduce((a, b) => a + b, 0) / numericGrades.length).toFixed(2)
    : '—';

  const r = 36;
  const circ = 2 * Math.PI * r;
  const offset = circ - (pct / 100) * circ;

  let html = `
    <div class="kpi-card anim-in">
      <div class="ring-wrap">
        <svg class="ring-svg" viewBox="0 0 86 86">
          <circle class="ring-track" cx="43" cy="43" r="${r}" />
          <circle class="ring-fill" cx="43" cy="43" r="${r}" stroke-dasharray="${circ}" stroke-dashoffset="${offset}" />
        </svg>
        <div class="ring-center">
          <span class="ring-val tabular">${pct}%</span>
        </div>
      </div>
      <div class="kpi-stats">
        <div>
          <div class="kpi-stat-label">Средний балл</div>
          <div class="kpi-stat-val tabular">${avgGrade}</div>
        </div>
        <div>
          <div class="kpi-stat-label">Посещено</div>
          <div class="kpi-stat-val tabular">${totalAtt}/${totalAll}</div>
        </div>
      </div>
    </div>
  `;

  list.forEach((d, idx) => {
    const st = perSubjectStats[idx];
    const entries = getSubjectGradeEntries(d);
    const subjNums = entries.map((e) => Number(e.value)).filter((n) => !Number.isNaN(n) && n >= 2 && n <= 5);
    const avgBadge = subjNums.length
      ? `<span class="badge accent tabular">${(subjNums.reduce((a, b) => a + b, 0) / subjNums.length).toFixed(2)}</span>`
      : '';

    const dots = st.sessions.length
      ? st.sessions.slice(-8).map((s) => {
          if (s.status === 'present') return '<span class="att-dot"></span>';
          if (s.status === 'sick' || s.status === 'excused') return '<span class="att-dot excused"></span>';
          return '<span class="att-dot miss"></span>';
        }).join('')
      : (d.history || []).slice(-8).map((v) => `<span class="att-dot ${v ? '' : 'miss'}"></span>`).join('');

    const excTotal = st.sickCount + st.excusedCount;
    const missNote = st.absentCount > 0 || excTotal > 0 ? ` · пропусков: ${st.absentCount + excTotal}` : '';

    const pillsHtml = entries.length
      ? `<div class="grades-row" style="margin-top:9px;">${entries.map((e) => `<span class="grade-pill ${getGradePillClass(e)}">${escapeHtml(e.value || e.display)}</span>`).join('')}</div>`
      : '';

    const filledControls = getSubjectControls(d).filter((c) => String(c.value || '').trim().length > 0);
    const controlsRowHtml = filledControls.length
      ? `<div class="controls-row">${filledControls.map(formatControlChipHtml).join('')}</div>`
      : '';

    const noteChip = state.notesEnabled ? renderSubjectNoteChipHtml(d.subject) : '';

    html += `
      <div class="diary-card tap anim-in" style="--d:${Math.min(idx * 35, 210)}ms" data-open-diary-subj="${idx}">
        <div class="diary-top">
          <div style="min-width:0;flex:1;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <span class="diary-name">${escapeHtml(d.subject)}</span>
            ${noteChip}
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
            ${avgBadge}
            <span class="diary-pct tabular">${st.pct}%</span>
          </div>
        </div>
        <div class="bar-track">
          <div class="bar-fill ${st.pct >= 85 ? 'high' : ''}" style="width:${st.pct}%"></div>
        </div>
        <div class="diary-foot">
          <span class="tabular">${st.attended} из ${st.total} пар${missNote}</span>
          <div class="dots-row" title="Нажмите для деталей">${dots}</div>
        </div>
        ${pillsHtml}
        ${controlsRowHtml}
      </div>
    `;
  });

  container.innerHTML = html;

  container.querySelectorAll('[data-open-diary-subj]').forEach((card) => {
    card.addEventListener('click', () => {
      const d = list[Number(card.dataset.openDiarySubj)];
      if (d) openDiarySubjectSheet(d);
    });
  });
}

$('segDiaryPerfBtn').addEventListener('click', () => {
  state.diarySubTab = 'performance';
  saveState();
  renderDiary();
});

$('segDiaryDeadlinesBtn').addEventListener('click', () => {
  state.diarySubTab = 'deadlines';
  saveState();
  renderDiary();
});

$('addDeadlineFab').addEventListener('click', () => openDeadlineEditorSheet(null));
