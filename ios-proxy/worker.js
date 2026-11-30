const LK_BASE = 'https://lk.sut.ru';
const ENDPOINTS = {
  login: `${LK_BASE}/cabinet/lib/autentificationok.php`,
  cabinet: `${LK_BASE}/cabinet/`,
  schedule: `${LK_BASE}/cabinet/project/cabinet/forms/raspisanie.php`,
  diary: `${LK_BASE}/cabinet/project/cabinet/forms/jurnal_dnevnik.php`,
  messagesIn: `${LK_BASE}/cabinet/project/cabinet/forms/message.php?type=in`,
  messagesOut: `${LK_BASE}/cabinet/project/cabinet/forms/message.php?type=out`,
  messageView: `${LK_BASE}/cabinet/project/cabinet/forms/sendto2.php`,
  messageCreate: `${LK_BASE}/cabinet/project/cabinet/forms/message_create_stud.php`,
  messageSend: `${LK_BASE}/cabinet/project/cabinet/forms/message.php`,
  groupFiles: `${LK_BASE}/cabinet/project/cabinet/forms/files_group_pr.php`
};

const ALLOWED_ORIGIN_RE = /^https:\/\/[a-z0-9-]+\.github\.io$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;

const LOGIN_REQUIRED_RE = /autentification|name=["']users["']/i;
const MAX_NEW_MSG_BODIES = 5;

function isAllowedOrigin(origin) {
  if (!origin) return true;
  return ALLOWED_ORIGIN_RE.test(origin);
}

function corsHeaders(origin) {
  const allow = origin && isAllowedOrigin(origin) ? origin : '*';
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}

function jsonResponse(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, corsHeaders(origin))
  });
}

function parseCookieString(str) {
  const jar = {};
  String(str || '').split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx <= 0) return;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) jar[k] = v;
  });
  return jar;
}

function serializeCookieJar(jar) {
  return Object.entries(jar)
    .filter(([k, v]) => k && v !== undefined && v !== null)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

function mergeSetCookies(jar, headers) {
  const list = typeof headers.getSetCookie === 'function'
    ? headers.getSetCookie()
    : (headers.get('set-cookie') ? [headers.get('set-cookie')] : []);
  for (const raw of list) {
    const firstPart = String(raw || '').split(';')[0];
    const idx = firstPart.indexOf('=');
    if (idx <= 0) continue;
    const k = firstPart.slice(0, idx).trim();
    const v = firstPart.slice(idx + 1).trim();
    if (k) jar[k] = v;
  }
}

async function decodeHtmlResponse(res) {
  const buf = await res.arrayBuffer();
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('1251')) {
    return new TextDecoder('windows-1251').decode(buf);
  }
  // Проверяем только первые 512 байт вместо двойного декодирования всей страницы
  const headProbe = new TextDecoder('latin1').decode(new Uint8Array(buf, 0, Math.min(512, buf.byteLength)));
  if (/charset\s*=\s*windows-1251/i.test(headProbe)) {
    return new TextDecoder('windows-1251').decode(buf);
  }
  return new TextDecoder('utf-8').decode(buf);
}

async function lkFetch(url, { method = 'GET', form = null, referer = ENDPOINTS.cabinet } = {}, jar = {}) {
  let currentUrl = url;
  let currentMethod = method;
  let currentBody = form ? new URLSearchParams(form).toString() : null;

  for (let hop = 0; hop < 5; hop++) {
    const headers = {
      'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'ru-RU,ru;q=0.9',
      'Referer': referer
    };
    const cookieHeader = serializeCookieJar(jar);
    if (cookieHeader) headers['Cookie'] = cookieHeader;
    if (currentBody !== null) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8';
    }

    const res = await fetch(currentUrl, {
      method: currentMethod,
      headers,
      body: currentBody,
      redirect: 'manual',
      signal: AbortSignal.timeout(8000)
    });

    mergeSetCookies(jar, res.headers);

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) return { status: res.status, text: '' };
      const nextUrl = new URL(loc, currentUrl).toString();
      if (!nextUrl.startsWith(LK_BASE)) {
        return { status: 403, text: '' };
      }
      currentUrl = nextUrl;
      currentMethod = 'GET';
      currentBody = null;
      continue;
    }

    const text = await decodeHtmlResponse(res);
    return { status: res.status, text };
  }

  return { status: 508, text: '' };
}

function stripHeavyTags(html) {
  return String(html || '');
}

async function safeLkFetch(url, opts, jar, label, errors) {
  try {
    return await lkFetch(url, opts, jar);
  } catch (err) {
    if (Array.isArray(errors)) errors.push(`${label}: ${err.message}`);
    return { status: 0, text: '' };
  }
}

async function performLogin(login, pass, jar) {
  await lkFetch(ENDPOINTS.login, {
    method: 'POST',
    form: { users: String(login || ''), parole: String(pass || '') },
    referer: `${LK_BASE}/cabinet/`
  }, jar);

  const check = await lkFetch(ENDPOINTS.schedule, { method: 'GET' }, jar);
  const stillLogin = !check.text || LOGIN_REQUIRED_RE.test(check.text);
  return { ok: !stillLogin, schedHtml: check.text };
}

async function ensureSession(body, jar) {
  // Cookie-First: сначала пробуем расписание с текущими куками
  const first = await lkFetch(ENDPOINTS.schedule, { method: 'GET' }, jar);
  const needLogin = !first.text || LOGIN_REQUIRED_RE.test(first.text);
  if (!needLogin) {
    return { ok: true, schedHtml: first.text, relogged: false };
  }
  if (!body.login || !body.pass) {
    return { ok: false, authRequired: true, schedHtml: '' };
  }
  const loginRes = await performLogin(body.login, body.pass, jar);
  return { ok: loginRes.ok, authRequired: !loginRes.ok, schedHtml: loginRes.schedHtml, relogged: true };
}

function extractMessageIds(html) {
  const ids = [];
  const seen = new Set();
  const re = /tr_(\d+)/g;
  let m;
  while ((m = re.exec(String(html || ''))) !== null) {
    if (!seen.has(m[1])) {
      seen.add(m[1]);
      ids.push(m[1]);
    }
  }
  return ids;
}

export default {
  async fetch(request) {
    const origin = request.headers.get('Origin') || '';

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    if (request.method === 'GET') {
      return jsonResponse({ ok: true, service: 'pulse-proxy' }, 200, origin);
    }

    if (request.method !== 'POST') {
      return jsonResponse({ ok: false, error: 'Method not allowed' }, 405, origin);
    }

    if (origin && !isAllowedOrigin(origin)) {
      return jsonResponse({ ok: false, error: `Origin not allowed: ${origin}` }, 403, origin);
    }

    let body;
    try {
      const rawText = await request.text();
      body = JSON.parse(rawText || '{}');
    } catch (e) {
      return jsonResponse({ ok: false, error: 'Invalid JSON' }, 400, origin);
    }

    const action = String(body.action || '');
    const jar = parseCookieString(body.cookies || '');

    try {
      // 1. Вход в ЛК
      if (action === 'login') {
        if (!body.login || !body.pass) {
          return jsonResponse({ ok: false, error: 'Не указан логин или пароль' }, 400, origin);
        }
        const loginRes = await performLogin(body.login, body.pass, jar);
        if (!loginRes.ok) {
          return jsonResponse({
            ok: false,
            authRequired: true,
            error: 'Неверный логин или пароль от lk.sut.ru'
          }, 200, origin);
        }
        const cabRes = await lkFetch(ENDPOINTS.cabinet, { method: 'GET' }, jar);
        return jsonResponse({
          ok: true,
          cookies: serializeCookieJar(jar),
          html: {
            cabinet: stripHeavyTags(cabRes.text),
            schedule: stripHeavyTags(loginRes.schedHtml)
          }
        }, 200, origin);
      }

      // 2. Проверка сессии для всех остальных действий
      const session = await ensureSession(body, jar);
      if (!session.ok) {
        return jsonResponse({
          ok: false,
          authRequired: true,
          error: 'Сессия истекла — войдите заново'
        }, 200, origin);
      }

      // 3. Ручная / автоотметка на паре
      if (action === 'checkin') {
        const raspId = String(body.raspId || '');
        const weekId = String(body.weekId || '');
        if (!raspId) {
          return jsonResponse({ ok: false, error: 'Не передан raspId' }, 400, origin);
        }
        const res = await lkFetch(ENDPOINTS.schedule, {
          method: 'POST',
          form: { open: '1', rasp: raspId, week: weekId },
          referer: ENDPOINTS.schedule
        }, jar);
        const refreshed = await lkFetch(ENDPOINTS.schedule, { method: 'GET' }, jar);
        return jsonResponse({
          ok: res.status >= 200 && res.status < 400,
          cookies: serializeCookieJar(jar),
          html: { schedule: stripHeavyTags(refreshed.text) }
        }, 200, origin);
      }

      // 4. Отправка сообщения / ответа
      if (action === 'send_msg') {
        const res = await lkFetch(ENDPOINTS.messageSend, {
          method: 'POST',
          form: {
            idinfo: String(body.idinfo || '0'),
            item: '0',
            title: String(body.title || ''),
            mes_otvet: String(body.text || ''),
            adresat: String(body.adresat || ''),
            saveotv: ''
          },
          referer: ENDPOINTS.messagesIn
        }, jar);
        return jsonResponse({
          ok: res.status >= 200 && res.status < 400,
          cookies: serializeCookieJar(jar)
        }, 200, origin);
      }

      // 5. Лёгкая синхронизация по scope с изоляцией ошибок и таймингами
      if (action === 'sync') {
        const t0 = Date.now();
        const errors = [];
        const scope = String(body.scope || 'all');
        const knownSet = new Set(Array.isArray(body.knownIds) ? body.knownIds.map(String) : []);
        const wantSchedule = scope === 'all' || scope === 'schedule';
        const wantDiary = scope === 'all' || scope === 'diary' || scope === 'post_checkin';
        const wantMessages = scope === 'all' || scope === 'messages' || scope === 'post_checkin';
        const wantTeachers = scope === 'teachers' || (scope === 'messages' && body.needTeachers);
        const wantFiles = scope === 'messages' || scope === 'files';
        const wantCabinet = (scope === 'all' || scope === 'schedule') && body.needProfile;

        const cabRes = wantCabinet ? await safeLkFetch(ENDPOINTS.cabinet, { method: 'GET' }, jar, 'cabinet', errors) : { text: '' };
        const diaryRes = wantDiary ? await safeLkFetch(ENDPOINTS.diary, { method: 'GET' }, jar, 'diary', errors) : { text: '' };
        const msgInRes = wantMessages ? await safeLkFetch(ENDPOINTS.messagesIn, { method: 'GET' }, jar, 'messagesIn', errors) : { text: '' };
        const msgOutRes = wantMessages ? await safeLkFetch(ENDPOINTS.messagesOut, { method: 'GET' }, jar, 'messagesOut', errors) : { text: '' };
        const teachersRes = wantTeachers ? await safeLkFetch(ENDPOINTS.messageCreate, { method: 'GET' }, jar, 'teachers', errors) : { text: '' };
        const filesRes = wantFiles ? await safeLkFetch(ENDPOINTS.groupFiles, { method: 'GET' }, jar, 'files', errors) : { text: '' };

        const messageBodies = {};
        if (wantMessages) {
          const allIds = Array.from(new Set([
            ...extractMessageIds(msgInRes.text),
            ...extractMessageIds(msgOutRes.text)
          ]));
          const toFetch = allIds.filter((id) => !knownSet.has(id)).slice(0, MAX_NEW_MSG_BODIES);
          for (const id of toFetch) {
            const r = await safeLkFetch(`${ENDPOINTS.messageView}?id=${encodeURIComponent(id)}&prosmotr`, {
              method: 'POST',
              form: {},
              referer: ENDPOINTS.messagesIn
            }, jar, `msg_${id}`, errors);
            if (r.text) messageBodies[id] = r.text;
          }
        }

        return jsonResponse({
          ok: true,
          cookies: serializeCookieJar(jar),
          debug: { scope, ms: Date.now() - t0, errors },
          html: {
            cabinet: wantCabinet ? cabRes.text : '',
            schedule: wantSchedule ? (session.schedHtml || '') : '',
            diary: wantDiary ? diaryRes.text : '',
            messagesIn: wantMessages ? msgInRes.text : '',
            messagesOut: wantMessages ? msgOutRes.text : '',
            messageCreate: wantTeachers ? teachersRes.text : '',
            messageBodies,
            groupFiles: wantFiles ? filesRes.text : ''
          }
        }, 200, origin);
      }

      // 6. Сканирование недель семестра чанками (fromWeek..toWeek, по умолчанию 1..6)
      if (action === 'scan_semester') {
        const fromW = Math.max(1, parseInt(body.fromWeek, 10) || 1);
        const toW = Math.min(18, parseInt(body.toWeek, 10) || 6);
        const scheduleWeeks = [];
        for (let weekNum = fromW; weekNum <= toW; weekNum++) {
          const url = `${ENDPOINTS.schedule}?week=${weekNum}`;
          let r = await lkFetch(url, {
            method: 'POST',
            form: { week: String(weekNum) },
            referer: ENDPOINTS.schedule
          }, jar);
          if (!r.text || LOGIN_REQUIRED_RE.test(r.text) || !/<t(able|r)/i.test(r.text)) {
            r = await lkFetch(url, { method: 'GET', referer: ENDPOINTS.schedule }, jar);
          }
          if (r.text && /<t(able|r)/i.test(r.text)) {
            scheduleWeeks.push({ weekNum, html: r.text });
          }
        }
        return jsonResponse({
          ok: true,
          cookies: serializeCookieJar(jar),
          scheduleWeeks
        }, 200, origin);
      }

      return jsonResponse({ ok: false, error: `Unknown action: ${action}` }, 400, origin);
    } catch (err) {
      return jsonResponse({ ok: false, error: `Ошибка прокси: ${err.message}` }, 502, origin);
    }
  }
};