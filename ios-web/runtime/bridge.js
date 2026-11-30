import {
  initStorage,
  getSync,
  setSync,
  touchMtime,
  appendLog,
  clearAccountData,
  normalizeGroupChoices
} from './storage.js';
import { applySyncPayload, importFromHash, importFromClipboard } from './ipc.js';

let remoteConfig = {
  appVersion: '02.09.08',
  proxyUrls: [],
  syncCooldownSec: 45,
  nightPause: { startHour: 23, endHour: 7 },
  shortcutName: 'Pulse AutoCheck',
  shortcutIcloudUrl: '',
  ipcPrefix: 'PULSE_SYNC_V1:',
  repos: ['Daniitl/bonch-autocheck', 'g1tm4estr0/bonch-autocheck']
};

let runtimeStatus = 'Готов к работе';
let authState = '';
let authError = '';
let scanningSemester = false;
let scanStatus = '';
let isCheckingUpdate = false;
let isSyncInFlight = false;
let lastFullSyncAt = 0;
let fgAutoCheckTimer = null;

function compareVersions(a, b) {
  const pa = String(a || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da !== db) return da - db;
  }
  return 0;
}

async function loadRemoteConfig() {
  try {
    const res = await fetch('./config.json', { cache: 'no-store' });
    if (res.ok) {
      const cfg = await res.json();
      remoteConfig = Object.assign({}, remoteConfig, cfg);
    }
  } catch (err) {
    appendLog('Используется локальный конфиг (офлайн)');
  }
}

async function checkDualRepoUpdates() {
  if (isCheckingUpdate) return;
  isCheckingUpdate = true;
  const repos = Array.isArray(remoteConfig.repos) && remoteConfig.repos.length
    ? remoteConfig.repos
    : ['Daniitl/bonch-autocheck', 'g1tm4estr0/bonch-autocheck'];
  const currentVersion = remoteConfig.appVersion || '02.09.08';

  let best = null;
  for (let i = 0; i < repos.length; i++) {
    const repo = repos[i];
    try {
      const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
        headers: { Accept: 'application/vnd.github+json' }
      });
      if (!res.ok) continue;
      const data = await res.json();
      const tag = String(data.tag_name || '').replace(/^v/i, '').trim();
      if (!tag) continue;
      if (!best || compareVersions(tag, best.latestVersion) > 0) {
        best = {
          hasUpdate: compareVersions(tag, currentVersion) > 0,
          currentVersion,
          latestVersion: tag,
          sourceRepo: repo,
          isFallback: i > 0,
          isTestRepo: i > 0,
          releaseNotes: data.body || '',
          releaseUrl: data.html_url || `https://github.com/${repo}/releases`,
          apkUrl: '',
          apkName: '',
          checkedAt: Date.now()
        };
      }
    } catch (e) {}
  }

  if (best) {
    setSync('updateInfo', best);
    appendLog(`Проверка обновлений: v${best.latestVersion} (${best.sourceRepo})`);
    triggerUiRefresh();
  }
  isCheckingUpdate = false;
}

function triggerUiRefresh() {
  if (typeof window.__pulseForceSync === 'function') {
    try { window.__pulseForceSync(); } catch (e) {}
  }
}

function getKnownMessageIds() {
  const cache = getSync('messageBodiesCache', {});
  return Object.keys(cache).slice(-120);
}

function getProxyPool() {
  const custom = String(getSync('customProxyUrl', '') || '').trim();
  const list = Array.isArray(remoteConfig.proxyUrls) ? remoteConfig.proxyUrls : [];
  const urls = [];
  if (custom) urls.push(custom);
  list.forEach((u) => {
    const clean = String(u || '').trim();
    if (clean && !clean.includes('ТВОЙ-WORKER') && !urls.includes(clean)) urls.push(clean);
  });
  return urls;
}

function getTodayDateStr() {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
}

function recordTodayCheckin(startTime, by = 'manual') {
  const todayStr = getTodayDateStr();
  const prev = getSync('todayCheckins', {});
  const next = {};
  // Оставляем только отметки за сегодня
  Object.keys(prev || {}).forEach((k) => {
    if (k.startsWith(`${todayStr}|`)) next[k] = prev[k];
  });
  const now = new Date();
  const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const key = `${todayStr}|${startTime}`;
  next[key] = { dateStr: todayStr, startTime, time: hm, by };
  setSync('todayCheckins', next);
}

async function callProxy(action, extra = {}) {
  const pool = getProxyPool();
  if (!pool.length) {
    throw new Error('Не указан URL прокси в config.json');
  }

  const session = getSync('session', { cookies: '', login: '', pass: '' });
  const payload = Object.assign({
    action,
    cookies: session.cookies || '',
    login: session.login || '',
    pass: session.pass || ''
  }, extra);

  let lastErr = null;
  for (let i = 0; i < pool.length; i++) {
    const url = pool[i];
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify(payload)
      });
      if (res.status === 429 || res.status === 503 || res.status >= 500) {
        lastErr = new Error(`Прокси #${i + 1} вернул HTTP ${res.status}`);
        appendLog(lastErr.message);
        continue;
      }
      const data = await res.json();
      if (data && typeof data.cookies === 'string' && data.cookies) {
        const curSess = getSync('session', { cookies: '', login: '', pass: '' });
        setSync('session', Object.assign({}, curSess, { cookies: data.cookies }));
      }
      return data;
    } catch (err) {
      lastErr = err;
      appendLog(`Сбой прокси #${i + 1}: ${err.message}`);
    }
  }
  throw lastErr || new Error('Все прокси недоступны');
}

async function runProxyLogin(email, pass) {
  authState = '';
  authError = '';
  runtimeStatus = 'Вход в lk.sut.ru…';
  triggerUiRefresh();
  try {
    const res = await callProxy('login', { login: email, pass, cookies: '' });
    if (!res || !res.ok) {
      authState = 'error';
      authError = (res && res.error) || 'Неверный логин или пароль от lk.sut.ru';
      runtimeStatus = 'Ошибка входа';
      appendLog(`Вход отклонён: ${authError}`);
      if (typeof window.onPulseLoginResult === 'function') {
        window.onPulseLoginResult(false, authError);
      }
      triggerUiRefresh();
      return;
    }
    setSync('session', { cookies: res.cookies || '', login: email, pass });
    applySyncPayload({
      profile: { loggedIn: true, email },
      html: res.html || {}
    });
    authState = 'ok';
    authError = '';
    runtimeStatus = 'Вход выполнен';
    appendLog('Успешный вход через прокси');
    if (typeof window.onPulseLoginResult === 'function') {
      window.onPulseLoginResult(true);
    }
    triggerUiRefresh();
    runProxySync('all', true);
  } catch (err) {
    authState = 'error';
    authError = err.message || 'Нет связи с прокси';
    runtimeStatus = 'Ошибка сети';
    appendLog(`Ошибка входа: ${authError}`);
    if (typeof window.onPulseLoginResult === 'function') {
      window.onPulseLoginResult(false, authError);
    }
    triggerUiRefresh();
  }
}

async function runProxySync(scope = 'all', force = false) {
  if (isSyncInFlight) return;
  const cooldownMs = (Number(remoteConfig.syncCooldownSec) || 45) * 1000;
  if (!force && scope === 'all' && Date.now() - lastFullSyncAt < cooldownMs) {
    appendLog('Пропуск частого syncAll (защита лимита)');
    return;
  }

  isSyncInFlight = true;
  const steps = scope === 'all' ? ['schedule', 'diary', 'messages'] : [scope];
  const stepLabels = {
    schedule: 'Загрузка расписания…',
    diary: 'Загрузка дневника…',
    messages: 'Загрузка сообщений и файлов…',
    teachers: 'Загрузка списка преподавателей…',
    post_checkin: 'Обновление дневника и сообщений…'
  };

  let hadAnySuccess = false;
  try {
    for (let s = 0; s < steps.length; s++) {
      const curScope = steps[s];
      scanningSemester = curScope === 'schedule' || scope === 'all';
      scanStatus = stepLabels[curScope] || 'Синхронизация…';
      runtimeStatus = scanStatus;
      triggerUiRefresh();

      const mtimes = getSync('mtimes', {});
      const teachers = getSync('messageTeachers', []);
      const teachersStale = !teachers.length || (Date.now() - (mtimes.teachersSyncedAt || 0) > 7 * 86400 * 1000);
      const prof = getSync('profile', {});
      const needProfile = !prof.fio || !prof.group;

      try {
        const res = await callProxy('sync', {
          scope: curScope,
          knownIds: getKnownMessageIds(),
          needTeachers: curScope === 'teachers' || (curScope === 'messages' && teachersStale),
          needProfile
        });

        if (res && res.debug) {
          const errs = Array.isArray(res.debug.errors) && res.debug.errors.length ? ` | err: ${res.debug.errors.join('; ')}` : '';
          appendLog(`sync(${curScope}) за ${res.debug.ms}мс${errs}`);
        }

        if (!res || !res.ok) {
          const msg = (res && res.error) || `Сбой ${curScope}`;
          setSync('serverWarning', msg);
          appendLog(`Сбой синхронизации (${curScope}): ${msg}`);
        } else {
          applySyncPayload({ html: res.html || {}, serverWarning: '' });
          hadAnySuccess = true;
          triggerUiRefresh();
        }
      } catch (stepErr) {
        appendLog(`Ошибка sync (${curScope}): ${stepErr.message}`);
      }

      if (s < steps.length - 1) {
        await new Promise((r) => setTimeout(r, 150));
      }
    }

    if (hadAnySuccess) {
      if (scope === 'all') lastFullSyncAt = Date.now();
      runtimeStatus = 'Синхронизировано с ЛК';
    } else {
      runtimeStatus = 'Ошибка синхронизации';
    }
  } finally {
    isSyncInFlight = false;
    scanningSemester = false;
    scanStatus = '';
    triggerUiRefresh();
  }
}

async function runProxyCheckin(raspId, weekId, start, subject, by = 'manual') {
  if (!raspId) return;
  runtimeStatus = `Отметка: ${subject || 'пара'}…`;
  triggerUiRefresh();
  try {
    const res = await callProxy('checkin', { raspId, weekId });
    if (res && res.ok) {
      if (start) recordTodayCheckin(start, by);
      applySyncPayload({ html: res.html || {}, serverWarning: '' });
      runtimeStatus = `Отмечено: ${subject || 'пара'}`;
      appendLog(`Успешная отметка (${by}): ${subject || raspId}`);
      triggerUiRefresh();
      // 02.09.08: автодогрузка дневника и сообщений после отметки
      runProxySync('post_checkin', true);
    } else {
      const errMsg = (res && res.error) || 'Не удалось отметиться';
      runtimeStatus = errMsg;
      appendLog(`Ошибка отметки: ${errMsg}`);
      triggerUiRefresh();
    }
  } catch (err) {
    runtimeStatus = 'Ошибка связи при отметке';
    appendLog(`Сбой отметки: ${err.message}`);
    triggerUiRefresh();
  }
}

async function runProxySendMsg(params) {
  runtimeStatus = 'Отправка сообщения…';
  triggerUiRefresh();
  try {
    const res = await callProxy('send_msg', params);
    if (res && res.ok) {
      runtimeStatus = 'Сообщение отправлено';
      appendLog('Сообщение отправлено в ЛК');
      triggerUiRefresh();
      runProxySync('messages', true);
    } else {
      runtimeStatus = (res && res.error) || 'Не удалось отправить сообщение';
      appendLog(`Ошибка отправки сообщения: ${runtimeStatus}`);
      triggerUiRefresh();
    }
  } catch (err) {
    runtimeStatus = 'Ошибка сети при отправке';
    appendLog(`Сбой отправки сообщения: ${err.message}`);
    triggerUiRefresh();
  }
}

function scheduleForegroundAutoCheck() {
  if (fgAutoCheckTimer) {
    clearTimeout(fgAutoCheckTimer);
    fgAutoCheckTimer = null;
  }
  const cfg = getSync('config', {});
  if (!cfg.daemonEnabled) return;
  const intervalMin = Math.max(0.25, Number(cfg.interval) || 1);
  fgAutoCheckTimer = setTimeout(async () => {
    const curCfg = getSync('config', {});
    if (!curCfg.daemonEnabled) return;

    const now = new Date();
    const hour = now.getHours();
    const np = remoteConfig.nightPause || { startHour: 23, endHour: 7 };
    const isNight = hour >= np.startHour || hour < np.endHour;

    if (!document.hidden && !isNight && getSync('profile', {}).loggedIn) {
      const todayStr = getTodayDateStr();
      const days = getSync('semesterDays', []);
      const today = Array.isArray(days) ? days.find((d) => d.dateStr === todayStr) : null;
      const nowMins = now.getHours() * 60 + now.getMinutes();
      const rules = getSync('smartRules', {});

      const activeLesson = today && Array.isArray(today.lessons)
        ? today.lessons.find((l) => {
            if (l.checked) return false;
            const ruleKey = `${l.subjectTitle}||${l.lessonType}`;
            if (Object.prototype.hasOwnProperty.call(rules, ruleKey) && !rules[ruleKey]) return false;
            const sm = l.startTime ? parseInt(l.startTime.slice(0, 2), 10) * 60 + parseInt(l.startTime.slice(3, 5), 10) : -1;
            const em = l.endTime ? parseInt(l.endTime.slice(0, 2), 10) * 60 + parseInt(l.endTime.slice(3, 5), 10) : sm + 95;
            return sm >= 0 && nowMins >= sm - 2 && nowMins <= em;
          })
        : null;

      if (activeLesson) {
        if (activeLesson.raspId) {
          await runProxyCheckin(activeLesson.raspId, activeLesson.weekId, activeLesson.startTime, activeLesson.subjectTitle, 'auto');
        } else {
          await runProxySync('schedule', true);
        }
      }
    }
    scheduleForegroundAutoCheck();
  }, Math.round(intervalMin * 60 * 1000));
}

function buildBridgeObject() {
  return {
    __isIOS: true,
    __pending: false,

    getState() {
      const cfg = getSync('config', {});
      const mtimes = getSync('mtimes', {});
      const prof = getSync('profile', {});
      const days = getSync('semesterDays', []);
      const daysMtime = mtimes.days || 0;
      return JSON.stringify({
        daemonEnabled: !!cfg.daemonEnabled,
        status: runtimeStatus,
        scanningSemester,
        scanStatus,
        logs: getSync('logs', []),
        authState: authState || (prof.loggedIn ? 'ok' : ''),
        authError,
        profileMtime: mtimes.profile || 0,
        catMtime: mtimes.cat || 0,
        daysMtime,
        daysKey: `${daysMtime}_${Array.isArray(days) ? days.length : 0}`,
        messagesMtime: mtimes.messages || 0,
        filesMtime: mtimes.files || 0,
        diaryMtime: mtimes.diary || 0,
        teachersMtime: mtimes.teachers || 0,
        notesMtime: mtimes.notes || 0,
        subjectNotesMtime: mtimes.subjectNotes || 0,
        deadlinesMtime: mtimes.deadlines || 0,
        serverWarning: getSync('serverWarning', ''),
        groupChoices: getSync('groupChoices', {})
      });
    },

    getSavedConfig() {
      const cfg = getSync('config', {});
      return JSON.stringify({
        autoDelay: cfg.autoDelay || 'random',
        interval: cfg.interval || '1',
        autoUpdateHours: cfg.autoUpdateHours || '2',
        antiKick: typeof cfg.antiKick === 'boolean' ? cfg.antiKick : true,
        themeMode: cfg.themeMode || 'light'
      });
    },

    getSmartRules() {
      return JSON.stringify(getSync('smartRules', {}));
    },

    saveSmartRules(jsonStr) {
      try {
        setSync('smartRules', JSON.parse(jsonStr || '{}'));
        appendLog('Правила автоотметки сохранены локально');
      } catch (e) {}
    },

    getGroupChoices() {
      return JSON.stringify(getSync('groupChoices', {}));
    },

    saveGroupChoices(jsonStr) {
      try {
        const normalized = normalizeGroupChoices(JSON.parse(jsonStr || '{}'));
        setSync('groupChoices', normalized);
        touchMtime('days');
        appendLog('Выбор подгрупп и преподавателей сохранён');
        triggerUiRefresh();
      } catch (e) {}
    },

    getDayNotes() {
      return JSON.stringify(getSync('dayNotes', {}));
    },

    saveDayNotes(jsonStr) {
      try {
        const parsed = typeof jsonStr === 'string' ? JSON.parse(jsonStr || '{}') : (jsonStr || {});
        if (parsed && typeof parsed === 'object') {
          setSync('dayNotes', parsed);
          touchMtime('notes');
          appendLog('Заметки по дням сохранены');
        }
      } catch (e) {
        appendLog('Ошибка сохранения заметок: ' + e.message);
      }
    },

    getSubjectNotes() {
      return JSON.stringify(getSync('subjectNotes', {}));
    },

    saveSubjectNotes(jsonStr) {
      try {
        const parsed = typeof jsonStr === 'string' ? JSON.parse(jsonStr || '{}') : (jsonStr || {});
        if (parsed && typeof parsed === 'object') {
          setSync('subjectNotes', parsed);
          touchMtime('subjectNotes');
        }
      } catch (e) {}
    },

    getDeadlines() {
      return JSON.stringify(getSync('deadlines', []));
    },

    saveDeadlines(jsonStr) {
      try {
        const parsed = typeof jsonStr === 'string' ? JSON.parse(jsonStr || '[]') : (jsonStr || []);
        if (Array.isArray(parsed)) {
          setSync('deadlines', parsed);
          touchMtime('deadlines');
        }
      } catch (e) {}
    },

    getMessageTeachers() {
      return JSON.stringify(getSync('messageTeachers', []));
    },

    getProfile() {
      return JSON.stringify(getSync('profile', { loggedIn: false }));
    },

    getCachedSmartCatalog() {
      return JSON.stringify(getSync('catalog', []));
    },

    getCachedSemesterDays() {
      return JSON.stringify(getSync('semesterDays', []));
    },

    getCachedMessages() {
      return JSON.stringify(getSync('messages', []));
    },

    getCachedGroupFiles() {
      return JSON.stringify(getSync('groupFiles', []));
    },

    getCachedDiarySummary() {
      return JSON.stringify(getSync('diary', []));
    },

    getUpdateInfo() {
      const info = getSync('updateInfo', null);
      return info ? JSON.stringify(info) : '';
    },

    checkForUpdatesNow() {
      checkDualRepoUpdates();
    },

    downloadAndInstallUpdate(_apkUrl, _apkName, releaseUrl) {
      const target = remoteConfig.shortcutIcloudUrl || releaseUrl || './setup.html';
      window.open(target, '_blank', 'noopener,noreferrer');
      return true;
    },

    openExternalUrl(url) {
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
    },

    setAutoCheckEnabled(enabled) {
      const cfg = Object.assign({}, getSync('config', {}), { daemonEnabled: !!enabled });
      setSync('config', cfg);
      runtimeStatus = enabled ? 'Активно (в открытом приложении)' : 'Приостановлено';
      appendLog(`Автоотметка iOS: ${enabled ? 'ON' : 'OFF'}`);
      scheduleForegroundAutoCheck();
      triggerUiRefresh();
    },

    restartAutoCheck() {
      setSync('serverWarning', '');
      runtimeStatus = 'Повторная проверка…';
      appendLog('Сброс serverWarning и перезапуск проверки');
      triggerUiRefresh();
      runProxySync('schedule', true);
    },

    savePulseSettings(autoDelay, antiKick, themeMode) {
      const cfg = Object.assign({}, getSync('config', {}), {
        autoDelay: autoDelay || 'random',
        antiKick: !!antiKick,
        themeMode: themeMode || 'light'
      });
      setSync('config', cfg);
    },

    saveCheckInterval(val) {
      const cfg = Object.assign({}, getSync('config', {}), { interval: String(val || '1') });
      setSync('config', cfg);
      scheduleForegroundAutoCheck();
    },

    saveAutoUpdateHours(val) {
      const cfg = Object.assign({}, getSync('config', {}), { autoUpdateHours: String(val || '2') });
      setSync('config', cfg);
    },

    getCustomProxyUrl() {
      return String(getSync('customProxyUrl', '') || '');
    },

    setCustomProxyUrl(url) {
      setSync('customProxyUrl', String(url || '').trim());
      appendLog('Пользовательский URL прокси обновлён');
    },

    manualCheckIn(raspId, weekId, start, subject) {
      runProxyCheckin(raspId, weekId, start, subject, 'manual');
    },

    scanSemesterNow() {
      if (isSyncInFlight) return;
      isSyncInFlight = true;
      scanningSemester = true;
      runtimeStatus = 'Сканирование семестра…';
      const chunks = [[1, 6], [7, 12], [13, 18]];
      const allWeeks = [];

      (async () => {
        try {
          for (let i = 0; i < chunks.length; i++) {
            const [fromWeek, toWeek] = chunks[i];
            scanStatus = `Загрузка семестра: недели ${fromWeek}–${toWeek} из 18…`;
            triggerUiRefresh();
            const res = await callProxy('scan_semester', { fromWeek, toWeek });
            if (res && res.ok && Array.isArray(res.scheduleWeeks)) {
              allWeeks.push(...res.scheduleWeeks);
            } else if (res && res.error) {
              appendLog(`Чанк ${fromWeek}-${toWeek}: ${res.error}`);
            }
          }
          if (allWeeks.length) {
            applySyncPayload({ html: { scheduleWeeks: allWeeks }, serverWarning: '' });
            runtimeStatus = 'Семестр загружен';
          } else {
            const msg = 'Не удалось загрузить недели семестра';
            setSync('serverWarning', msg);
            runtimeStatus = msg;
          }
        } catch (err) {
          setSync('serverWarning', err.message || 'Ошибка сканирования');
          runtimeStatus = 'Ошибка сканирования';
          appendLog(`Ошибка scan_semester: ${err.message}`);
        } finally {
          isSyncInFlight = false;
          scanningSemester = false;
          scanStatus = '';
          triggerUiRefresh();
        }
      })();
    },

    syncAll() {
      runProxySync('all', false);
    },

    syncMessagesNow() {
      runProxySync('messages', true);
    },

    refreshMessageTeachers() {
      runProxySync('teachers', true);
    },

    checkDiaryNow() {
      runProxySync('diary', true);
    },

    markMessageRead(msgId) {
      const list = getSync('messages', []).slice();
      const idx = list.findIndex((m) => m.id === msgId);
      if (idx >= 0) {
        list[idx] = Object.assign({}, list[idx], { unread: false });
        setSync('messages', list);
        touchMtime('messages');
      }
    },

    toggleSenderMute(msgId) {
      const list = getSync('messages', []).slice();
      const idx = list.findIndex((m) => m.id === msgId);
      if (idx < 0) return false;
      const next = !list[idx].muted;
      list[idx] = Object.assign({}, list[idx], { muted: next });
      setSync('messages', list);
      touchMtime('messages');
      return next;
    },

    sendMessage(msgId, text) {
      runProxySendMsg({
        idinfo: String(msgId || '').replace(/^sender_/, ''),
        adresat: '',
        title: '',
        text: text || ''
      });
    },

    sendMessageWithFile(msgId, text, fileName) {
      appendLog(fileName ? `Отправка вложения (${fileName}) на iOS пока не поддерживается — отправляем текст` : 'Отправка ответа');
      runProxySendMsg({
        idinfo: String(msgId || '').replace(/^sender_/, ''),
        adresat: '',
        title: '',
        text: text || ''
      });
    },

    sendNewMessage(adresatId, title, text, fileName, _base64) {
      if (!adresatId || (!text && !title)) {
        appendLog('sendNewMessage: не указан получатель или текст');
        return false;
      }
      if (fileName) {
        appendLog(`Вложение "${fileName}" на iOS пока нужно прикрепить вручную в ЛК; отправляем текст письма`);
      }
      runProxySendMsg({
        idinfo: '0',
        adresat: String(adresatId),
        title: String(title || ''),
        text: String(text || '')
      });
      return true;
    },

    downloadGroupFile(url) {
      if (!url) return false;
      window.open(url, '_blank', 'noopener,noreferrer');
      return true;
    },

    loginAccount(email, pass) {
      if (!email || !pass) {
        return 'Введите логин и пароль от lk.sut.ru';
      }
      runProxyLogin(String(email).trim(), String(pass).trim());
      return true;
    },

    logoutAccount() {
      clearAccountData();
      authState = '';
      authError = '';
      runtimeStatus = 'Выход выполнен';
      appendLog('Локальный кэш и сессия iOS очищены');
      triggerUiRefresh();
    },

    testNotifNow() {
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification('Pulse', { body: 'Уведомления работают' });
      } else {
        appendLog('Системные пуши в Safari требуют разрешения Notification');
      }
    },

    async importFromClipboard() {
      const res = await importFromClipboard(remoteConfig.ipcPrefix);
      if (res.ok) {
        runtimeStatus = 'Синхронизировано с ЛК';
        triggerUiRefresh();
      }
      return res;
    },

    getIosMeta() {
      const mtimes = getSync('mtimes', {});
      const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
      return JSON.stringify({
        lastSyncAt: mtimes.lastSyncAt || 0,
        shortcutName: remoteConfig.shortcutName,
        shortcutIcloudUrl: remoteConfig.shortcutIcloudUrl,
        isStandalone
      });
    }
  };
}

// Регистрируем iOS-мост синхронно (заменяем __pending-заглушку из deploy-ios.yml, не трогаем нативный AndroidBridge)
if (typeof window.AndroidBridge === 'undefined' || window.AndroidBridge.__pending) {
  window.AndroidBridge = buildBridgeObject();
}

async function bootstrap() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./pwa/sw.js', { scope: './' }).catch(() => {});
  }

  await Promise.all([initStorage(), loadRemoteConfig()]);

  try {
    const hashRes = await importFromHash(remoteConfig.ipcPrefix);
    if (hashRes && hashRes.ok) {
      runtimeStatus = 'Синхронизировано с ЛК';
    }
  } catch (err) {
    appendLog(`Ошибка импорта #p=: ${err.message}`);
  }

  triggerUiRefresh();
  scheduleForegroundAutoCheck();
  checkDualRepoUpdates();
}

bootstrap();