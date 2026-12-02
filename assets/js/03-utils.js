'use strict';

/* Date/time parsers, HTML escaping, initials/avatar helpers, and clipboard utilities */

const LESSON_TYPE_REGISTRY = [
  { key: 'lecture',     label: 'Лекция',          isControl: false, order: 1 },
  { key: 'practice',    label: 'Практика',        isControl: false, order: 2 },
  { key: 'lab',         label: 'Лаба',            isControl: false, order: 3 },
  { key: 'consult',     label: 'Консультация',    isControl: true,  order: 4 },
  { key: 'diff-credit', label: 'Зачёт с оценкой', isControl: true,  order: 5 },
  { key: 'credit',      label: 'Зачёт',           isControl: true,  order: 6 },
  { key: 'exam',        label: 'Экзамен',         isControl: true,  order: 7 }
];

const LESSON_TYPE_BY_KEY = LESSON_TYPE_REGISTRY.reduce((acc, item) => {
  acc[item.key] = item;
  return acc;
}, {});

function normalizeSubjectName(name) {
  return String(name || '').trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
}

function getLessonTypeMeta(lessonOrType) {
  if (lessonOrType && typeof lessonOrType === 'object') {
    if (lessonOrType.typeKey && LESSON_TYPE_BY_KEY[lessonOrType.typeKey]) {
      return LESSON_TYPE_BY_KEY[lessonOrType.typeKey];
    }
    return getLessonTypeMeta(lessonOrType.type || lessonOrType.lessonType || '');
  }
  const norm = normalizeSubjectName(lessonOrType);
  if (!norm) return LESSON_TYPE_BY_KEY.practice;
  if (LESSON_TYPE_BY_KEY[norm]) return LESSON_TYPE_BY_KEY[norm];
  if (norm.includes('консультац') || norm.includes('consult')) return LESSON_TYPE_BY_KEY.consult;
  if (norm.includes('зачет с оценк') || norm.includes('дифференцирован') || norm.includes('differentiated')) return LESSON_TYPE_BY_KEY['diff-credit'];
  if (norm.includes('экзамен') || /\bexam(ination)?\b/.test(norm)) return LESSON_TYPE_BY_KEY.exam;
  if (norm.includes('зачет') || /\bcredit\b/.test(norm)) return LESSON_TYPE_BY_KEY.credit;
  if (norm.includes('лаб') || norm.includes('laboratory') || /\blab\b/.test(norm)) return LESSON_TYPE_BY_KEY.lab;
  if (norm.includes('лекц') || norm.includes('lecture')) return LESSON_TYPE_BY_KEY.lecture;
  return LESSON_TYPE_BY_KEY.practice;
}

function getTypeKey(lessonOrType) {
  return getLessonTypeMeta(lessonOrType).key;
}

function isControlLesson(lessonOrType) {
  if (lessonOrType && typeof lessonOrType === 'object' && typeof lessonOrType.isControl === 'boolean') {
    return lessonOrType.isControl;
  }
  return !!getLessonTypeMeta(lessonOrType).isControl;
}

function getLessonTypeOrder(lessonOrType) {
  return getLessonTypeMeta(lessonOrType).order || 99;
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function parseHmToMins(hm) {
  if (!hm) return -1;
  const m = String(hm).match(/(\d{1,2})[:.](\d{2})/);
  if (!m) return -1;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

function parseDateStrToMidnight(dateStr) {
  if (!dateStr) return null;
  const parts = String(dateStr).split('.');
  if (parts.length < 3) return null;
  const dd = parseInt(parts[0], 10);
  const mm = parseInt(parts[1], 10);
  const yyyy = parseInt(parts[2], 10);
  if (Number.isNaN(dd) || Number.isNaN(mm) || Number.isNaN(yyyy)) return null;
  return new Date(yyyy, mm - 1, dd, 0, 0, 0, 0);
}

function isDatePast(dateStr) {
  const d = parseDateStrToMidnight(dateStr);
  if (!d) return false;
  const now = new Date();
  const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  return d.getTime() < todayMid.getTime();
}

function isLessonPast(dateStr, start, end) {
  const d = parseDateStrToMidnight(dateStr);
  if (!d) return false;
  const now = new Date();
  const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  if (d.getTime() < todayMid.getTime()) return true;
  if (d.getTime() > todayMid.getTime()) return false;
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const sM = parseHmToMins(start);
  const eM = parseHmToMins(end) > 0 ? parseHmToMins(end) : (sM >= 0 ? sM + 95 : -1);
  return eM > 0 && nowMins > eM;
}

function pluralDaysRu(n) {
  const abs = Math.abs(Number(n) || 0);
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 14) return 'дней';
  if (mod10 === 1) return 'день';
  if (mod10 >= 2 && mod10 <= 4) return 'дня';
  return 'дней';
}

function getControlDaysCountdown(dateStr) {
  const d = parseDateStrToMidnight(dateStr);
  if (!d) return { diffDays: 999, label: '' };
  const now = new Date();
  const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const diffDays = Math.round((d.getTime() - todayMid.getTime()) / 86400000);
  if (diffDays < 0) return { diffDays, label: 'Прошло' };
  if (diffDays === 0) return { diffDays: 0, label: 'Сегодня' };
  if (diffDays === 1) return { diffDays: 1, label: 'Завтра' };
  return { diffDays, label: `Через ${diffDays} ${pluralDaysRu(diffDays)}` };
}

function getUpcomingControlEvents(maxDaysAhead) {
  const flat = typeof getAllDaysFlat === 'function' ? getAllDaysFlat() : [];
  if (!flat.length) return [];
  const items = [];
  flat.forEach((day, dayIdx) => {
    const dt = parseDateStrToMidnight(day.dateStr);
    if (!dt) return;
    const countdown = getControlDaysCountdown(day.dateStr);
    if (countdown.diffDays < 0) return;
    if (typeof maxDaysAhead === 'number' && countdown.diffDays > maxDaysAhead) return;
    (day.lessons || []).forEach((l) => {
      if (!isControlLesson(l)) return;
      if (isLessonPast(day.dateStr, l.start, l.end)) return;
      items.push({
        dayIdx,
        day,
        lesson: l,
        typeKey: getTypeKey(l),
        countdown,
        sortTs: dt.getTime() + Math.max(0, parseHmToMins(l.start)) * 60000
      });
    });
  });
  items.sort((a, b) => a.sortTs - b.sortTs);
  return items;
}

function getRealInitials(name) {
  const raw = String(name || '').trim();
  if (!raw) return '';
  const lower = raw.toLowerCase();
  if (lower.includes('студент') || lower.includes('спбгут') || lower === 'пользователь' || lower === 'лк') {
    return '';
  }
  const words = raw.split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  return words.slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}

function getProfileAvatarHtml(acc) {
  if (!acc || !acc.loggedIn) {
    return `<div class="avatar is-guest" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg></div>`;
  }
  const realInit = getRealInitials(acc.name);
  if (realInit) {
    return `<div class="avatar is-profile">${escapeHtml(realInit)}</div>`;
  }
  return `<div class="avatar is-profile" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg></div>`;
}

function formatTodayHeader() {
  const now = new Date();
  const wd = WEEKDAYS_SHORT[now.getDay()];
  const d = now.getDate();
  const mon = MONTHS_GEN[now.getMonth()];
  const wk = currentWeekNum > 0 ? ` · ${currentWeekNum} нед.` : '';
  const el = $('todaySubtitle');
  if (el) el.textContent = `${wd}, ${d} ${mon}${wk}`;
}

function renderCreditsRowsHtml() {
  return DEVELOPERS.map((dev) => `
    <a class="dev-credit-row" href="${escapeHtml(dev.githubUrl)}" target="_blank" rel="noopener noreferrer">
      <div class="dev-credit-left">
        <div class="dev-avatar">${escapeHtml(dev.initials)}</div>
        <div style="min-width:0;">
          <div class="row-title" style="font-weight:600;">${escapeHtml(dev.name)}</div>
          <div class="row-sub">${escapeHtml(dev.role)}</div>
          ${dev.extra ? `<div class="row-sub">${escapeHtml(dev.extra)}</div>` : ''}
        </div>
      </div>
      <span class="gh-pill">
        ${GITHUB_ICON_SVG}
        <span>${escapeHtml(dev.githubHandle)}</span>
      </span>
    </a>
  `).join('');
}

function copyTextSafe(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => {
      showToast('Скопировано в буфер', 'success');
    }).catch(() => fallbackCopy(text));
  } else {
    fallbackCopy(text);
  }
}

function fallbackCopy(text) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    showToast('Скопировано в буфер', 'success');
  } catch (e) {
    showToast('Не удалось скопировать', 'error');
  }
}
