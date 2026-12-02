'use strict';

/* Messages & Group Files tab, chat viewer, compose message sheet, and file downloads */

/* ===== RENDER TAB 3: MESSAGES & GROUP FILES ===== */
function updateSegmentPill(indicatorId, index) {
  const el = $(indicatorId);
  if (el) el.style.transform = `translate3d(${index * 100}%, 0, 0)`;
}

function renderMessages() {
  updateBadges();
  const isPersonal = state.msgSubTab === 'personal';
  $('segPersonalBtn').classList.toggle('active', isPersonal);
  $('segFilesBtn').classList.toggle('active', !isPersonal);
  updateSegmentPill('msgSegIndicator', isPersonal ? 0 : 1);

  const container = $('messagesContent');
  let searchEl = $('msgSearchInput');
  if (!searchEl) {
    container.innerHTML = `
      <div class="search-box">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:var(--text-muted)"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
        <input type="text" id="msgSearchInput" placeholder="" value="" />
      </div>
      <div id="msgListContainer"></div>
    `;
    searchEl = $('msgSearchInput');
    searchEl.addEventListener('input', (e) => {
      state.msgQuery = e.target.value;
      renderMessagesList();
    });
  }

  searchEl.placeholder = isPersonal ? 'Поиск сообщений...' : 'Поиск файлов группы...';
  if (searchEl.value !== state.msgQuery) searchEl.value = state.msgQuery;
  renderMessagesList();
}

function renderMessagesList() {
  const listEl = $('msgListContainer');
  if (!listEl) return;
  const q = state.msgQuery.trim().toLowerCase();
  let html = '';

  if (state.msgSubTab === 'personal') {
    const list = state.messages
      .filter((m) =>
        !q || (m.sender || '').toLowerCase().includes(q) || (m.thread || []).some((t) => (t.text || '').toLowerCase().includes(q))
      )
      .slice()
      .sort((a, b) => (Number(b.lastTs) || 0) - (Number(a.lastTs) || 0));

    if (!list.length) {
      html = `<div class="empty-day anim-in">
        <div class="empty-icon">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
        </div>
        <strong>Сообщений пока нет</strong>
        <span>${q ? 'По запросу ничего не найдено' : (HAS_BRIDGE ? 'Нажмите обновить в правом верхнем углу' : 'Сообщения загрузятся из бэкенда ЛК')}</span>
      </div>`;
    } else {
      let lastDateGroup = '';
      list.forEach((m, idx) => {
        const thread = Array.isArray(m.thread) ? m.thread : [];
        const last = thread[thread.length - 1];
        const hasAtt = last && Array.isArray(last.attachments) && last.attachments.length > 0;
        const subjPref = last && last.subject && last.subject !== last.text ? `${last.subject} · ` : '';
        const cleanRole = /(сотрудник|преподавател)/i.test(m.role || '') ? '' : (m.role || '');
        const mePref = last && last.from === 'me' ? 'Вы: ' : '';
        const previewText = last ? `${mePref}${hasAtt ? '📎 ' : ''}${subjPref}${last.text || ''}` : cleanRole;
        const listStamp = formatMessageStamp(last && last.date, (last && last.time) || m.time, true);

        if (state.groupMessagesByDate) {
          const dg = extractDateGroupLabel(last && last.date, (last && last.time) || m.time);
          if (dg && dg !== lastDateGroup) {
            lastDateGroup = dg;
            html += `<div class="date-divider">${escapeHtml(dg)}</div>`;
          }
        }

        html += `
          <div class="msg-item tap anim-in" style="--d:${Math.min(idx * 35, 210)}ms" data-open-msg="${escapeHtml(m.id)}">
            <div class="avatar">${escapeHtml(m.initials || 'ЛК')}</div>
            <div class="msg-body">
              <div class="msg-row">
                <span class="msg-name">${escapeHtml(m.sender)}</span>
                <span class="msg-time tabular">${escapeHtml(listStamp)}</span>
              </div>
              <div class="msg-preview">${escapeHtml(previewText)}</div>
            </div>
            ${m.unread ? '<span class="unread-dot"></span>' : ''}
          </div>
        `;
      });
    }
  } else {
    const tf = state.filesTeacherFilter;
    if (tf && tf.label) {
      html += `<button type="button" class="active-filter-chip" id="clearFilesFilterBtn">Фильтр: ${escapeHtml(tf.label)} ✕</button>`;
    }

    const files = state.groupFiles.filter((f) => {
      if (tf && Array.isArray(tf.surnames) && tf.surnames.length) {
        const aLow = String(f.author || '').toLowerCase().replace(/ё/g, 'е');
        const hit = tf.surnames.some((s) => s && aLow.includes(s));
        if (!hit) return false;
      }
      if (!q) return true;
      return (f.name || '').toLowerCase().includes(q)
        || (f.subject || '').toLowerCase().includes(q)
        || (f.author || '').toLowerCase().includes(q);
    });

    if (!files.length) {
      html += `<div class="empty-day anim-in">
        <div class="empty-icon">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
        </div>
        <strong>Файлов группы пока нет</strong>
        <span>${(q || tf) ? 'По фильтру ничего не найдено' : (HAS_BRIDGE ? 'Потяните сверху вниз для синхронизации' : 'Файлы группы загрузятся из бэкенда ЛК')}</span>
      </div>`;
    } else {
      let lastFileDate = '';
      files.forEach((f, idx) => {
        if (state.groupMessagesByDate) {
          const dg = extractDateGroupLabel(f.date, 'Недавно');
          if (dg && dg !== lastFileDate) {
            lastFileDate = dg;
            html += `<div class="date-divider">${escapeHtml(dg)}</div>`;
          }
        }
        html += `
          <div class="file-item tap anim-in" style="--d:${Math.min(idx * 35, 210)}ms" data-open-file="${escapeHtml(f.id)}">
            <div class="file-ext">${escapeHtml(f.ext || 'FILE')}</div>
            <div class="msg-body">
              <div class="msg-row">
                <span class="msg-name">${escapeHtml(f.name)}</span>
              </div>
              <div class="msg-preview">${escapeHtml(f.subject || '')}${f.comment ? ' · ' + escapeHtml(f.comment) : ''} · ${escapeHtml(f.date || '')}</div>
            </div>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="color:var(--text-secondary);flex-shrink:0"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          </div>
        `;
      });
    }
  }

  listEl.innerHTML = html;

  listEl.querySelectorAll('[data-open-msg]').forEach((el) => {
    el.addEventListener('click', () => openMessageSheet(el.dataset.openMsg));
  });

  const clearTf = $('clearFilesFilterBtn');
  if (clearTf) {
    clearTf.addEventListener('click', () => {
      state.filesTeacherFilter = null;
      renderMessagesList();
    });
  }
  listEl.querySelectorAll('[data-open-file]').forEach((el) => {
    el.addEventListener('click', () => openFileSheet(el.dataset.openFile));
  });
}
function extractDateGroupLabel(raw, fallbackTime) {
  const s = String(raw || '').trim() || String(fallbackTime || '').trim();
  if (!s) return 'Недавно';
  if (/^недавно$/i.test(s)) return 'Недавно';
  const m = s.match(/(\d{1,2})[-.](\d{2})(?:[-.](\d{2,4}))?/);
  if (!m) {
    if (/^\d{1,2}:\d{2}$/.test(s)) return 'Сегодня';
    return s;
  }
  const dd = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  const now = new Date();
  const yy = m[3] ? (m[3].length === 2 ? 2000 + parseInt(m[3], 10) : parseInt(m[3], 10)) : now.getFullYear();
  const todayStr = `${String(now.getDate()).padStart(2, '0')}.${String(now.getMonth() + 1).padStart(2, '0')}.${now.getFullYear()}`;
  const yest = new Date(now.getTime() - 86400000);
  const yestStr = `${String(yest.getDate()).padStart(2, '0')}.${String(yest.getMonth() + 1).padStart(2, '0')}.${yest.getFullYear()}`;
  const norm = `${String(dd).padStart(2, '0')}.${String(mm).padStart(2, '0')}.${yy}`;
  if (norm === todayStr) return 'Сегодня';
  if (norm === yestStr) return 'Вчера';
  const mon = MONTHS_GEN[mm - 1] || '';
  return `${dd} ${mon}${yy !== now.getFullYear() ? ' ' + yy : ''}`;
}

function formatMessageStamp(dateStr, timeStr, compact) {
  const d = String(dateStr || '').trim();
  const t = String(timeStr || '').trim();
  if (d) {
    if (compact) {
      // "24.11.2026 14:30" -> "24.11 · 14:30"
      const mFull = d.match(/^(\d{2}\.\d{2})\.\d{2,4}\s+(\d{1,2}:\d{2})/);
      if (mFull) return `${mFull[1]} · ${mFull[2]}`;
      const mDateOnly = d.match(/^(\d{2}\.\d{2})\.\d{2,4}$/);
      if (mDateOnly) return t && t !== mDateOnly[1] ? `${mDateOnly[1]} · ${t}` : mDateOnly[1];
    } else {
      if (t && !d.includes(t) && /^\d{1,2}:\d{2}$/.test(t)) return `${d} · ${t}`;
    }
    return d;
  }
  return t;
}
function findSubjectsForTeacherList(senderName) {
  const raw = String(senderName || '').trim().toLowerCase().replace(/ё/g, 'е');
  if (!raw) return [];
  const parts = raw.split(/[\s.,]+/).filter(Boolean);
  const surname = parts[0] || '';
  if (surname.length < 3) return [];
  const firstInit = parts[1] ? parts[1][0] : '';

  const map = {};
  const daysSource = rawSemesterDays.length ? rawSemesterDays : [];
  daysSource.forEach((d) => {
    (d.lessons || []).forEach((l) => {
      const tRaw = String(l.teacher || '').trim().toLowerCase().replace(/ё/g, 'е');
      if (!tRaw || !tRaw.includes(surname)) return;
      if (firstInit) {
        const tParts = tRaw.split(/[\s.,]+/).filter(Boolean);
        const sIdx = tParts.indexOf(surname);
        if (sIdx >= 0 && tParts[sIdx + 1] && tParts[sIdx + 1][0] !== firstInit) return;
      }
      const subj = String(l.subjectTitle || '').trim();
      const type = String(l.lessonType || '').trim();
      if (!subj) return;
      if (!map[subj]) map[subj] = new Set();
      if (type) map[subj].add(type);
    });
  });

  return Object.keys(map).map((s) => ({
    subject: s,
    types: Array.from(map[s])
  }));
}

function renderTeacherSubjectsPillsHtml(senderName) {
  const list = findSubjectsForTeacherList(senderName);
  if (!list.length) return '';
  return `<div class="teacher-subjects-wrap">${list.map((item) => `
    <div class="teacher-subj-row tap" data-open-hub-subj="${escapeHtml(item.subject)}" data-open-hub-teacher="${escapeHtml(senderName || '')}">
      <span class="teacher-subj-name">${escapeHtml(item.subject)}</span>
      ${item.types.map((t) => `<span class="type-pill type-${getTypeKey(t)}">${escapeHtml(t)}</span>`).join('')}
    </div>
  `).join('')}</div>`;
}

let activeMsgSend = null;

function clearActiveMsgSend() {
  if (!activeMsgSend) return;
  if (activeMsgSend.pollId) clearInterval(activeMsgSend.pollId);
  if (activeMsgSend.timeoutId) clearTimeout(activeMsgSend.timeoutId);
  activeMsgSend = null;
}

function startTrackedMessageSend(reqId, onOk, onError) {
  clearActiveMsgSend();
  activeMsgSend = {
    reqId,
    onOk,
    onError,
    pollId: setInterval(() => {
      try { syncFromAndroid(false); } catch (e) {}
    }, 650),
    timeoutId: setTimeout(() => {
      if (!activeMsgSend || activeMsgSend.reqId !== reqId) return;
      const errCb = activeMsgSend.onError;
      clearActiveMsgSend();
      if (typeof errCb === 'function') {
        errCb('Сервер lk.sut.ru не ответил вовремя. Проверьте подключение и попробуйте снова.');
      }
    }, 25000)
  };
}

window.__pulseOnMsgSendStatus = function (reqId, status, errorMsg) {
  if (!activeMsgSend || activeMsgSend.reqId !== reqId) return;
  if (status === 'ok') {
    const okCb = activeMsgSend.onOk;
    clearActiveMsgSend();
    if (typeof okCb === 'function') okCb();
  } else if (status === 'error') {
    const errCb = activeMsgSend.onError;
    clearActiveMsgSend();
    if (typeof errCb === 'function') {
      errCb(errorMsg || 'Не удалось подключиться к серверу lk.sut.ru.');
    }
  }
};

function openComposeMessageSheet(preselectTeacherName) {
  if (!requireBackendConnected()) return;
  if (!state.messageTeachers.length && window.AndroidBridge.refreshMessageTeachers) {
    try { window.AndroidBridge.refreshMessageTeachers(); } catch (e) {}
  }

  let pendingFile = null;
  let isSending = false;

  function renderCompose() {
    const teachers = Array.isArray(state.messageTeachers) ? state.messageTeachers : [];
    const preNorm = String(preselectTeacherName || '').trim().toLowerCase().replace(/ё/g, 'е').split(/[\s.,]+/)[0] || '';
    const optionsHtml = '<option value="0">Выберите преподавателя...</option>' + teachers.map((t) => {
      const tSur = String(t.name || '').trim().toLowerCase().replace(/ё/g, 'е').split(/[\s.,]+/)[0] || '';
      const selAttr = (preNorm && tSur && preNorm === tSur) ? ' selected' : '';
      return `<option value="${escapeHtml(t.id)}"${selAttr}>${escapeHtml(t.name)}</option>`;
    }).join('');

    openSheet(`
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:4px;">
        <div class="sheet-title" style="margin-bottom:0;">Новое сообщение</div>
        <button type="button" class="pill-btn" id="refreshTeachersBtn" style="height:28px;font-size:11.5px;">Обновить</button>
      </div>
      <div class="sheet-sub" style="margin-bottom:12px;">Преподавателям текущего семестра из расписания</div>

      <form id="composeMsgForm">
        <div class="field">
          <label for="newMsgTeacher">Адресат *</label>
          <select id="newMsgTeacher">${optionsHtml}</select>
          <div id="composeTeacherSubj" style="margin-top:4px;"></div>
        </div>
        <div class="field">
          <label for="newMsgTitle">Тема *</label>
          <div class="char-limit-hint" id="newMsgTitleLimitHint"></div>
          <input id="newMsgTitle" type="text" placeholder="Например: Вопрос по лабораторной №3" autocomplete="off" />
        </div>
        <div class="field">
          <label for="newMsgText">Текст сообщения</label>
          <div class="char-limit-hint" id="newMsgTextLimitHint"></div>
          <textarea id="newMsgText" placeholder="Введите текст сообщения..."></textarea>
        </div>
        <div id="composeFileRow" style="display:none;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;margin-bottom:10px;border-radius:12px;background:var(--surface);border:1px solid var(--border);font-size:12px;">
          <span id="composeFileName" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"></span>
          <button type="button" id="clearComposeFileBtn" style="border:none;background:transparent;color:var(--danger);font-size:14px;cursor:pointer;">✕</button>
        </div>
        <div class="row-sub" style="margin-bottom:12px;line-height:1.4;">В ЛК можно написать только преподавателям текущего семестра из расписания. Если нужного нет в списке — обратитесь к методисту факультета.</div>
        <div id="composeSendError" class="send-error-banner" style="display:none;">
          <span class="send-error-banner-text" id="composeSendErrorText"></span>
          <button type="button" class="send-error-retry" id="composeRetryBtn">Повторить</button>
        </div>
        <div style="display:flex;gap:8px;">
          <input type="file" id="composeFileInput" style="display:none;" />
          <button type="button" class="full-btn secondary" id="composeAttachBtn" style="flex:0 0 48px;padding:0;" aria-label="Прикрепить файл" title="Прикрепить файл (до 5 МБ)">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>
          </button>
          <button type="submit" class="full-btn accent" id="composeSubmitBtn" style="flex:1;">Отправить</button>
        </div>
      </form>
    `);

    $('refreshTeachersBtn').addEventListener('click', () => {
      if (window.AndroidBridge.refreshMessageTeachers) {
        window.AndroidBridge.refreshMessageTeachers();
        showToast('Загрузка списка преподавателей...');
        setTimeout(() => {
          syncFromAndroid(false);
          renderCompose();
        }, 2000);
      }
    });

    $('newMsgTeacher').addEventListener('change', (e) => {
      const sel = e.target;
      const name = sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].text : '';
      $('composeTeacherSubj').innerHTML = sel.value !== '0' ? renderTeacherSubjectsPillsHtml(name) : '';
    });

    $('composeAttachBtn').addEventListener('click', () => $('composeFileInput').click());
    $('composeFileInput').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      if (file.size > 5 * 1024 * 1024) {
        showToast('Файл больше 5 МБ', 'error');
        e.target.value = '';
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || '');
        const commaIdx = res.indexOf(',');
        pendingFile = { name: file.name, base64: commaIdx >= 0 ? res.slice(commaIdx + 1) : res };
        $('composeFileName').textContent = `📎 ${file.name} (${(file.size / 1024).toFixed(0)} КБ)`;
        $('composeFileRow').style.display = 'flex';
      };
      reader.readAsDataURL(file);
    });

    $('clearComposeFileBtn').addEventListener('click', () => {
      pendingFile = null;
      $('composeFileInput').value = '';
      $('composeFileRow').style.display = 'none';
    });

    const checkMsgTitleLimit = attachCharLimitHint($('newMsgTitle'), $('newMsgTitleLimitHint'), 150);
    const checkMsgTextLimit = attachCharLimitHint($('newMsgText'), $('newMsgTextLimitHint'), 4000);

    function setComposeError(msgText) {
      const box = $('composeSendError');
      const txt = $('composeSendErrorText');
      if (!box || !txt) return;
      if (msgText) {
        txt.textContent = msgText;
        box.style.display = 'flex';
      } else {
        txt.textContent = '';
        box.style.display = 'none';
      }
    }

    function setComposeSending(sending) {
      isSending = sending;
      const btn = $('composeSubmitBtn');
      const attachBtn = $('composeAttachBtn');
      if (btn) {
        btn.disabled = sending;
        btn.innerHTML = sending ? '<span class="spinner"></span>Отправка...' : 'Отправить';
      }
      if (attachBtn) attachBtn.disabled = sending;
      ['newMsgTeacher', 'newMsgTitle', 'newMsgText'].forEach((fid) => {
        const el = $(fid);
        if (el) el.disabled = sending;
      });
    }

    const retryBtn = $('composeRetryBtn');
    if (retryBtn) {
      retryBtn.addEventListener('click', () => {
        const form = $('composeMsgForm');
        if (form && !isSending) form.requestSubmit();
      });
    }

    $('composeMsgForm').addEventListener('submit', (e) => {
      e.preventDefault();
      if (isSending) return;
      setComposeError('');
      if (!checkMsgTitleLimit() || !checkMsgTextLimit()) {
        showToast('Превышен лимит символов в сообщении', 'error');
        return;
      }
      const sel = $('newMsgTeacher');
      const adresatId = sel.value;
      const adresatName = sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].text : '';
      const title = $('newMsgTitle').value.trim();
      const body = $('newMsgText').value.trim();

      if (!adresatId || adresatId === '0') {
        showToast('Выберите преподавателя', 'error');
        return;
      }
      if (!title) {
        showToast('Укажите тему сообщения', 'error');
        return;
      }
      if (!body && !pendingFile) {
        showToast('Введите текст или прикрепите файл', 'error');
        return;
      }

      const fName = pendingFile ? pendingFile.name : '';
      const fData = pendingFile ? pendingFile.base64 : '';

      if (window.AndroidBridge && typeof window.AndroidBridge.sendNewMessageTracked === 'function') {
        const reqId = 'new_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
        setComposeSending(true);
        startTrackedMessageSend(
          reqId,
          () => {
            setComposeSending(false);
            closeSheet();
            syncFromAndroid(true);
            showToast(`Сообщение отправлено: ${adresatName}`, 'success');
          },
          (errMsg) => {
            setComposeSending(false);
            setComposeError(errMsg);
            showToast(errMsg, 'error');
          }
        );
        const queued = window.AndroidBridge.sendNewMessageTracked(reqId, adresatId, adresatName, title, body, fName, fData);
        if (!queued) {
          clearActiveMsgSend();
          setComposeSending(false);
          setComposeError('Не удалось подготовить сообщение к отправке.');
          showToast('Не удалось отправить сообщение', 'error');
        }
      } else if (window.AndroidBridge && window.AndroidBridge.sendNewMessage) {
        const ok = window.AndroidBridge.sendNewMessage(adresatId, adresatName, title, body, fName, fData);
        if (ok) {
          closeSheet();
          showToast(`Отправка: ${adresatName}`, 'success');
        } else {
          setComposeError('Не удалось подключиться к серверу. Сообщение не отправлено.');
          showToast('Не удалось отправить сообщение', 'error');
        }
      }
    });
  }

  renderCompose();
}

function openMessageSheet(id) {
  const msg = state.messages.find((m) => m.id === id);
  if (!msg) return;
  if (msg.unread) {
    msg.unread = false;
    if (HAS_BRIDGE) {
      try { window.AndroidBridge.markMessageRead(msg.id); } catch (e) {}
    }
    renderMessages();
  }

  const taughtHtml = renderTeacherSubjectsPillsHtml(msg.sender);

  let lastChatDate = '';
  const bubbles = (msg.thread || []).map((b) => {
    const atts = Array.isArray(b.attachments) ? b.attachments : [];
    const attHtml = atts.length
      ? `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">${atts.map((a) =>
          `<button type="button" class="pill-btn" data-dl-url="${escapeHtml(a.url || '')}" data-dl-name="${escapeHtml(a.name || 'file')}" style="height:26px;font-size:11px;padding:0 9px;">📎 ${escapeHtml(a.name || 'Файл')}</button>`
        ).join('')}</div>`
      : '';
    const subjHtml = b.subject && b.subject !== b.text
      ? `<div class="bubble-subject">${escapeHtml(b.subject)}</div>`
      : '';
    const capHtml = b.caption && b.caption !== b.text && b.caption !== b.subject
      ? `<div class="bubble-caption">${escapeHtml(b.caption)}</div>`
      : '';
    const dateLabel = extractDateGroupLabel(b.date, b.time || msg.time);
    let dividerHtml = '';
    if (dateLabel && dateLabel !== lastChatDate) {
      lastChatDate = dateLabel;
      dividerHtml = `<div class="date-divider">${escapeHtml(dateLabel)}</div>`;
    }
    const timeOnly = (String(b.date || '').match(/(\d{1,2}:\d{2})/) || [])[1] || b.time || '';
    const cleanBody = String(b.text || '').replace(/\n{3,}/g, '\n\n').trim();
    return `${dividerHtml}<div class="bubble ${b.from === 'me' ? 'me' : ''}" style="white-space:pre-wrap;">${subjHtml}${escapeHtml(cleanBody)}${capHtml}${attHtml}<span class="bubble-time tabular">${escapeHtml(timeOnly)}</span></div>`;
  }).join('');

  let pendingFile = null;
  const fullTeacherName = resolveFullTeacherName(msg.sender);
  const teacherSubjsList = findSubjectsForTeacherList(msg.sender);
  const primarySubj = teacherSubjsList.length ? teacherSubjsList[0].subject : '';

  openSheet(`
    <div class="tg-chat-header">
      <button type="button" class="icon-btn sm" id="tgChatBackBtn" aria-label="Назад" style="width:34px;height:34px;flex-shrink:0;">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>
      </button>
      <button type="button" class="tg-chat-profile" id="tgChatProfileBtn" ${primarySubj ? '' : 'style="cursor:default;"'}>
        <div class="avatar" style="width:36px;height:36px;font-size:12px;">${escapeHtml(msg.initials || getRealInitials(fullTeacherName) || 'ЛК')}</div>
        <div style="min-width:0;flex:1;">
          <div class="tg-chat-name-row">
            <span class="tg-chat-name">${escapeHtml(fullTeacherName)}</span>
            ${primarySubj ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="color:var(--accent);flex-shrink:0;"><path d="m9 18 6-6-6-6"/></svg>' : ''}
          </div>
          ${taughtHtml}
        </div>
      </button>
      <button class="pill-btn" id="muteSenderBtn" style="height:30px;font-size:11.5px;padding:0 10px;flex-shrink:0;">${msg.muted ? '🔕 Выкл' : '🔔 Вкл'}</button>
    </div>
    <div class="chat-list" id="chatList">${bubbles}</div>
    <div id="pendingFileRow" style="display:none;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;margin-bottom:8px;border-radius:12px;background:var(--surface);border:1px solid var(--border);font-size:12px;">
      <span id="pendingFileName" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"></span>
      <button type="button" id="clearPendingFileBtn" style="border:none;background:transparent;color:var(--danger);font-size:14px;cursor:pointer;">✕</button>
    </div>
    <div id="chatSendError" class="send-error-banner" style="display:none;flex-shrink:0;">
      <span class="send-error-banner-text" id="chatSendErrorText"></span>
      <button type="button" class="send-error-retry" id="chatRetryBtn">Повторить</button>
    </div>
    <div class="char-limit-hint" id="chatInputLimitHint" style="padding:0 6px;"></div>
    <form class="chat-compose" id="chatForm" style="flex-shrink:0;">
      <input type="file" id="chatFileInput" style="display:none;" />
      <button type="button" class="icon-btn" id="attachFileBtn" aria-label="Прикрепить файл" title="Прикрепить файл (до 5 МБ)" style="width:42px;height:42px;flex-shrink:0;">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>
      </button>
      <input type="text" id="chatInput" placeholder="Ответить..." autocomplete="off" />
      <button type="submit" class="send-btn" id="chatSendBtn" aria-label="Отправить">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>
      </button>
    </form>
  `, { fullscreen: true });

  const listEl = $('chatList');
  listEl.scrollTop = listEl.scrollHeight;

  listEl.querySelectorAll('[data-dl-url]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!HAS_BRIDGE) {
        showToast('Скачивание доступно только в приложении', 'error');
        return;
      }
      const ok = window.AndroidBridge.downloadGroupFile(btn.dataset.dlUrl, btn.dataset.dlName);
      showToast(ok ? `Загрузка: ${btn.dataset.dlName}` : 'Не удалось скачать файл', ok ? 'success' : 'error');
    });
  });

  $('attachFileBtn').addEventListener('click', () => {
    $('chatFileInput').click();
  });

  $('chatFileInput').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast('Файл больше 5 МБ', 'error');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      const commaIdx = res.indexOf(',');
      const b64 = commaIdx >= 0 ? res.slice(commaIdx + 1) : res;
      pendingFile = { name: file.name, base64: b64 };
      $('pendingFileName').textContent = `📎 ${file.name} (${(file.size / 1024).toFixed(0)} КБ)`;
      $('pendingFileRow').style.display = 'flex';
    };
    reader.readAsDataURL(file);
  });

  $('clearPendingFileBtn').addEventListener('click', () => {
    pendingFile = null;
    $('chatFileInput').value = '';
    $('pendingFileRow').style.display = 'none';
  });

  const tgBack = $('tgChatBackBtn');
  if (tgBack) tgBack.addEventListener('click', closeSheet);

  const tgProf = $('tgChatProfileBtn');
  if (tgProf && primarySubj) {
    tgProf.addEventListener('click', () => openSubjectHubSheet(primarySubj, fullTeacherName));
  }

  $('sheetContent').querySelectorAll('[data-open-hub-subj]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      openSubjectHubSheet(el.dataset.openHubSubj, el.dataset.openHubTeacher);
    });
  });

  $('muteSenderBtn').addEventListener('click', () => {
    if (!HAS_BRIDGE) {
      showToast('Нет подключения к Android-службе', 'error');
      return;
    }
    try { msg.muted = !!window.AndroidBridge.toggleSenderMute(msg.id); } catch (e) {}
    openMessageSheet(id);
    showToast(msg.muted ? 'Уведомления отключены' : 'Уведомления включены');
  });

  const checkChatLimit = attachCharLimitHint($('chatInput'), $('chatInputLimitHint'), 2000);
  const sendIconSvg = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>';
  let chatSending = false;

  function setChatError(errText) {
    const box = $('chatSendError');
    const txt = $('chatSendErrorText');
    if (!box || !txt) return;
    if (errText) {
      txt.textContent = errText;
      box.style.display = 'flex';
    } else {
      txt.textContent = '';
      box.style.display = 'none';
    }
  }

  function setChatSending(sending) {
    chatSending = sending;
    const btn = $('chatSendBtn');
    const inp = $('chatInput');
    const att = $('attachFileBtn');
    if (btn) {
      btn.disabled = sending;
      btn.innerHTML = sending ? '<span class="spinner"></span>' : sendIconSvg;
    }
    if (inp) inp.disabled = sending;
    if (att) att.disabled = sending;
  }

  const chatRetryBtn = $('chatRetryBtn');
  if (chatRetryBtn) {
    chatRetryBtn.addEventListener('click', () => {
      const form = $('chatForm');
      if (form && !chatSending) form.requestSubmit();
    });
  }

  $('chatForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (chatSending) return;
    if (!requireBackendConnected()) return;
    setChatError('');
    if (!checkChatLimit()) {
      showToast('Сообщение слишком длинное (макс. 2000 симв.)', 'error');
      return;
    }
    const val = $('chatInput').value.trim();
    if (!val && !pendingFile) return;

    const fName = pendingFile ? pendingFile.name : '';
    const fData = pendingFile ? pendingFile.base64 : '';

    if (window.AndroidBridge && typeof window.AndroidBridge.sendMessageTracked === 'function') {
      const reqId = 'reply_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
      setChatSending(true);
      startTrackedMessageSend(
        reqId,
        () => {
          setChatSending(false);
          pendingFile = null;
          syncFromAndroid(true);
          openMessageSheet(id);
          showToast('Сообщение отправлено', 'success');
        },
        (errMsg) => {
          setChatSending(false);
          setChatError(errMsg);
          showToast(errMsg, 'error');
        }
      );
      const queued = window.AndroidBridge.sendMessageTracked(reqId, msg.id, val, fName, fData);
      if (!queued) {
        clearActiveMsgSend();
        setChatSending(false);
        setChatError('Не удалось подготовить сообщение к отправке.');
        showToast('Не удалось отправить сообщение', 'error');
      }
      return;
    }

    const now = new Date();
    const t = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const dFull = `${String(now.getDate()).padStart(2, '0')}.${String(now.getMonth() + 1).padStart(2, '0')}.${now.getFullYear()} ${t}`;
    if (!Array.isArray(msg.thread)) msg.thread = [];
    const displayText = pendingFile
      ? (val ? `${val}\n📎 ${pendingFile.name}` : `📎 ${pendingFile.name}`)
      : val;
    msg.thread.push({ from: 'me', text: displayText, time: t, date: dFull, ts: now.getTime() });
    msg.time = t;
    msg.lastTs = now.getTime();
    try {
      if (pendingFile && window.AndroidBridge.sendMessageWithFile) {
        window.AndroidBridge.sendMessageWithFile(msg.id, val, pendingFile.name, pendingFile.base64);
      } else {
        window.AndroidBridge.sendMessage(msg.id, val);
      }
    } catch (err) {
      setChatError('Не удалось подключиться к серверу. Сообщение не отправлено.');
      showToast('Ошибка отправки сообщения', 'error');
      return;
    }
    renderMessages();
    openMessageSheet(id);
    showToast('Сообщение отправлено', 'success');
  });
}

function openFileSheet(id) {
  const f = state.groupFiles.find((x) => x.id === id);
  if (!f) return;
  openSheet(`
    <div class="sheet-title">${escapeHtml(f.name)}</div>
    <div class="sheet-sub">${escapeHtml(f.subject || '')} · ${escapeHtml(f.size || '')}</div>
    <div class="settings-group">
      <div class="settings-row">
        <div><div class="row-title">Загрузил</div><div class="row-sub">${escapeHtml(f.author || 'Преподаватель')}</div></div>
        <span class="badge">${escapeHtml(f.ext || 'FILE')}</span>
      </div>
      <div class="settings-row">
        <div><div class="row-title">Дата</div><div class="row-sub">${escapeHtml(f.date || '—')}</div></div>
      </div>
      ${f.comment ? `<div class="settings-row"><div><div class="row-title">Комментарий преподавателя</div><div class="row-sub" style="white-space:pre-wrap;">${escapeHtml(f.comment)}</div></div></div>` : ''}
    </div>
    <button class="full-btn" id="downloadFileBtn">Скачать файл</button>
  `);

  $('downloadFileBtn').addEventListener('click', () => {
    if (!HAS_BRIDGE || !f.url) {
      showToast('Ссылка на файл недоступна', 'error');
      return;
    }
    const ok = window.AndroidBridge.downloadGroupFile(f.url, f.name);
    closeSheet();
    showToast(ok ? `Загрузка начата: ${f.name}` : 'Не удалось скачать файл', ok ? 'success' : 'error');
  });
}

$('segPersonalBtn').addEventListener('click', () => {
  state.msgSubTab = 'personal';
  saveState();
  renderMessages();
});

$('segFilesBtn').addEventListener('click', () => {
  state.msgSubTab = 'files';
  saveState();
  renderMessages();
});

$('composeMsgBtn').addEventListener('click', openComposeMessageSheet);
