'use strict';

/* Subject auto-check rules, toast notifications, theme switcher, bottom sheet controller, and badges */

function isSubjectTypeAuto(subject, type) {
  const rules = state.subjectRules[subject];
  if (rules && typeof rules[type] === 'boolean') {
    return rules[type];
  }
  return !!state.autoTypes[type];
}

function isClassAutoActive(cls) {
  return state.autoCheckEnabled && isSubjectTypeAuto(cls.subject, cls.type);
}

function setSubjectTypeRule(subject, type, val) {
  if (!state.subjectRules[subject]) state.subjectRules[subject] = {};
  state.subjectRules[subject][type] = val;
  saveState();
  pushSmartRulesToBridge();
}

function getRulesSummary() {
  let enabled = 0;
  let total = 0;
  SUBJECT_CATALOG.forEach((s) => {
    s.types.forEach((t) => {
      total += 1;
      if (isSubjectTypeAuto(s.name, t)) enabled += 1;
    });
  });
  return { enabled, total };
}

function showToast(text, kind) {
  const el = $('toast');
  el.classList.remove('is-error', 'is-success');
  if (kind === 'error') el.classList.add('is-error');
  else if (kind === 'success') el.classList.add('is-success');
  $('toastText').textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

function requireBackendConnected() {
  if (!HAS_BRIDGE) {
    showToast('Нет подключения к Android-службе', 'error');
    return false;
  }
  if (!state.account.loggedIn) {
    showToast('Сначала войдите в аккаунт вуза');
    openAccountSheet();
    return false;
  }
  return true;
}

function applyTheme() {
  let effective = state.themeMode;
  if (effective === 'auto') {
    effective = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  document.documentElement.setAttribute('data-theme', effective);
  const isLight = effective !== 'dark';
  const presetKey = state.ivt2612Unlocked && ACCENT_PRESETS[state.accentPreset] ? state.accentPreset : 'purple';
  const palette = ACCENT_PRESETS[presetKey][isLight ? 'light' : 'dark'];
  document.documentElement.style.setProperty('--accent', palette[0]);
  document.documentElement.style.setProperty('--accent-soft', palette[1]);
  document.documentElement.style.setProperty('--accent-ring', palette[2]);
  const metaTheme = $('metaThemeColor');
  if (metaTheme) metaTheme.setAttribute('content', isLight ? '#ffffff' : '#08080c');
  if (HAS_BRIDGE && window.AndroidBridge && typeof window.AndroidBridge.setSystemBarsTheme === 'function') {
    try { window.AndroidBridge.setSystemBarsTheme(isLight); } catch (e) {}
  }
  const iconSvg = effective === 'dark'
    ? '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>'
    : '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';
  ['quickThemeBtn', 'onboardThemeBtn'].forEach((id) => {
    const btn = $(id);
    if (btn) btn.innerHTML = iconSvg;
  });
}

function openSheet(html, opts) {
  const sheet = $('sheet');
  sheet.style.transform = '';
  sheet.classList.remove('dragging');
  sheet.classList.toggle('sheet-tall', !!(opts && opts.tall));
  sheet.classList.toggle('sheet-fullscreen', !!(opts && opts.fullscreen));
  $('sheetContent').innerHTML = html;
  $('sheetBackdrop').classList.add('open');
  sheet.classList.add('open');
  sheet.setAttribute('aria-hidden', 'false');
}

function closeConfirmDialog() {
  const el = $('pulseConfirmBackdrop');
  if (!el) return;
  el.classList.remove('open');
  el.setAttribute('aria-hidden', 'true');
}

function confirmDeleteAction(opts) {
  const o = opts || {};
  let el = $('pulseConfirmBackdrop');
  if (!el) {
    el = document.createElement('div');
    el.id = 'pulseConfirmBackdrop';
    el.className = 'confirm-backdrop';
    el.setAttribute('aria-hidden', 'true');
    const host = ($('sheet') && $('sheet').parentElement) || document.body;
    host.appendChild(el);
  }

  const title = o.title || 'Подтвердите удаление';
  const message = o.message || 'Это действие нельзя отменить.';
  const confirmLabel = o.confirmLabel || 'Удалить';
  const cancelLabel = o.cancelLabel || 'Отмена';

  el.innerHTML = `
    <div class="confirm-dialog" role="alertdialog" aria-modal="true">
      <div class="confirm-title">${escapeHtml(title)}</div>
      <div class="confirm-sub">${escapeHtml(message)}</div>
      <div class="confirm-actions">
        <button type="button" class="full-btn secondary" id="pulseConfirmCancelBtn" style="flex:1;">${escapeHtml(cancelLabel)}</button>
        <button type="button" class="full-btn danger-solid" id="pulseConfirmOkBtn" style="flex:1;">${escapeHtml(confirmLabel)}</button>
      </div>
    </div>
  `;

  el.onclick = (e) => {
    if (e.target === el) closeConfirmDialog();
  };
  $('pulseConfirmCancelBtn').addEventListener('click', closeConfirmDialog);
  $('pulseConfirmOkBtn').addEventListener('click', () => {
    closeConfirmDialog();
    if (typeof o.onConfirm === 'function') o.onConfirm();
  });

  requestAnimationFrame(() => {
    el.classList.add('open');
    el.setAttribute('aria-hidden', 'false');
  });
}

function closeSheet() {
  closeConfirmDialog();
  const sheet = $('sheet');
  sheet.style.transform = '';
  sheet.classList.remove('dragging', 'sheet-tall', 'sheet-fullscreen');
  $('sheetBackdrop').classList.remove('open');
  sheet.classList.remove('open');
  sheet.setAttribute('aria-hidden', 'true');
}

function getUnreadCount() {
  return state.messages.filter((m) => m.unread).length;
}

function updateBadges() {
  const unread = getUnreadCount();
  const badge = $('unreadBadge');
  const dockBadge = $('dockMsgBadge');
  if (badge) {
    badge.textContent = unread;
    badge.style.display = unread > 0 ? 'inline-flex' : 'none';
  }
  if (dockBadge) {
    dockBadge.style.display = unread > 0 ? 'block' : 'none';
  }
}

function toggleMasterAutoCheck() {
  if (!requireBackendConnected()) return;
  const nextVal = !state.autoCheckEnabled;
  let ok = true;
  try {
    const res = window.AndroidBridge.setAutoCheckEnabled(nextVal);
    if (res === false) ok = false;
  } catch (e) {
    ok = false;
  }
  if (!ok && nextVal) {
    state.autoCheckEnabled = false;
    renderToday();
    renderSchedule();
    renderSettings();
    showToast('Пароль не сохранён — войдите в аккаунт ЛК заново', 'error');
    openAccountSheet();
    return;
  }
  state.autoCheckEnabled = nextVal;
  renderToday();
  renderSchedule();
  renderSettings();
  showToast(state.autoCheckEnabled ? 'Автоотметка включена' : 'Автоотметка выключена', state.autoCheckEnabled ? 'success' : '');
}
