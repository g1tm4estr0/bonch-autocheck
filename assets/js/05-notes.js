'use strict';

/* Day notes, subject notes, character limit hints, and check-interval wheel picker */

function getNotesForDate(dateStr) {
  if (!dateStr || !state.dayNotes) return [];
  const arr = state.dayNotes[dateStr];
  return Array.isArray(arr) ? arr : [];
}

function syncDayNotesFromBridge() {
  if (!HAS_BRIDGE) return;
  const raw = bridgeRead('getDayNotes', '');
  const fromDisk = safeParse(raw, null);
  if (fromDisk && typeof fromDisk === 'object' && Object.keys(fromDisk).length > 0) {
    state.dayNotes = fromDisk;
    saveState();
  } else if (state.dayNotes && Object.keys(state.dayNotes).length > 0) {
    // Мигрируем старые заметки из localStorage в AppStorage
    try {
      if (window.AndroidBridge.saveDayNotes) {
        window.AndroidBridge.saveDayNotes(JSON.stringify(state.dayNotes));
      }
    } catch (e) {}
  }
}

function persistDayNotes() {
  saveState();
  if (HAS_BRIDGE && window.AndroidBridge.saveDayNotes) {
    try { window.AndroidBridge.saveDayNotes(JSON.stringify(state.dayNotes || {})); } catch (e) {}
  }
}

function normalizeSubjectNoteKey(subj) {
  return String(subj || '').trim().toLowerCase().replace(/ё/g, 'е');
}

function syncSubjectNotesFromBridge() {
  if (!HAS_BRIDGE) return;
  const raw = bridgeRead('getSubjectNotes', '');
  const fromDisk = safeParse(raw, null);
  if (fromDisk && typeof fromDisk === 'object' && Object.keys(fromDisk).length > 0) {
    state.subjectNotes = fromDisk;
    saveState();
  } else if (state.subjectNotes && Object.keys(state.subjectNotes).length > 0) {
    try {
      if (window.AndroidBridge.saveSubjectNotes) {
        window.AndroidBridge.saveSubjectNotes(JSON.stringify(state.subjectNotes));
      }
    } catch (e) {}
  }
}

function persistSubjectNotes() {
  saveState();
  if (HAS_BRIDGE && window.AndroidBridge.saveSubjectNotes) {
    try { window.AndroidBridge.saveSubjectNotes(JSON.stringify(state.subjectNotes || {})); } catch (e) {}
  }
}

function getSubjectNote(subjectName) {
  const key = normalizeSubjectNoteKey(subjectName);
  if (!key || !state.subjectNotes) return '';
  return String(state.subjectNotes[key] || '').trim();
}

function setSubjectNote(subjectName, text) {
  const key = normalizeSubjectNoteKey(subjectName);
  if (!key) return;
  if (!state.subjectNotes || typeof state.subjectNotes !== 'object') state.subjectNotes = {};
  const clean = String(text || '').trim().slice(0, 60);
  if (clean) state.subjectNotes[key] = clean;
  else delete state.subjectNotes[key];
  persistSubjectNotes();
  renderDiary();
}

function renderSubjectNoteChipHtml(subjectName) {
  const note = getSubjectNote(subjectName);
  if (!note) return '';
  return `<span class="subj-note-chip" title="${escapeHtml(note)}">${escapeHtml(note)}</span>`;
}

function attachCharLimitHint(inputEl, hintEl, maxLen) {
  if (!inputEl || !hintEl || !maxLen) return () => true;
  const warnAt = Math.floor(maxLen * 0.8);
  function update() {
    const len = (inputEl.value || '').length;
    if (len > maxLen) {
      hintEl.textContent = `Превышен лимит на ${len - maxLen} симв. (макс. ${maxLen})`;
      hintEl.classList.add('show', 'is-over');
      return false;
    }
    if (len >= warnAt) {
      hintEl.textContent = `Осталось ${maxLen - len} из ${maxLen} симв.`;
      hintEl.classList.add('show');
      hintEl.classList.remove('is-over');
      return true;
    }
    hintEl.textContent = '';
    hintEl.classList.remove('show', 'is-over');
    return true;
  }
  inputEl.addEventListener('input', update);
  update();
  return update;
}

function openSubjectNoteSheet(subjectName, onAfterSave) {
  const current = getSubjectNote(subjectName);
  const presets = ['Зачёт', 'Автомат', 'Сдать ЛР', 'Экзамен', 'Долг'];
  openSheet(`
    <div class="sheet-title">Краткая заметка</div>
    <div class="sheet-sub">${escapeHtml(subjectName)}</div>
    <form id="subjNoteForm">
      <div class="field">
        <label for="subjNoteInput">Пометка (до 60 символов)</label>
        <div class="char-limit-hint" id="subjNoteLimitHint"></div>
        <input id="subjNoteInput" type="text" placeholder="Например: Зачёт автоматом" value="${escapeHtml(current)}" autocomplete="off" />
      </div>
      <div class="chip-group" style="margin-top:0;margin-bottom:14px;">
        ${presets.map((p) => `<button type="button" class="toggle-chip" data-sn-preset="${escapeHtml(p)}">${escapeHtml(p)}</button>`).join('')}
      </div>
      <div style="display:flex;gap:8px;">
        ${current ? '<button type="button" class="full-btn danger" id="clearSubjNoteBtn" style="flex:0.8;">Удалить</button>' : ''}
        <button type="submit" class="full-btn accent" style="flex:1.4;">Сохранить</button>
      </div>
    </form>
  `);

  const input = $('subjNoteInput');
  const checkSubjLimit = attachCharLimitHint(input, $('subjNoteLimitHint'), 60);
  setTimeout(() => { if (input) input.focus(); }, 120);

  $('sheetContent').querySelectorAll('[data-sn-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (input) {
        input.value = btn.dataset.snPreset;
        input.focus();
      }
    });
  });

  const clearBtn = $('clearSubjNoteBtn');
  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      confirmDeleteAction({
        title: 'Удалить заметку?',
        message: `Пометка для «${subjectName}» будет удалена.`,
        confirmLabel: 'Удалить',
        onConfirm: () => {
          setSubjectNote(subjectName, '');
          closeSheet();
          showToast('Заметка удалена');
          if (typeof onAfterSave === 'function') onAfterSave();
        }
      });
    });
  }

  $('subjNoteForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!checkSubjLimit()) {
      showToast('Сократите заметку до 60 символов', 'error');
      return;
    }
    const val = input ? input.value.trim() : '';
    setSubjectNote(subjectName, val);
    closeSheet();
    showToast(val ? 'Заметка сохранена' : 'Заметка очищена', val ? 'success' : '');
    if (typeof onAfterSave === 'function') onAfterSave();
  });
}

const CHECK_INTERVAL_OPTIONS = [
  { val: '0.25', label: '15 сек' },
  { val: '0.5', label: '30 сек' },
  { val: '0.75', label: '45 сек' },
  { val: '1', label: '1 мин' },
  { val: '2', label: '2 мин' },
  { val: '3', label: '3 мин' },
  { val: '5', label: '5 мин' },
  { val: '10', label: '10 мин' }
];

function formatCheckIntervalLabel(val) {
  const s = String(val || '1');
  const found = CHECK_INTERVAL_OPTIONS.find((o) => Number(o.val) === Number(s));
  if (found) return found.label;
  const num = Number(s);
  if (!Number.isNaN(num) && num > 0) {
    return num < 1 ? `${Math.round(num * 60)} сек` : `${num} мин`;
  }
  return '1 мин';
}

function openCheckIntervalWheelSheet() {
  const curNum = Number(state.checkInterval || '1');
  let selectedIdx = CHECK_INTERVAL_OPTIONS.findIndex((o) => Number(o.val) === curNum);
  if (selectedIdx < 0) selectedIdx = 3;

  openSheet(`
    <div class="sheet-title">Интервал проверки отметки</div>
    <div class="sheet-sub">Как часто проверять кнопку во время пары. При редких проверках (&gt;20 мин) сессия ЛК автоматически переподключится.</div>
    <div class="wheel-picker">
      <div class="wheel-highlight"></div>
      <div class="wheel-track" id="intervalWheelTrack">
        ${CHECK_INTERVAL_OPTIONS.map((o, i) => `
          <div class="wheel-item tabular ${i === selectedIdx ? 'active' : ''}" data-wheel-idx="${i}">${escapeHtml(o.label)}</div>
        `).join('')}
      </div>
    </div>
    <button type="button" class="full-btn accent" id="saveWheelIntervalBtn">Выбрать · ${escapeHtml(CHECK_INTERVAL_OPTIONS[selectedIdx].label)}</button>
  `);

  const track = $('intervalWheelTrack');
  const saveBtn = $('saveWheelIntervalBtn');
  const ITEM_H = 44;

  function updateActive(idx) {
    selectedIdx = Math.max(0, Math.min(CHECK_INTERVAL_OPTIONS.length - 1, idx));
    track.querySelectorAll('.wheel-item').forEach((el, i) => {
      el.classList.toggle('active', i === selectedIdx);
    });
    if (saveBtn) saveBtn.textContent = `Выбрать · ${CHECK_INTERVAL_OPTIONS[selectedIdx].label}`;
  }

  requestAnimationFrame(() => {
    track.scrollTop = selectedIdx * ITEM_H;
  });

  let scrollTimer = null;
  track.addEventListener('scroll', () => {
    const idx = Math.round(track.scrollTop / ITEM_H);
    updateActive(idx);
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
      track.scrollTo({ top: selectedIdx * ITEM_H, behavior: 'smooth' });
    }, 120);
  }, { passive: true });

  track.querySelectorAll('.wheel-item').forEach((el) => {
    el.addEventListener('click', () => {
      const idx = Number(el.dataset.wheelIdx);
      updateActive(idx);
      track.scrollTo({ top: idx * ITEM_H, behavior: 'smooth' });
    });
  });

  saveBtn.addEventListener('click', () => {
    const chosen = CHECK_INTERVAL_OPTIONS[selectedIdx];
    state.checkInterval = chosen.val;
    saveState();
    if (HAS_BRIDGE && window.AndroidBridge && typeof window.AndroidBridge.saveCheckInterval === 'function') {
      try { window.AndroidBridge.saveCheckInterval(chosen.val); } catch (e) {}
    }
    renderSettings();
    closeSheet();
    showToast(`Интервал проверки: ${chosen.label}`, 'success');
  });
}

function getAllDayNoteLimits() {
  return state.ivt2612Unlocked
    ? { maxCount: 2, maxChars: 200 }
    : { maxCount: 1, maxChars: 100 };
}

function countAllDayNotes(dateStr, excludeId) {
  return getNotesForDate(dateStr).filter((n) => n && n.timeMode === 'allday' && n.id !== excludeId).length;
}

function formatNoteTimeLabel(n) {
  if (!n) return '';
  if (n.timeMode === 'allday') return 'Весь день';
  if (n.timeMode === 'morning') return `Утром · ${n.timeStart || '08:00'}`;
  if (n.timeMode === 'range') {
    if (n.timeStart && n.timeEnd) return `${n.timeStart}–${n.timeEnd}`;
    if (n.timeStart) return `С ${n.timeStart}`;
  }
  return '';
}

function renderDayNotesBoxHtml(dateStr, notes, opts) {
  if (!Array.isArray(notes) || !notes.length) return '';
  const o = opts || {};
  const total = notes.length;
  const canInlineExpand = total > NOTE_VISIBLE_LIMIT && total <= NOTE_INLINE_EXPAND_MAX;
  const isExpanded = canInlineExpand && !!expandedNoteDates[dateStr];
  const visibleNotes = isExpanded ? notes : notes.slice(0, NOTE_VISIBLE_LIMIT);

  let moreBtnHtml = '';
  if (total > NOTE_VISIBLE_LIMIT) {
    if (canInlineExpand) {
      moreBtnHtml = `<button type="button" class="day-notes-more-btn" data-toggle-notes-expand="${escapeHtml(dateStr)}">${isExpanded ? 'Скрыть' : 'Ещё'}</button>`;
    } else {
      moreBtnHtml = `<button type="button" class="day-notes-more-btn" data-open-notes-modal="${escapeHtml(dateStr)}" data-notes-title="${escapeHtml(o.titleLabel || dateStr)}">Ещё</button>`;
    }
  }

  const boxIdAttr = o.id ? ` id="${escapeHtml(o.id)}"` : '';
  const boxDataAttr = o.id ? '' : ` data-open-notes="${escapeHtml(dateStr)}" data-notes-title="${escapeHtml(o.titleLabel || dateStr)}"`;

  return `
    <div class="day-notes-box tap${o.anim ? ' anim-in' : ''}"${boxIdAttr}${boxDataAttr}>
      <div class="day-notes-head">
        <span>${escapeHtml(o.heading || `Заметки (${total})`)}</span>
        <span>${escapeHtml(o.actionLabel || 'Изменить')}</span>
      </div>
      ${visibleNotes.map((n) => {
        const tl = formatNoteTimeLabel(n);
        const badgeColor = n.timeMode === 'allday' ? 'var(--warn)' : 'var(--accent)';
        return `
          <div class="day-note-item">
            <span class="day-note-dot" style="${n.timeMode === 'allday' ? 'background:var(--warn);' : ''}"></span>
            <span class="day-note-text">${tl ? `<strong class="tabular" style="font-size:11.5px;color:${badgeColor};margin-right:5px;">${escapeHtml(tl)}</strong>` : ''}${escapeHtml(n.text)}</span>
          </div>
        `;
      }).join('')}
      ${moreBtnHtml}
    </div>
  `;
}

function addDayNote(dateStr, text, opts) {
  const clean = String(text || '').trim();
  if (!dateStr || !clean) return { ok: false, error: 'Введите текст заметки' };
  const o = opts || {};
  const mode = o.timeMode || 'none';
  if (mode === 'allday') {
    const lim = getAllDayNoteLimits();
    if (countAllDayNotes(dateStr, null) >= lim.maxCount) {
      return { ok: false, error: `Макс. ${lim.maxCount} заметка «Весь день» на дату` };
    }
    if (clean.length > lim.maxChars) {
      return { ok: false, error: `Макс. ${lim.maxChars} симв. для «Весь день»` };
    }
  }
  if (!state.dayNotes || typeof state.dayNotes !== 'object') state.dayNotes = {};
  if (!Array.isArray(state.dayNotes[dateStr])) state.dayNotes[dateStr] = [];
  state.dayNotes[dateStr].push({
    id: 'n_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    text: clean,
    timeMode: mode,
    timeStart: mode === 'morning' || mode === 'range' ? (o.timeStart || '') : '',
    timeEnd: mode === 'range' ? (o.timeEnd || '') : '',
    notify: mode === 'allday' ? true : !!o.notify
  });
  persistDayNotes();
  renderToday();
  renderSchedule();
  return { ok: true };
}

function updateDayNote(dateStr, noteId, text, opts) {
  const clean = String(text || '').trim();
  if (!dateStr || !noteId || !clean) return { ok: false, error: 'Введите текст заметки' };
  const list = getNotesForDate(dateStr);
  const item = list.find((n) => n.id === noteId);
  if (!item) return { ok: false, error: 'Заметка не найдена' };
  const o = opts || {};
  const mode = o.timeMode || 'none';
  if (mode === 'allday') {
    const lim = getAllDayNoteLimits();
    if (countAllDayNotes(dateStr, noteId) >= lim.maxCount) {
      return { ok: false, error: `Макс. ${lim.maxCount} заметка «Весь день» на дату` };
    }
    if (clean.length > lim.maxChars) {
      return { ok: false, error: `Макс. ${lim.maxChars} симв. для «Весь день»` };
    }
  }
  item.text = clean;
  item.timeMode = mode;
  item.timeStart = mode === 'morning' || mode === 'range' ? (o.timeStart || '') : '';
  item.timeEnd = mode === 'range' ? (o.timeEnd || '') : '';
  item.notify = mode === 'allday' ? true : !!o.notify;
  persistDayNotes();
  renderToday();
  renderSchedule();
  return { ok: true };
}

function toggleDayNoteNotify(dateStr, noteId) {
  const list = getNotesForDate(dateStr);
  const item = list.find((n) => n.id === noteId);
  if (!item) return;
  item.notify = !item.notify;
  if (item.notify && (!item.timeMode || item.timeMode === 'none')) {
    item.timeMode = 'morning';
    item.timeStart = item.timeStart || '08:00';
  }
  persistDayNotes();
  renderToday();
  renderSchedule();
}

function deleteDayNote(dateStr, noteId) {
  if (!dateStr || !state.dayNotes || !Array.isArray(state.dayNotes[dateStr])) return;
  state.dayNotes[dateStr] = state.dayNotes[dateStr].filter((n) => n.id !== noteId);
  if (!state.dayNotes[dateStr].length) {
    delete state.dayNotes[dateStr];
    delete expandedNoteDates[dateStr];
  }
  persistDayNotes();
  renderToday();
  renderSchedule();
}

function openDayNotesSheet(dateStr, titleLabel) {
  if (!dateStr) return;
  let draftMode = 'none';
  let draftStart = '08:00';
  let draftEnd = '10:00';
  let draftNotify = false;
  let editingNoteId = null;
  let editingOrigText = '';

  function autoSizeTextarea(ta) {
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = Math.min(110, Math.max(20, ta.scrollHeight)) + 'px';
  }

  function renderSheetBody(preserveText, focusInput) {
    const notes = getNotesForDate(dateStr);
    const lim = getAllDayNoteLimits();
    const curText = preserveText || '';
    const isAllDay = draftMode === 'allday';

    const listHtml = notes.length
      ? `<div class="notes-sheet-list" id="notesSheetList">${notes.map((n) => {
          const tLabel = formatNoteTimeLabel(n);
          const isEditingRow = editingNoteId === n.id;
          const isPin = n.timeMode === 'allday';
          const metaHtml = (tLabel || n.notify)
            ? `<div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-top:4px;">
                ${tLabel ? `<span class="note-meta-pill tabular ${isPin ? 'pin-on' : ''}">${escapeHtml(tLabel)}</span>` : ''}
                ${n.notify ? `<span class="note-meta-pill ${isPin ? 'pin-on' : 'notify-on'}">${isPin ? '📌 В шторке' : '🔔 Пуш'}</span>` : ''}
              </div>`
            : '';
          return `
            <div class="note-sheet-row ${isEditingRow ? 'is-editing' : ''}">
              <div style="min-width:0;flex:1;">
                <div class="note-sheet-text">${escapeHtml(n.text)}</div>
                ${metaHtml}
              </div>
              <div style="display:flex;align-items:center;gap:5px;flex-shrink:0;">
                <button type="button" class="note-edit-btn" data-edit-note="${escapeHtml(n.id)}" aria-label="Изменить" title="Изменить">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
                </button>
                <button type="button" class="icon-btn sm" data-toggle-note-notify="${escapeHtml(n.id)}" aria-label="Уведомление" title="${n.notify ? 'Выкл пуш' : 'Вкл пуш'}" style="width:28px;height:28px;${n.notify ? 'background:var(--accent-soft);border-color:var(--accent-ring);color:var(--accent);' : ''}">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>
                </button>
                <button type="button" class="note-del-btn" data-del-note="${escapeHtml(n.id)}" aria-label="Удалить">✕</button>
              </div>
            </div>
          `;
        }).join('')}</div>`
      : `<div class="notes-sheet-list" id="notesSheetList"><div class="empty-day" style="padding:18px 8px;">
          <strong>Заметок нет</strong>
          <span>Напишите заметку ниже — она появится в расписании и календаре.</span>
        </div></div>`;

    const timeInputsHtml = draftMode === 'morning'
      ? `<div class="note-time-row" style="margin-top:0;"><span class="row-sub" style="margin:0;">Утром:</span><input type="time" class="note-time-input tabular" id="noteTimeStart" value="${escapeHtml(draftStart)}" /></div>`
      : (draftMode === 'range'
          ? `<div class="note-time-row" style="margin-top:0;">
              <input type="time" class="note-time-input tabular" id="noteTimeStart" value="${escapeHtml(draftStart)}" aria-label="Начало" />
              <span class="row-sub" style="margin:0;">—</span>
              <input type="time" class="note-time-input tabular" id="noteTimeEnd" value="${escapeHtml(draftEnd)}" aria-label="Конец" />
            </div>`
          : '');

    const editBannerHtml = editingNoteId
      ? `<div class="tg-edit-banner">
          <div class="tg-edit-banner-body">
            <div class="tg-edit-banner-title">Изменение</div>
            <div class="tg-edit-banner-preview">${escapeHtml(editingOrigText)}</div>
          </div>
          <button type="button" id="cancelEditNoteBtn" aria-label="Отмена" style="border:none;background:transparent;color:var(--text-secondary);font-size:15px;padding:2px 4px;cursor:pointer;">✕</button>
        </div>`
      : '';

    const pinnedCount = countAllDayNotes(dateStr, editingNoteId);
    const pinHintHtml = isAllDay
      ? `<div class="row-sub" style="margin:0;font-size:11px;">Висит в шторке весь день · ${pinnedCount}/${lim.maxCount} на дату · до ${lim.maxChars} симв.${state.ivt2612Unlocked ? ' (ИВТ-2612)' : ''}</div>`
      : '';

    const counterHtml = isAllDay
      ? `<span class="tg-note-counter tabular ${curText.trim().length > lim.maxChars ? 'is-over' : ''}" id="noteCharCounter">${curText.trim().length}/${lim.maxChars}</span>`
      : '';

    const sendIcon = editingNoteId
      ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>'
      : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>';

    openSheet(`
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px;flex-shrink:0;">
        <div>
          <div class="sheet-title" style="margin-bottom:0;">Заметки</div>
          <div class="sheet-sub" style="margin-bottom:8px;">${escapeHtml(titleLabel || dateStr)}</div>
        </div>
        <span class="badge tabular">${notes.length}</span>
      </div>
      ${listHtml}
      <form class="tg-note-composer" id="dayNoteForm">
        ${editBannerHtml}
        <div class="tg-note-chips">
          <button type="button" class="toggle-chip ${draftMode === 'none' ? 'active' : ''}" data-note-mode="none">Без</button>
          <button type="button" class="toggle-chip ${draftMode === 'morning' ? 'active' : ''}" data-note-mode="morning">Утром</button>
          <button type="button" class="toggle-chip ${draftMode === 'range' ? 'active' : ''}" data-note-mode="range">С — до</button>
          <button type="button" class="toggle-chip ${draftMode === 'allday' ? 'active' : ''}" data-note-mode="allday">Весь день</button>
          ${!isAllDay ? `<button type="button" class="toggle-chip ${draftNotify ? 'active' : ''}" id="noteNotifyToggleChip" title="Уведомление">🔔</button>` : ''}
        </div>
        ${timeInputsHtml}
        ${pinHintHtml}
        <div class="char-limit-hint" id="dayNoteLimitHint"></div>
        <div class="tg-note-bar">
          <div class="tg-note-input-wrap">
            <textarea rows="1" class="tg-note-textarea" id="dayNoteInput" placeholder="${editingNoteId ? 'Изменить заметку...' : 'Заметка...'}">${escapeHtml(curText)}</textarea>
            ${counterHtml}
          </div>
          <button type="submit" class="send-btn" aria-label="${editingNoteId ? 'Сохранить' : 'Добавить'}">${sendIcon}</button>
        </div>
      </form>
    `, { tall: true });

    const ta = $('dayNoteInput');
    const dayNoteMax = isAllDay ? lim.maxChars : 1000;
    const checkDayNoteLimit = attachCharLimitHint(ta, $('dayNoteLimitHint'), dayNoteMax);
    autoSizeTextarea(ta);
    if (ta) {
      ta.addEventListener('input', () => {
        autoSizeTextarea(ta);
        const cc = $('noteCharCounter');
        if (cc) {
          const len = ta.value.trim().length;
          cc.textContent = `${len}/${lim.maxChars}`;
          cc.classList.toggle('is-over', len > lim.maxChars);
        }
      });
      if (focusInput) {
        setTimeout(() => {
          ta.focus();
          ta.selectionStart = ta.selectionEnd = ta.value.length;
        }, 40);
      }
    }

    $('sheetContent').querySelectorAll('[data-edit-note]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = getNotesForDate(dateStr).find((x) => x.id === btn.dataset.editNote);
        if (!target) return;
        editingNoteId = target.id;
        editingOrigText = target.text;
        draftMode = target.timeMode || 'none';
        draftStart = target.timeStart || (draftMode === 'range' ? '09:00' : '08:00');
        draftEnd = target.timeEnd || '10:30';
        draftNotify = draftMode === 'allday' ? true : !!target.notify;
        renderSheetBody(target.text, true);
      });
    });

    const cancelEdit = $('cancelEditNoteBtn');
    if (cancelEdit) {
      cancelEdit.addEventListener('click', () => {
        editingNoteId = null;
        editingOrigText = '';
        draftMode = 'none';
        draftNotify = false;
        renderSheetBody('');
      });
    }

    $('sheetContent').querySelectorAll('[data-del-note]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const noteId = btn.dataset.delNote;
        const target = getNotesForDate(dateStr).find((x) => x.id === noteId);
        const preview = target && target.text
          ? (target.text.length > 70 ? target.text.slice(0, 70) + '…' : target.text)
          : 'Заметка будет удалена без возможности восстановления.';
        confirmDeleteAction({
          title: 'Удалить заметку?',
          message: preview,
          confirmLabel: 'Удалить',
          onConfirm: () => {
            if (editingNoteId === noteId) {
              editingNoteId = null;
              editingOrigText = '';
            }
            deleteDayNote(dateStr, noteId);
            renderSheetBody($('dayNoteInput') ? $('dayNoteInput').value : '');
            showToast('Удалено');
          }
        });
      });
    });

    $('sheetContent').querySelectorAll('[data-toggle-note-notify]').forEach((btn) => {
      btn.addEventListener('click', () => {
        toggleDayNoteNotify(dateStr, btn.dataset.toggleNoteNotify);
        renderSheetBody($('dayNoteInput') ? $('dayNoteInput').value : '');
        showToast('Обновлено');
      });
    });

    $('sheetContent').querySelectorAll('[data-note-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const curVal = $('dayNoteInput') ? $('dayNoteInput').value : '';
        draftMode = btn.dataset.noteMode;
        if (draftMode === 'morning') {
          draftStart = draftStart || '08:00';
          draftNotify = true;
        } else if (draftMode === 'range') {
          draftStart = draftStart || '09:00';
          draftEnd = draftEnd || '10:30';
          draftNotify = true;
        } else if (draftMode === 'allday') {
          draftNotify = true;
        } else {
          draftNotify = false;
        }
        renderSheetBody(curVal, true);
      });
    });

    const tsEl = $('noteTimeStart');
    if (tsEl) tsEl.addEventListener('change', (e) => { draftStart = e.target.value || '08:00'; });
    const teEl = $('noteTimeEnd');
    if (teEl) teEl.addEventListener('change', (e) => { draftEnd = e.target.value || '10:00'; });

    const notifyChip = $('noteNotifyToggleChip');
    if (notifyChip) {
      notifyChip.addEventListener('click', () => {
        const curVal = $('dayNoteInput') ? $('dayNoteInput').value : '';
        draftNotify = !draftNotify;
        if (draftNotify && draftMode === 'none') {
          draftMode = 'morning';
          draftStart = '08:00';
        }
        renderSheetBody(curVal, true);
      });
    }

    $('dayNoteForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const val = $('dayNoteInput').value.trim();
      if (!val) {
        showToast('Введите текст', 'error');
        return;
      }
      if (!checkDayNoteLimit()) {
        showToast(`Слишком длинный текст (макс. ${dayNoteMax} симв.)`, 'error');
        return;
      }
      const payload = {
        timeMode: draftMode,
        timeStart: draftMode === 'morning' || draftMode === 'range' ? draftStart : '',
        timeEnd: draftMode === 'range' ? draftEnd : '',
        notify: draftMode === 'allday' ? true : draftNotify
      };
      const res = editingNoteId
        ? updateDayNote(dateStr, editingNoteId, val, payload)
        : addDayNote(dateStr, val, payload);
      if (!res.ok) {
        showToast(res.error || 'Ошибка', 'error');
        return;
      }
      const wasEdit = !!editingNoteId;
      editingNoteId = null;
      editingOrigText = '';
      draftMode = 'none';
      draftNotify = false;
      renderSheetBody('');
      showToast(wasEdit ? 'Сохранено' : 'Добавлено', 'success');
    });
  }

  renderSheetBody('');
}
