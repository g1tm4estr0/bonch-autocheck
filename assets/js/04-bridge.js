'use strict';

/* AndroidBridge / iOS bridge adapters, subgroup filtering, semester parsing, and syncFromAndroid */

/* ===== ANDROID BRIDGE ADAPTERS (100% BACKEND-DRIVEN) ===== */
function applySmartRulesFromBridge(rawRules) {
  const obj = safeParse(rawRules, {});
  const map = {};
  Object.keys(obj).forEach((k) => {
    const parts = k.split('||');
    if (parts.length === 2) {
      if (!map[parts[0]]) map[parts[0]] = {};
      map[parts[0]][parts[1]] = !!obj[k];
    }
  });
  state.subjectRules = map;
}

function pushSmartRulesToBridge() {
  if (!HAS_BRIDGE) return;
  const flat = {};
  Object.keys(state.subjectRules).forEach((subj) => {
    const types = state.subjectRules[subj] || {};
    Object.keys(types).forEach((t) => {
      flat[`${subj}||${t}`] = !!types[t];
    });
  });
  try {
    window.AndroidBridge.saveSmartRules(JSON.stringify(flat));
  } catch (e) {}
}

function applyCatalogFromBridge(rawCatalog) {
  const arr = safeParse(rawCatalog, []);
  if (!Array.isArray(arr)) {
    SUBJECT_CATALOG = [];
    return;
  }
  SUBJECT_CATALOG = arr.map((item) => {
    let types = Array.isArray(item.types)
      ? item.types.map((t) => String(t || '').trim()).filter(Boolean)
      : [];
    if (!types.length) {
      if (item.lecCount > 0) types.push('Лекция');
      if (item.pracCount > 0) types.push('Практика');
      if (item.labCount > 0) types.push('Лаба');
    }
    if (!types.length) types.push('Лекция', 'Практика');
    types = Array.from(new Set(types)).sort((a, b) => getLessonTypeOrder(a) - getLessonTypeOrder(b));
    return { name: item.subject || 'Предмет', types };
  });
}

function matchesChoiceTokenJs(chosenToken, sNorm, tNorm, rNorm) {
  const parts = String(chosenToken || '').split('||');
  if (parts.length >= 3) {
    const cSubj = parts[0].trim();
    const cTeach = parts[1].trim();
    const cRoom = parts[2].trim();
    if (cSubj && sNorm && cSubj.toLowerCase() !== sNorm.toLowerCase()) return false;
    if (cTeach && tNorm) {
      const cLower = cTeach.toLowerCase();
      const tList = tNorm.toLowerCase().split(',').map(x => x.trim()).filter(Boolean);
      if (tNorm.toLowerCase() !== cLower && !tList.includes(cLower)) return false;
    }
    if (!cTeach && cRoom && rNorm && cRoom.toLowerCase() !== rNorm.toLowerCase()) return false;
    return true;
  }
  const cTeach = (parts[0] || '').trim().toLowerCase();
  const cRoom = (parts[1] || '').trim().toLowerCase();
  if (cTeach && tNorm) {
    return tNorm.toLowerCase().split(',').some((p) => p.trim() === cTeach);
  }
  if (cRoom && rNorm) return cRoom === rNorm.toLowerCase();
  return true;
}

function pluralPairs(n) {
  const abs = Math.abs(Number(n) || 0);
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 14) return `${abs} пар`;
  if (mod10 === 1) return `${abs} пара`;
  if (mod10 >= 2 && mod10 <= 4) return `${abs} пары`;
  return `${abs} пар`;
}

function resolveFullTeacherName(shortName) {
  const raw = String(shortName || '').trim();
  if (!raw || raw === 'Преподаватель не указан') return raw;
  const teachers = Array.isArray(state.messageTeachers) ? state.messageTeachers : [];
  if (!teachers.length) return raw;

  const norm = raw.toLowerCase().replace(/ё/g, 'е');
  const parts = norm.split(/[\s.,]+/).filter(Boolean);
  const surname = parts[0] || '';
  if (surname.length < 2) return raw;
  const i1 = parts[1] ? parts[1][0] : '';
  const i2 = parts[2] ? parts[2][0] : '';

  const match = teachers.find((t) => {
    const tn = String(t.name || '').toLowerCase().replace(/ё/g, 'е');
    const tp = tn.split(/[\s.,]+/).filter(Boolean);
    if (!tp.length || tp[0] !== surname) return false;
    if (i1 && tp[1] && tp[1][0] !== i1) return false;
    if (i2 && tp[2] && tp[2][0] !== i2) return false;
    return true;
  });
  return match && match.name ? match.name : raw;
}

function matchesChoiceValueJs(val, sNorm, tNorm, rNorm) {
  if (val == null || val === 'ALL' || val === '') return true;
  if (Array.isArray(val)) {
    if (!val.length) return true;
    return val.some((tok) => tok === 'ALL' || matchesChoiceTokenJs(tok, sNorm, tNorm, rNorm));
  }
  const s = String(val).trim();
  if (!s || s === 'ALL') return true;
  return matchesChoiceTokenJs(s, sNorm, tNorm, rNorm);
}

function isLessonAllowedByGroupChoices(dowIdx, startTime, subject, teacher, room) {
  const choices = state.groupChoices || {};
  const sNorm = String(subject || '').trim();
  const tNorm = String(teacher || '').trim();
  const rNorm = String(room || '').trim();

  if (dowIdx >= 0 && startTime) {
    const slotKey = `SLOT||${dowIdx}||${startTime}`;
    if (Object.prototype.hasOwnProperty.call(choices, slotKey)) {
      if (!matchesChoiceValueJs(choices[slotKey], sNorm, tNorm, rNorm)) return false;
    }
  }
  if (sNorm && Object.prototype.hasOwnProperty.call(choices, sNorm)) {
    if (!matchesChoiceValueJs(choices[sNorm], sNorm, tNorm, rNorm)) return false;
  }
  return true;
}

function detectSubgroupConflicts(daysArr) {
  if (!Array.isArray(daysArr) || !daysArr.length) return [];
  // Собираем ТОЛЬКО те предметы и тех преподавателей, чьи пары реально пересекаются по времени в один день
  const overlapBySubj = {}; // subjLower -> { title, variants: { teacherLower -> { teacher, room, count } } }

  daysArr.forEach((d) => {
    const lessons = Array.isArray(d.lessons) ? d.lessons : [];
    // Разворачиваем на случай склеенных через запятую преподавателей и группируем по предмету в рамках дня
    const bySubj = {};
    lessons.forEach((l) => {
      const subj = String(l.subjectTitle || '').trim();
      const rawTeach = String(l.teacher || '').trim();
      const sMin = parseHmToMins(l.startTime);
      const eMin = parseHmToMins(l.endTime) > 0 ? parseHmToMins(l.endTime) : (sMin >= 0 ? sMin + 95 : -1);
      if (!subj || sMin < 0 || !rawTeach || rawTeach === 'Преподаватель не указан') return;
      const subjLow = subj.toLowerCase();
      if (!bySubj[subjLow]) bySubj[subjLow] = { title: subj, items: [] };
      rawTeach.split(',').forEach((tPart) => {
        const tClean = tPart.trim();
        if (!tClean) return;
        bySubj[subjLow].items.push({ teacher: tClean, room: String(l.room || '').trim(), sMin, eMin });
      });
    });

    Object.keys(bySubj).forEach((subjLow) => {
      const items = bySubj[subjLow].items;
      if (items.length < 2) return;
      // Проверяем попарное пересечение по времени в этот день
      const overlappedInDay = new Set();
      for (let i = 0; i < items.length; i++) {
        for (let j = i + 1; j < items.length; j++) {
          const a = items[i], b = items[j];
          if (a.teacher.toLowerCase() === b.teacher.toLowerCase()) continue;
          if (a.sMin < b.eMin && b.sMin < a.eMin) {
            overlappedInDay.add(i);
            overlappedInDay.add(j);
          }
        }
      }
      if (!overlappedInDay.size) return;
      if (!overlapBySubj[subjLow]) {
        overlapBySubj[subjLow] = { title: bySubj[subjLow].title, variants: {} };
      }
      overlappedInDay.forEach((idx) => {
        const it = items[idx];
        const tk = it.teacher.toLowerCase();
        if (!overlapBySubj[subjLow].variants[tk]) {
          overlapBySubj[subjLow].variants[tk] = { teacher: it.teacher, room: it.room, count: 0 };
        }
        overlapBySubj[subjLow].variants[tk].count += 1;
        if (!overlapBySubj[subjLow].variants[tk].room && it.room) {
          overlapBySubj[subjLow].variants[tk].room = it.room;
        }
      });
    });
  });

  const conflicts = [];
  Object.values(overlapBySubj).forEach((entry) => {
    const variants = Object.values(entry.variants).sort((a, b) => b.count - a.count);
    if (variants.length < 2) return;
    conflicts.push({
      key: entry.title,
      title: entry.title,
      subtitle: `Наслаиваются в одно время: ${variants.length} преп.`,
      options: variants.map((v) => ({
        token: `${v.teacher}||${v.room || ''}`,
        label: v.teacher,
        sublabel: v.room ? `ауд. ${v.room} · ${pluralPairs(v.count)}` : pluralPairs(v.count)
      }))
    });
  });
  return conflicts;
}

function getLessonOrderKey(dateStr, start, subject, type) {
  return `${dateStr}||${start}||${String(subject || '').trim().toLowerCase()}||${String(type || '').trim().toLowerCase()}`;
}

function rebuildLessonOrderMap() {
  const flat = getAllDaysFlat();
  const totals = {};
  flat.forEach((day) => {
    (day.lessons || []).forEach((l) => {
      const k = `${String(l.subject || '').trim().toLowerCase()}||${String(l.type || '').trim().toLowerCase()}`;
      totals[k] = (totals[k] || 0) + 1;
    });
  });

  const running = {};
  const map = {};
  flat.forEach((day) => {
    (day.lessons || []).forEach((l) => {
      const typeKey = `${String(l.subject || '').trim().toLowerCase()}||${String(l.type || '').trim().toLowerCase()}`;
      running[typeKey] = (running[typeKey] || 0) + 1;
      const num = running[typeKey];
      const total = totals[typeKey] || num;
      const fullKey = getLessonOrderKey(day.dateStr, l.start, l.subject, l.type);
      map[fullKey] = { num, total, isLast: total > 1 && num === total };
    });
  });
  lessonOrderMap = map;
}

function getLessonOrderBadgeHtml(dateStr, start, subject, type) {
  const info = lessonOrderMap[getLessonOrderKey(dateStr, start, subject, type)];
  if (!info || info.total <= 1) return '';
  if (info.isLast) {
    return `<span class="badge warn tabular" title="Последняя пара этого типа в семестре">Последняя · ${info.num}/${info.total}</span>`;
  }
  return `<span class="badge tabular" style="opacity:0.82;">${info.num}/${info.total}</span>`;
}

function applySemesterDaysFromBridge(rawDays) {
  const arr = safeParse(rawDays, []);
  rawSemesterDays = Array.isArray(arr) ? arr : [];
  if (!rawSemesterDays.length) {
    state.semesterWeeks = {};
    state.todayClasses = [];
    lessonOrderMap = {};
    currentWeekNum = 0;
    formatTodayHeader();
    return;
  }

  const now = new Date();
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const todayStr = `${String(now.getDate()).padStart(2, '0')}.${String(now.getMonth() + 1).padStart(2, '0')}.${now.getFullYear()}`;
  const weeks = {};
  let todayLessons = [];
  let foundTodayWeek = 0;

  rawSemesterDays.forEach((d, dayIdx) => {
    const wNum = d.weekNum && d.weekNum > 0 ? d.weekNum : 1;
    if (!weeks[wNum]) weeks[wNum] = [];

    const dateStr = d.dateStr || '';
    const dParts = dateStr.split('.');
    const numStr = dParts.length >= 1 && dParts[0] ? String(parseInt(dParts[0], 10)) : String(dayIdx + 1);
    const monthIdx = dParts.length >= 2 ? parseInt(dParts[1], 10) - 1 : now.getMonth();
    const monthName = MONTHS_NOM[monthIdx] || '';
    const dowIdx = typeof d.dowIdx === 'number' && d.dowIdx >= 0 && d.dowIdx < 6 ? d.dowIdx : (dayIdx % 6);
    const isToday = dateStr === todayStr;
    if (isToday) foundTodayWeek = wNum;

    const rawDayLessons = Array.isArray(d.lessons) ? d.lessons : [];
    const parseMin = (t) => {
      const m = String(t || '').match(/(\d{1,2}):(\d{2})/);
      return m ? (parseInt(m[1], 10) * 60 + parseInt(m[2], 10)) : -1;
    };
    const lessons = rawDayLessons
      .filter((l, lIdx) => {
        const sA = parseMin(l.startTime);
        const eA = parseMin(l.endTime) > sA ? parseMin(l.endTime) : (sA >= 0 ? sA + 95 : -1);
        const hasCompetitor = rawDayLessons.some((o, oIdx) => {
          if (oIdx === lIdx) return false;
          const sB = parseMin(o.startTime);
          const eB = parseMin(o.endTime) > sB ? parseMin(o.endTime) : (sB >= 0 ? sB + 95 : -1);
          if (sA >= 0 && sB >= 0) return sA < eB && sB < eA;
          return Boolean(l.startTime && o.startTime && l.startTime === o.startTime);
        });
        if (!hasCompetitor) return true;
        return isLessonAllowedByGroupChoices(dowIdx, l.startTime || '', l.subjectTitle || '', l.teacher || '', l.room || '');
      })
      .map((l, lIdx) => {
        const start = l.startTime || '09:00';
        const end = l.endTime || '';
        const subj = l.subjectTitle || 'Предмет';
        const type = l.lessonType || 'Практика';
        const room = l.room || '—';
        const teacher = l.teacher || 'Преподаватель не указан';
        const id = `les_${dateStr}_${start}_${lIdx}`;
        return {
          id,
          start,
          end,
          subject: subj,
          type,
          typeKey: l.typeKey || '',
          isControl: typeof l.isControl === 'boolean' ? l.isControl : null,
          room,
          teacher,
          raspId: l.raspId || '',
          weekId: l.weekId || '',
          waitingTeacher: !!l.waitingTeacher,
          checked: !!l.checked,
          checkTime: l.checkTime || '',
          checkedBy: l.checkedBy || ''
        };
      });

    weeks[wNum].push({
      num: numStr,
      weekday: WEEKDAYS_FULL[dowIdx] || d.shortDow || '',
      month: monthName,
      dateStr,
      isToday,
      lessons
    });

    if (isToday) {
      todayLessons = lessons.map((l) => {
        const sM = parseHmToMins(l.start);
        const eM = parseHmToMins(l.end) > 0 ? parseHmToMins(l.end) : (sM + 95);
        let status = 'upcoming';
        let isPast = false;
        if (l.checked) {
          status = 'checked';
          isPast = eM > 0 && nowMins > eM;
        } else if (sM >= 0 && nowMins >= sM - 10 && nowMins <= eM) {
          status = 'live';
        } else if (eM > 0 && nowMins > eM) {
          isPast = true;
        }
        return Object.assign({}, l, {
          status,
          isPast,
          checkedAt: l.checkTime || null
        });
      });
    }
  });

  state.semesterWeeks = weeks;
  state.todayClasses = todayLessons;
  rebuildLessonOrderMap();

  const targetIdx = getTodayGlobalIdx();
  const flatAfter = getAllDaysFlat();
  currentWeekNum = foundTodayWeek || (flatAfter[targetIdx] ? flatAfter[targetIdx].week : 0);
  if (lastTodayStamp !== todayStr) {
    lastTodayStamp = todayStr;
    state.activeGlobalDayIdx = targetIdx;
  }
  formatTodayHeader();
}

function maybePromptSubgroups() {
  if (state.scanningSemester || state.subgroupsPrompted) return;
  if ($('sheet').classList.contains('open') || $('onboardOverlay').classList.contains('open')) return;
  if (rawSemesterDays.length < 12) return;
  if (Object.keys(state.groupChoices || {}).length > 0) {
    state.subgroupsPrompted = true;
    saveState();
    return;
  }
  const conflicts = detectSubgroupConflicts(rawSemesterDays);
  if (conflicts.length > 0) {
    state.subgroupsPrompted = true;
    saveState();
    openSubgroupsSheet(true);
  }
}

function getSubgroupLabelKey(subject, teacher) {
  const s = String(subject || '').trim().toLowerCase().replace(/ё/g, 'е');
  const t = String(teacher || '').trim().toLowerCase().replace(/ё/g, 'е').split(/[\s.,]+/)[0] || '';
  if (!s || !t) return '';
  return `${s}||${t}`;
}

function getLessonSubgroupLabel(subject, teacher) {
  const map = state.subgroupLabels || {};
  const rawTeach = String(teacher || '').trim();
  if (!subject || !rawTeach) return '';
  const parts = rawTeach.split(',').map((p) => p.trim()).filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    const k = getSubgroupLabelKey(subject, parts[i]);
    if (k && map[k]) return String(map[k]).trim();
  }
  const direct = getSubgroupLabelKey(subject, rawTeach);
  return (direct && map[direct]) ? String(map[direct]).trim() : '';
}

function formatLessonTypePillText(type, subject, teacher) {
  const label = getLessonSubgroupLabel(subject, teacher);
  return label ? `${type} · ${label}` : type;
}

function openSubgroupsSheet(isAutoPrompt) {
  const conflicts = detectSubgroupConflicts(rawSemesterDays);
  if (!conflicts.length) {
    openSheet(`
      <div class="sheet-title">Подгруппы</div>
      <div class="sheet-sub">Пересечений преподавателей в расписании нет.</div>
      <button class="full-btn secondary" id="closeSubgroupsEmpty">Понятно</button>
    `);
    $('closeSubgroupsEmpty').addEventListener('click', closeSheet);
    return;
  }

  const draft = {};
  Object.keys(state.groupChoices || {}).forEach((k) => {
    const v = state.groupChoices[k];
    if (Array.isArray(v)) draft[k] = v.slice();
    else if (v && v !== 'ALL') draft[k] = [String(v)];
    else draft[k] = 'ALL';
  });
  const draftLabels = Object.assign({}, state.subgroupLabels || {});

  function renderSubgroupsContent() {
    const blocks = conflicts.map((c) => {
      const cur = draft[c.key] || 'ALL';
      const isAll = cur === 'ALL' || (Array.isArray(cur) && cur.length === 0);
      const selectedSet = new Set(Array.isArray(cur) ? cur : []);
      const optsHtml = c.options.map((o) => `
        <button type="button" class="toggle-chip ${!isAll && selectedSet.has(o.token) ? 'active' : ''}" data-sg-key="${escapeHtml(c.key)}" data-sg-val="${escapeHtml(o.token)}" style="height:auto;padding:7px 12px;border-radius:13px;text-align:left;">
          <span><strong>${escapeHtml(resolveFullTeacherName(o.label))}</strong><br/><span style="font-size:11px;opacity:0.75;">${escapeHtml(o.sublabel)}</span></span>
        </button>
      `).join('') + `
        <button type="button" class="toggle-chip ${isAll ? 'active' : ''}" data-sg-key="${escapeHtml(c.key)}" data-sg-val="ALL" style="height:36px;">Все</button>
      `;

      const labelOptions = isAll ? c.options : c.options.filter((o) => selectedSet.has(o.token));
      const labelsHtml = labelOptions.map((o) => {
        const lKey = getSubgroupLabelKey(c.title, o.label);
        const curLbl = draftLabels[lKey] || '';
        return `
          <div class="sg-label-row">
            <span class="sg-label-teacher">${escapeHtml(o.label)}</span>
            <input type="text" class="sg-label-input" data-sg-label-key="${escapeHtml(lKey)}" maxlength="24" placeholder="Подпись (напр. Лексика)" value="${escapeHtml(curLbl)}" autocomplete="off" />
          </div>
        `;
      }).join('');

      return `
        <div class="rule-card">
          <div class="rule-head" style="margin-bottom:8px;">
            <div class="rule-title">${escapeHtml(c.title)}</div>
          </div>
          <div class="rule-pills">${optsHtml}</div>
          ${labelsHtml ? `<div class="sg-labels-wrap">${labelsHtml}</div>` : ''}
        </div>
      `;
    }).join('');

    openSheet(`
      <div class="sheet-title" style="margin-bottom:12px;">${isAutoPrompt ? 'Подгруппы' : 'Подгруппы'}</div>
      ${blocks}
      <div style="display:flex;gap:8px;margin-top:8px;">
        <button type="button" class="full-btn secondary" id="cancelSubgroupsBtn" style="flex:1;">Позже</button>
        <button type="button" class="full-btn accent" id="saveSubgroupsBtn" style="flex:1.5;">Сохранить</button>
      </div>
      ${HAS_BRIDGE ? '<button type="button" class="link-btn" id="rescanSubgroupsBtn" style="width:100%;margin-top:8px;height:36px;font-size:12.5px;">Обновить семестр</button>' : ''}
    `);

    $('sheetContent').querySelectorAll('[data-sg-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.sgKey;
        const v = btn.dataset.sgVal;
        if (v === 'ALL') {
          draft[k] = 'ALL';
        } else {
          let arr = Array.isArray(draft[k]) ? draft[k].slice() : [];
          const idx = arr.indexOf(v);
          if (idx >= 0) arr.splice(idx, 1);
          else arr.push(v);
          draft[k] = arr.length ? arr : 'ALL';
        }
        renderSubgroupsContent();
      });
    });

    $('sheetContent').querySelectorAll('[data-sg-label-key]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const lk = inp.dataset.sgLabelKey;
        const val = inp.value.trim();
        if (val) draftLabels[lk] = val;
        else delete draftLabels[lk];
      });
    });

    $('cancelSubgroupsBtn').addEventListener('click', closeSheet);
    const rescanSg = $('rescanSubgroupsBtn');
    if (rescanSg) {
      rescanSg.addEventListener('click', () => {
        closeSheet();
        if (!requireBackendConnected()) return;
        window.AndroidBridge.scanSemesterNow('', '', '', '');
        showToast('Пересканирование семестра...');
      });
    }
    $('saveSubgroupsBtn').addEventListener('click', () => {
      state.groupChoices = Object.assign({}, draft);
      const cleanLabels = {};
      Object.keys(draftLabels).forEach((lk) => {
        const val = String(draftLabels[lk] || '').trim().slice(0, 24);
        if (val) cleanLabels[lk] = val;
      });
      state.subgroupLabels = cleanLabels;
      state.subgroupsPrompted = true;
      saveState();
      if (HAS_BRIDGE && window.AndroidBridge.saveGroupChoices) {
        try { window.AndroidBridge.saveGroupChoices(JSON.stringify(state.groupChoices)); } catch (e) {}
      }
      applySemesterDaysFromBridge(JSON.stringify(rawSemesterDays));
      renderToday();
      renderSchedule();
      renderSettings();
      closeSheet();
      showToast('Подгруппы сохранены', 'success');
    });
  }

  renderSubgroupsContent();
}

function bridgeRead(fnName, fallback) {
  if (!HAS_BRIDGE) return fallback;
  try {
    const fn = window.AndroidBridge && window.AndroidBridge[fnName];
    if (typeof fn !== 'function') return fallback;
    const res = fn.call(window.AndroidBridge);
    return res != null ? res : fallback;
  } catch (e) {
    return fallback;
  }
}

function syncFromAndroid(force) {
  if (!HAS_BRIDGE) return;
  const st = safeParse(bridgeRead('getState', '{}'), {});

  const prevActive = state.autoCheckEnabled;
  const prevStatus = state.daemonStatus;
  const prevScan = state.scanningSemester;
  const prevScanText = state.scanStatus;

  const prevWarn = state.serverWarning || '';
  state.autoCheckEnabled = !!st.daemonEnabled;
  state.daemonStatus = st.status || (state.autoCheckEnabled ? 'Активно' : 'Отключено');
  state.scanningSemester = !!st.scanningSemester;
  state.scanStatus = st.scanStatus || '';
  state.serverWarning = st.serverWarning || '';
  state.logs = Array.isArray(st.logs) ? st.logs : [];

  let needToday = force || prevActive !== state.autoCheckEnabled || prevStatus !== state.daemonStatus || prevScan !== state.scanningSemester || prevScanText !== state.scanStatus || prevWarn !== state.serverWarning;
  let needSchedule = force;
  let needMessages = force;
  let needDiary = force;
  let needSettings = force || prevActive !== state.autoCheckEnabled || prevScan !== state.scanningSemester;

  if (force) {
    const cfg = safeParse(bridgeRead('getSavedConfig', '{}'), {});
    if (cfg.autoDelay) state.autoDelay = cfg.autoDelay;
    if (cfg.interval != null && cfg.interval !== '') state.checkInterval = String(cfg.interval);
    if (cfg.autoUpdateHours != null && cfg.autoUpdateHours !== '') state.autoUpdateHours = String(cfg.autoUpdateHours);
    if (typeof cfg.antiKick === 'boolean') state.antiKick = cfg.antiKick;
    if (cfg.themeMode) state.themeMode = cfg.themeMode;
    applySmartRulesFromBridge(bridgeRead('getSmartRules', '{}'));
    const gc = safeParse(bridgeRead('getGroupChoices', '{}'), {});
    if (gc && typeof gc === 'object' && Object.keys(gc).length) {
      state.groupChoices = gc;
    }
    syncDayNotesFromBridge();
    syncSubjectNotesFromBridge();
    syncDeadlinesFromBridge();
  }

  if (force || st.profileMtime !== lastMtimes.profile) {
    lastMtimes.profile = st.profileMtime || 0;
    const prof = safeParse(bridgeRead('getProfile', '{}'), {});
    const resolvedName = prof.fio || prof.fullName || prof.name || '';
    state.account = {
      loggedIn: !!prof.loggedIn,
      name: resolvedName || (prof.loggedIn ? 'Аккаунт ЛК СПбГУТ' : ''),
      group: prof.group || '',
      email: prof.email || ''
    };
    needToday = true;
    needSettings = true;
  }

  if (loginAttempt.pending) {
    if (st.authState === 'ok' || state.account.loggedIn) {
      handleLoginResult(true);
    } else if (st.authState === 'error') {
      handleLoginResult(false, st.authError || 'Неверный логин или пароль от lk.sut.ru');
    }
  }

  if (st.msgSendReqId && typeof window.__pulseOnMsgSendStatus === 'function') {
    window.__pulseOnMsgSendStatus(st.msgSendReqId, st.msgSendStatus || '', st.msgSendError || '');
  }

  if (force || st.catMtime !== lastMtimes.cat) {
    lastMtimes.cat = st.catMtime || 0;
    try { applyCatalogFromBridge(bridgeRead('getCachedSmartCatalog', '[]')); } catch (e) {}
    needSettings = true;
  }

  const daysKey = String(st.daysKey || st.daysMtime || 0);
  if (force || daysKey !== lastMtimes.days) {
    lastMtimes.days = daysKey;
    try { applySemesterDaysFromBridge(bridgeRead('getCachedSemesterDays', '[]')); } catch (e) {}
    checkingIds.clear();
    needToday = true;
    needSchedule = true;
  }

  if (force || st.messagesMtime !== lastMtimes.messages) {
    lastMtimes.messages = st.messagesMtime || 0;
    const parsedMsgs = safeParse(bridgeRead('getCachedMessages', '[]'), []);
    state.messages = Array.isArray(parsedMsgs) ? parsedMsgs : [];
    needMessages = true;
  }

  if (force || st.filesMtime !== lastMtimes.files) {
    lastMtimes.files = st.filesMtime || 0;
    const parsedFiles = safeParse(bridgeRead('getCachedGroupFiles', '[]'), []);
    state.groupFiles = Array.isArray(parsedFiles) ? parsedFiles : [];
    needMessages = true;
  }

  if (force || st.diaryMtime !== lastMtimes.diary) {
    lastMtimes.diary = st.diaryMtime || 0;
    const parsedDiary = safeParse(bridgeRead('getCachedDiarySummary', '[]'), []);
    state.diary = Array.isArray(parsedDiary) ? parsedDiary : [];
    needDiary = true;
    needSchedule = true;
    needToday = true;
  }

  if (force || (st.teachersMtime != null && st.teachersMtime !== lastMtimes.teachers)) {
    lastMtimes.teachers = st.teachersMtime || 0;
    const parsedTeachers = safeParse(bridgeRead('getMessageTeachers', '[]'), []);
    if (Array.isArray(parsedTeachers)) state.messageTeachers = parsedTeachers;
  }

  if (!force && st.notesMtime != null && st.notesMtime !== lastMtimes.notes) {
    lastMtimes.notes = st.notesMtime || 0;
    syncDayNotesFromBridge();
    needToday = true;
    needSchedule = true;
  }

  if (!force && st.subjectNotesMtime != null && st.subjectNotesMtime !== lastMtimes.subjectNotes) {
    lastMtimes.subjectNotes = st.subjectNotesMtime || 0;
    syncSubjectNotesFromBridge();
    needDiary = true;
  }

  if (!force && st.deadlinesMtime != null && st.deadlinesMtime !== lastMtimes.deadlines) {
    lastMtimes.deadlines = st.deadlinesMtime || 0;
    syncDeadlinesFromBridge();
    needDiary = true;
  }

  const updRaw = bridgeRead('getUpdateInfo', '');
  if (updRaw) {
    const upd = safeParse(updRaw, null);
    const prevUpdKey = state.updateInfo ? `${state.updateInfo.hasUpdate}|${state.updateInfo.latestVersion}|${state.updateInfo.checkedAt}` : '';
    const nextUpdKey = upd ? `${upd.hasUpdate}|${upd.latestVersion}|${upd.checkedAt}` : '';
    if (upd && prevUpdKey !== nextUpdKey) {
      state.updateInfo = upd;
      needToday = true;
      needSettings = true;
    }
  }
  if (needToday) { try { renderToday(); } catch (e) {} }
  if (needSchedule) { try { renderSchedule(); } catch (e) {} }
  if (needMessages) { try { renderMessages(); } catch (e) {} }
  if (needDiary) { try { renderDiary(); } catch (e) {} }
  if (needSettings) { try { renderSettings(); } catch (e) {} }
  if (needSchedule && !state.scanningSemester) {
    setTimeout(maybePromptSubgroups, 450);
  }
}

window.__pulseForceSync = () => syncFromAndroid(true);

async function handleIosClipboardImport() {
  if (!IS_IOS_BRIDGE || typeof window.AndroidBridge.importFromClipboard !== 'function') return;
  const res = await window.AndroidBridge.importFromClipboard();
  if (res && res.ok) {
    showToast(`Обновлено: ${(res.updated || []).join(', ') || 'данные приняты'}`, 'success');
  } else {
    showToast((res && res.reason) || 'Нет новых данных в буфере', 'error');
  }
}

function getAllDaysFlat() {
  const weekNums = Object.keys(state.semesterWeeks).map(Number).sort((a, b) => a - b);
  const flat = [];
  weekNums.forEach((w) => {
    (state.semesterWeeks[w] || []).forEach((d, dayInWeek) => {
      flat.push(Object.assign({ week: w, dayInWeek }, d));
    });
  });
  return flat;
}

function getTodayDateStr() {
  const now = new Date();
  return `${String(now.getDate()).padStart(2, '0')}.${String(now.getMonth() + 1).padStart(2, '0')}.${now.getFullYear()}`;
}

function addDaysToDateStr(dateStr, deltaDays) {
  const d = parseDateStrToMidnight(dateStr);
  if (!d) return null;
  d.setDate(d.getDate() + deltaDays);
  return {
    dateStr: `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`,
    num: String(d.getDate())
  };
}

function getTodayGlobalIdx() {
  const flat = getAllDaysFlat();
  if (!flat.length) return 0;
  const exactIdx = flat.findIndex((d) => d.isToday);
  if (exactIdx >= 0) return exactIdx;

  const now = new Date();
  const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
  const nextIdx = flat.findIndex((d) => {
    const dt = parseDateStrToMidnight(d.dateStr);
    return dt && dt.getTime() >= todayMid;
  });
  return nextIdx >= 0 ? nextIdx : flat.length - 1;
}
