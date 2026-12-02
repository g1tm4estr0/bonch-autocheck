'use strict';

/* Settings tab, developer menu, subject rules matrix, login/account sheet, updates, and backup */

/* ===== RENDER TAB 5: SETTINGS ===== */
function persistPulseSettingsToBridge() {
  saveState();
  if (HAS_BRIDGE) {
    try {
      window.AndroidBridge.savePulseSettings(state.autoDelay, !!state.antiKick, state.themeMode);
    } catch (e) {}
  }
}

function renderSettings() {
  const container = $('settingsContent');
  const acc = state.account;
  const avatarHtml = getProfileAvatarHtml(acc);

  const delays = [
    { key: 'instant', label: 'Сразу' },
    { key: '2m', label: '+2 мин' },
    { key: 'random', label: '1–4 мин' }
  ];

  const summary = getRulesSummary();
  const themeIdx = state.themeMode === 'dark' ? 1 : (state.themeMode === 'auto' ? 2 : 0);

  const devSectionHtml = state.devModeUnlocked ? `
    <div class="section-label"><span>Для разработчиков</span><span class="badge accent">Открыто</span></div>
    <div class="settings-group dev-group" id="devMenuGroup">
      <div class="settings-row tap" id="openDevMenuRow">
        <div>
          <div class="row-title">Меню разработчика</div>
          <div class="row-sub">Логи службы, диагностика и тест уведомлений</div>
        </div>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:var(--accent)"><path d="m9 18 6-6-6-6"/></svg>
      </div>
    </div>
  ` : '';

  container.innerHTML = `
    <div class="account-card tap" id="accountCard">
      <div class="account-left">
        ${avatarHtml}
        <div style="min-width:0;">
          <div class="row-title">${acc.loggedIn ? escapeHtml(acc.name || 'Аккаунт ЛК СПбГУТ') : 'Войти в аккаунт вуза'}</div>
          <div class="row-sub">${acc.loggedIn ? escapeHtml((acc.group ? acc.group + ' · ' : '') + (acc.email || 'lk.sut.ru')) : 'Личный кабинет lk.sut.ru'}</div>
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:5px;flex-shrink:0;">
        ${state.ivt2612Unlocked ? '<span class="badge accent">ИВТ-2612</span>' : ''}
        <span class="badge ${acc.loggedIn ? 'accent' : ''}">${acc.loggedIn ? 'Активен' : 'Вход'}</span>
      </div>
    </div>

    <div class="section-label"><span>Автоотметка</span></div>
    <div class="settings-group">
      <div class="settings-row">
        <div>
          <div class="row-title">Фоновая автоотметка</div>
          <div class="row-sub">Отмечаться автоматически по правилам</div>
        </div>
        <button class="switch" id="setAutoSwitch" role="switch" aria-checked="${state.autoCheckEnabled}"></button>
      </div>

      <div class="settings-row tap" id="openRulesRow">
        <div>
          <div class="row-title">Правила по предметам</div>
          <div class="row-sub tabular">${summary.total > 0 ? `Активно ${summary.enabled} из ${summary.total} типов пар` : 'Загрузите расписание семестра'}</div>
        </div>
        <div style="display:flex;align-items:center;gap:6px;">
          <span class="badge accent">Настроить</span>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:var(--text-muted)"><path d="m9 18 6-6-6-6"/></svg>
        </div>
      </div>

      <div class="settings-row tap" id="openSubgroupsRow">
        <div>
          <div class="row-title">Подгруппы и преподаватели</div>
          <div class="row-sub">${(() => { const c = detectSubgroupConflicts(rawSemesterDays); return c.length ? `Найдено предметов с подгруппами: ${c.length}` : 'Выбор преподавателя для дубликатов'; })()}</div>
        </div>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:var(--text-muted)"><path d="m9 18 6-6-6-6"/></svg>
      </div>

      <div class="settings-row" style="flex-direction:column;align-items:stretch;">
        <div>
          <div class="row-title">Задержка отметки</div>
          <div class="row-sub">Пауза после начала пары</div>
        </div>
        <div class="chip-group">
          ${delays.map((d) =>
            `<button class="toggle-chip ${state.autoDelay === d.key ? 'active' : ''}" data-delay-chip="${d.key}">${d.label}</button>`
          ).join('')}
        </div>
      </div>

      <div class="settings-row tap" id="openCheckIntervalRow">
        <div>
          <div class="row-title">Интервал проверки отметки</div>
          <div class="row-sub">Как часто проверять кнопку во время пары</div>
        </div>
        <div style="display:flex;align-items:center;gap:6px;">
          <span class="badge accent tabular">${escapeHtml(formatCheckIntervalLabel(state.checkInterval))}</span>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:var(--text-muted)"><path d="m9 18 6-6-6-6"/></svg>
        </div>
      </div>

    </div>

    <div class="section-label"><span>Дневник и заметки</span></div>
    <div class="settings-group">
      <div class="settings-row">
        <div>
          <div class="row-title">Заметки</div>
          <div class="row-sub">Заметки к дням в расписании и краткие пометки к предметам</div>
        </div>
        <button class="switch" id="setNotesEnabledSwitch" role="switch" aria-checked="${!!state.notesEnabled}"></button>
      </div>
      <div class="settings-row">
        <div>
          <div class="row-title">Дедлайны</div>
          <div class="row-sub">Подраздел дедлайнов с чек-листами и уведомлениями в Дневнике</div>
        </div>
        <button class="switch" id="setDeadlinesEnabledSwitch" role="switch" aria-checked="${!!state.deadlinesEnabled}"></button>
      </div>
      <div class="settings-row">
        <div>
          <div class="row-title">Засчитывать Б и У в дневнике</div>
          <div class="row-sub">Считать болезнь и уважительную как посещение</div>
        </div>
        <button class="switch" id="setExcusedSwitch" role="switch" aria-checked="${!!state.countExcusedAsAttended}"></button>
      </div>
      <div class="settings-row">
        <div>
          <div class="row-title">Разделять сообщения по датам</div>
          <div class="row-sub">Показывать разделители с датой в сообщениях и файлах</div>
        </div>
        <button class="switch" id="setGroupMsgDateSwitch" role="switch" aria-checked="${!!state.groupMessagesByDate}"></button>
      </div>
      ${(state.notesEnabled || state.deadlinesEnabled) ? `
      <div class="settings-row tap" id="openNotesBackupRow">
        <div>
          <div class="row-title">Резервная копия заметок</div>
          <div class="row-sub">Экспорт или перенос заметок и дедлайнов</div>
        </div>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:var(--text-muted)"><path d="m9 18 6-6-6-6"/></svg>
      </div>` : ''}
    </div>
<div class="section-label"><span>Синхронизация</span></div>
    <div class="settings-group">
      <div class="settings-row tap" id="syncAllRow">
        <div>
          <div class="row-title">Синхронизировать всё</div>
          <div class="row-sub">${state.scanningSemester && state.scanStatus ? escapeHtml(state.scanStatus) : 'Расписание семестра, дневник, сообщения и файлы'}</div>
        </div>
      </div>
      <div class="settings-row" style="flex-direction:column;align-items:stretch;">
        <div>
          <div class="row-title">Частота фонового обновления</div>
          <div class="row-sub">Как часто обновлять пары, дневник и сообщения днём (07:00–23:00)</div>
        </div>
        <div class="chip-group">
          ${[
            { key: '0.5', label: '30 мин (~32×)' },
            { key: '1', label: '1 ч (~16×)' },
            { key: '2', label: '2 ч (~8×)' },
            { key: '4', label: '4 ч (~4×)' },
            { key: '8', label: '2×/день' },
            { key: '0', label: 'Вручную' }
          ].map((opt) =>
            `<button class="toggle-chip ${String(state.autoUpdateHours || '2') === opt.key ? 'active' : ''}" data-sync-freq="${opt.key}">${opt.label}</button>`
          ).join('')}
        </div>
      </div>
      ${IS_IOS_BRIDGE ? `
      <div class="settings-row tap" id="iosOpenSetupRow">
        <div>
          <div class="row-title">Фоновая автоотметка iPhone</div>
          <div class="row-sub">Опциональная Apple-команда для отметки при закрытом приложении</div>
        </div>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:var(--text-muted)"><path d="m9 18 6-6-6-6"/></svg>
      </div>
      ` : ''}
    </div>

    <div class="section-label"><span>Внешний вид</span></div>
    <div class="settings-group" style="padding:12px;">
      <div class="segment three">
        <div class="seg-indicator" id="themeSegIndicator" style="transform:translate3d(${themeIdx * 100}%, 0, 0)"></div>
        <button class="seg-btn ${state.themeMode === 'light' ? 'active' : ''}" data-theme-opt="light">Светлая</button>
        <button class="seg-btn ${state.themeMode === 'dark' ? 'active' : ''}" data-theme-opt="dark">Тёмная</button>
        <button class="seg-btn ${state.themeMode === 'auto' ? 'active' : ''}" data-theme-opt="auto">Авто</button>
      </div>
      ${state.ivt2612Unlocked ? `
      <div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--border);">
        <div style="display:flex;align-items:center;justify-content:space-between;">
          <span class="row-title" style="font-size:13px;">Акцент</span>
          <span class="badge accent">ИВТ-2612</span>
        </div>
        <div class="accent-swatches">
          ${Object.keys(ACCENT_PRESETS).map((k) => `
            <button type="button" class="accent-swatch ${(state.accentPreset || 'purple') === k ? 'active' : ''}" data-accent-pick="${k}" title="${ACCENT_PRESETS[k].name}" style="background:${ACCENT_PRESETS[k].light[0]};"></button>
          `).join('')}
        </div>
      </div>
      ` : ''}
    </div>

    ${devSectionHtml}

    <div class="section-label"><span>О проекте</span></div>
    <div class="settings-group">
      <div class="settings-row tap" id="checkUpdatesRow">
        <div>
          <div class="row-title">Обновления</div>
          <div class="row-sub tabular">${
            state.updateInfo && state.updateInfo.hasUpdate
              ? ((state.updateInfo.isTestRepo || state.updateInfo.isFallback)
                  ? `Тестовая сборка v${escapeHtml(state.updateInfo.latestVersion)}`
                  : `Доступна новая версия v${escapeHtml(state.updateInfo.latestVersion)}`)
              : `Текущая версия v${escapeHtml((state.updateInfo && state.updateInfo.currentVersion) || APP_BUILD)}`
          }</div>
        </div>
        <span class="badge ${
          state.updateInfo && state.updateInfo.hasUpdate
            ? ((state.updateInfo.isTestRepo || state.updateInfo.isFallback) ? 'warn' : 'accent')
            : ''
        }">${
          state.updateInfo && state.updateInfo.hasUpdate
            ? ((state.updateInfo.isTestRepo || state.updateInfo.isFallback) ? 'Тест' : 'Обновить')
            : 'Проверить'
        }</span>
      </div>
      <div class="settings-row tap" id="openWelcomeRow">
        <div>
          <div class="row-title">Приветственный экран</div>
          <div class="row-sub">Как работает, безопасность и FAQ</div>
        </div>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:var(--text-muted)"><path d="m9 18 6-6-6-6"/></svg>
      </div>
      <div class="settings-row tap" id="openCreditsRow">
        <div>
          <div class="row-title">О приложении</div>
          <div class="row-sub">Pulse ${APP_VERSION} · СПбГУТ</div>
        </div>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:var(--text-muted)"><path d="m9 18 6-6-6-6"/></svg>
      </div>
    </div>
  `;

  $('accountCard').addEventListener('click', openAccountSheet);
  $('openRulesRow').addEventListener('click', openSubjectRulesSheet);
  $('openSubgroupsRow').addEventListener('click', () => openSubgroupsSheet(false));
  $('openCheckIntervalRow').addEventListener('click', openCheckIntervalWheelSheet);
  $('setAutoSwitch').addEventListener('click', toggleMasterAutoCheck);
  $('setExcusedSwitch').addEventListener('click', () => {
    state.countExcusedAsAttended = !state.countExcusedAsAttended;
    saveState();
    renderDiary();
    renderSettings();
    showToast(state.countExcusedAsAttended ? 'Б и У засчитываются как посещение' : 'Учитываются только реальные посещения');
  });
  $('setGroupMsgDateSwitch').addEventListener('click', () => {
    state.groupMessagesByDate = !state.groupMessagesByDate;
    saveState();
    renderMessages();
    renderSettings();
    showToast(state.groupMessagesByDate ? 'Разделители по датам включены' : 'Разделители по датам выключены');
  });
  $('setNotesEnabledSwitch').addEventListener('click', () => {
    state.notesEnabled = !state.notesEnabled;
    saveState();
    renderToday();
    renderSchedule();
    renderDiary();
    renderSettings();
    showToast(state.notesEnabled ? 'Заметки включены' : 'Заметки скрыты');
  });
  $('setDeadlinesEnabledSwitch').addEventListener('click', () => {
    state.deadlinesEnabled = !state.deadlinesEnabled;
    if (!state.deadlinesEnabled) state.diarySubTab = 'performance';
    saveState();
    renderDiary();
    renderSettings();
    showToast(state.deadlinesEnabled ? 'Дедлайны включены' : 'Дедлайны скрыты');
  });
  const backupRow = $('openNotesBackupRow');
  if (backupRow) backupRow.addEventListener('click', openNotesBackupSheet);

  container.querySelectorAll('[data-delay-chip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.autoDelay = btn.dataset.delayChip;
      persistPulseSettingsToBridge();
      renderSettings();
      showToast('Задержка обновлена');
    });
  });

  container.querySelectorAll('[data-sync-freq]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.autoUpdateHours = btn.dataset.syncFreq;
      saveState();
      if (HAS_BRIDGE && window.AndroidBridge && typeof window.AndroidBridge.saveAutoUpdateHours === 'function') {
        try { window.AndroidBridge.saveAutoUpdateHours(state.autoUpdateHours); } catch (e) {}
      }
      renderSettings();
      showToast('Частота обновлений сохранена');
    });
  });

  container.querySelectorAll('[data-theme-opt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.themeMode = btn.dataset.themeOpt;
      persistPulseSettingsToBridge();
      applyTheme();
      renderSettings();
    });
  });

  container.querySelectorAll('[data-accent-pick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.accentPreset = btn.dataset.accentPick;
      saveState();
      applyTheme();
      renderSettings();
      showToast(`Акцент: ${ACCENT_PRESETS[state.accentPreset].name}`);
    });
  });

  $('syncAllRow').addEventListener('click', () => {
    if (!requireBackendConnected()) return;
    window.AndroidBridge.syncAll();
    showToast('Синхронизация с ЛК...');
  });
  const iosSetupRow = $('iosOpenSetupRow');
  if (iosSetupRow) iosSetupRow.addEventListener('click', () => { window.location.href = './setup.html'; });
  const devRow = $('openDevMenuRow');
  if (devRow) devRow.addEventListener('click', openDeveloperMenuSheet);
  const updRow = $('checkUpdatesRow');
  if (updRow) {
    updRow.addEventListener('click', () => {
      if (state.updateInfo && state.updateInfo.hasUpdate) {
        openUpdateSheet();
        return;
      }
      if (HAS_BRIDGE && window.AndroidBridge.checkForUpdatesNow) {
        window.AndroidBridge.checkForUpdatesNow();
        showToast('Проверяем обновления на GitHub...');
        setTimeout(() => {
          syncFromAndroid(false);
          openUpdateSheet();
        }, 2000);
      } else {
        openUpdateSheet();
      }
    });
  }
  $('openWelcomeRow').addEventListener('click', () => openOnboarding(false));
  $('openCreditsRow').addEventListener('click', openCreditsSheet);
}

/* ===== SECRET DEVELOPER MENU & PASSWORD PROMPT ===== */
function openDevPasswordSheet() {
  openSheet(`
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:6px;">
      <div class="pillar-icon accent" style="width:34px;height:34px;border-radius:11px;">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>
      </div>
      <div>
        <div class="sheet-title" style="margin-bottom:0;">Доступ разработчика</div>
        <div class="row-sub" style="margin-top:1px;">Введите секретный пароль для разблокировки</div>
      </div>
    </div>

    <form id="devPassForm" style="margin-top:14px;">
      <div class="field">
        <label for="devPassInput">Секретный пароль</label>
        <div class="field-input-wrap" id="devPassWrap">
          <input id="devPassInput" class="with-eye" type="password" autocomplete="off" placeholder="Введите пароль..." />
          <button type="button" class="field-eye" id="toggleDevPassEye" aria-label="Показать пароль">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
          </button>
        </div>
        <div class="field-error" id="devPassError"></div>
      </div>
      <div style="display:flex;gap:8px;margin-top:6px;">
        <button type="button" class="full-btn secondary" id="cancelDevPassBtn" style="flex:1;">Отмена</button>
        <button type="submit" class="full-btn accent" style="flex:1.4;">Разблокировать</button>
      </div>
    </form>
  `);

  const input = $('devPassInput');
  const errEl = $('devPassError');
  const wrap = $('devPassWrap');
  setTimeout(() => input.focus(), 120);

  $('toggleDevPassEye').addEventListener('click', () => {
    input.type = input.type === 'password' ? 'text' : 'password';
  });

  $('cancelDevPassBtn').addEventListener('click', openCreditsSheet);

  $('devPassForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const val = input.value;
    if (val === DEV_SECRET_PASSWORD) {
      state.devModeUnlocked = true;
      saveState();
      renderSettings();
      showToast('Меню разработчика разблокировано', 'success');
      openDeveloperMenuSheet();
      const grp = $('devMenuGroup');
      if (grp) grp.classList.add('unlock-glow');
    } else if (val === EASTER_EGG_PASSWORD) {
      openBigDiscsEasterEggSheet();
    } else if (val.trim().toUpperCase() === IVT_BONUS_PASSWORD) {
      state.ivt2612Unlocked = true;
      saveState();
      applyTheme();
      renderSettings();
      openIvtBonusSheet();
    } else {
      input.classList.add('is-error');
      errEl.textContent = 'Неверный пароль. Проверьте регистр символов.';
      wrap.classList.remove('shake');
      void wrap.offsetWidth;
      wrap.classList.add('shake');
      input.select();
    }
  });

  input.addEventListener('input', () => {
    input.classList.remove('is-error');
    errEl.textContent = '';
  });
}
function openBigDiscsEasterEggSheet() {
  openSheet(`
    <div class="discs-stage" aria-hidden="true">
      <div class="big-disc"></div>
      <div class="big-disc disc-reverse"></div>
    </div>
    <div class="discs-caption">Он крутил большие диски</div>
    <button class="full-btn secondary" id="closeDiscsEggBtn">Закрыть</button>
  `);
  $('closeDiscsEggBtn').addEventListener('click', closeSheet);
}

function openIvtBonusSheet() {
  openSheet(`
    <div style="display:flex;flex-direction:column;align-items:center;text-align:center;padding:8px 0 12px;">
      <div class="hero-emblem" style="width:54px;height:54px;border-radius:18px;margin-bottom:12px;">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
      </div>
      <span class="badge accent" style="margin-bottom:8px;">ИВТ-2612 · Бонус</span>
      <div class="sheet-title" style="margin-bottom:4px;">Свои люди на пульсе</div>
      <div class="sheet-sub" style="margin-bottom:0;">Открыты расширенные лимиты и кастомизация</div>
    </div>
    <div class="settings-group">
      <div class="settings-row">
        <div>
          <div class="row-title">Заметки «Весь день»</div>
          <div class="row-sub">Лимит увеличен с 1 до 2 заметок в шторке</div>
        </div>
        <span class="badge accent">×2</span>
      </div>
      <div class="settings-row">
        <div>
          <div class="row-title">Длина в шторке</div>
          <div class="row-sub">До 200 символов вместо 100</div>
        </div>
        <span class="badge accent">200</span>
      </div>
      <div class="settings-row">
        <div>
          <div class="row-title">Цвета акцента и бейдж</div>
          <div class="row-sub">Выбор палитры в Настройках и значок ИВТ-2612</div>
        </div>
        <span class="badge success">Вкл</span>
      </div>
      <div class="settings-row tap" id="ivtFlameColorRow">
        <div>
          <div class="row-title">Цвет ультра-огня дедлайнов 🔥</div>
          <div class="row-sub">Выбор любого цвета пламени в разделе «Дедлайны»</div>
        </div>
        <span class="badge accent">Выбрать</span>
      </div>
    </div>
    <button class="full-btn accent" id="closeIvtBonusBtn">Круто</button>
  `);
  $('ivtFlameColorRow').addEventListener('click', openFlameColorPickerSheet);
  $('closeIvtBonusBtn').addEventListener('click', closeSheet);
}
function openDeveloperMenuSheet() {
  const logsArr = Array.isArray(state.logs) ? state.logs : [];
  const logsHtml = logsArr.length
    ? logsArr.slice(-60).reverse().map((l) => `<div class="log-line">${escapeHtml(l)}</div>`).join('')
    : '<div style="color:var(--text-muted);text-align:center;padding:18px 0;">Журнал событий пуст</div>';

  openSheet(`
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:4px;">
      <div class="sheet-title" style="margin-bottom:0;">Меню разработчика</div>
      <span class="badge accent">DEV</span>
    </div>
    <div class="sheet-sub">Диагностика службы, логи и системные инструменты</div>

    <div class="settings-group">
      <div class="settings-row">
        <div>
          <div class="row-title">AndroidBridge</div>
          <div class="row-sub">Нативный мост с фоновой службой</div>
        </div>
        <span class="badge ${HAS_BRIDGE ? 'success' : 'warn'}">${HAS_BRIDGE ? 'Подключён' : 'Отсутствует'}</span>
      </div>
      <div class="settings-row">
        <div>
          <div class="row-title">Статус демона</div>
          <div class="row-sub">${escapeHtml(state.daemonStatus || 'Нет данных от службы')}</div>
        </div>
        <span class="badge ${state.autoCheckEnabled ? 'accent' : ''}">${state.autoCheckEnabled ? 'ON' : 'OFF'}</span>
      </div>
      <div class="settings-row">
        <div>
          <div class="row-title">Кеш данных</div>
          <div class="row-sub tabular">Пары: ${state.todayClasses.length} · Недели: ${Object.keys(state.semesterWeeks).length} · Предметы: ${SUBJECT_CATALOG.length}</div>
        </div>
      </div>
    </div>

    <div class="section-label">
      <span>Журнал событий (${logsArr.length})</span>
      <button class="pill-btn" id="copyLogsBtn" style="height:26px;font-size:11px;padding:0 10px;">Копировать</button>
    </div>
    <div class="log-console" id="devLogConsole">${logsHtml}</div>

    ${IS_IOS_BRIDGE ? `
    <div class="field" style="margin-bottom:10px;">
      <label for="devProxyUrlInput">Свой прокси-URL (Cloudflare Worker)</label>
      <div style="display:flex;gap:8px;">
        <input id="devProxyUrlInput" type="url" placeholder="https://my-worker.workers.dev" value="${escapeHtml(bridgeRead('getCustomProxyUrl', ''))}" style="flex:1;" />
        <button type="button" class="pill-btn" id="devSaveProxyBtn" style="height:40px;padding:0 14px;">Сохранить</button>
      </div>
    </div>
    ` : ''}

    <div style="display:flex;flex-direction:column;gap:8px;">
      <button class="full-btn secondary" id="devTestNotifBtn">Тест пуша</button>
      <button class="full-btn secondary" id="devForceSyncBtn">Синхронизация</button>
      <button class="full-btn secondary" id="devResetOnboardBtn">Приветствие</button>
      <button class="full-btn danger" id="devLockBtn">Скрыть</button>
    </div>
  `);

  $('copyLogsBtn').addEventListener('click', () => {
    if (!logsArr.length) {
      showToast('Логи пусты');
      return;
    }
    copyTextSafe(logsArr.join('\n'));
  });

  const saveProxyBtn = $('devSaveProxyBtn');
  if (saveProxyBtn) {
    saveProxyBtn.addEventListener('click', () => {
      const val = ($('devProxyUrlInput') ? $('devProxyUrlInput').value : '').trim();
      if (window.AndroidBridge && typeof window.AndroidBridge.setCustomProxyUrl === 'function') {
        window.AndroidBridge.setCustomProxyUrl(val);
        showToast(val ? 'Прокси-URL сохранён' : 'Сброшено на стандартный прокси', 'success');
      }
    });
  }

  $('devTestNotifBtn').addEventListener('click', () => {
    if (!HAS_BRIDGE) {
      showToast('AndroidBridge не подключён', 'error');
      return;
    }
    try { window.AndroidBridge.testNotifNow(); } catch (e) {}
    showToast('Тестовое уведомление отправлено', 'success');
  });

  $('devForceSyncBtn').addEventListener('click', () => {
    if (!HAS_BRIDGE) {
      showToast('AndroidBridge не подключён', 'error');
      return;
    }
    try { window.AndroidBridge.syncAll(); } catch (e) {}
    syncFromAndroid(true);
    openDeveloperMenuSheet();
    showToast('Принудительная синхронизация запущена');
  });

  $('devResetOnboardBtn').addEventListener('click', () => {
    state.onboardingSeen = false;
    saveState();
    closeSheet();
    openOnboarding(false);
  });

  $('devLockBtn').addEventListener('click', () => {
    state.devModeUnlocked = false;
    saveState();
    renderSettings();
    closeSheet();
    showToast('Меню разработчика скрыто');
  });
}

function openSubjectRulesSheet() {
  if (!SUBJECT_CATALOG.length) {
    openSheet(`
      <div class="sheet-title">Правила по предметам</div>
      <div class="sheet-sub">Список предметов формируется автоматически после загрузки семестра</div>
      <div class="empty-day" style="padding:20px 8px;">
        <strong>Каталог предметов пуст</strong>
        <span>${HAS_BRIDGE ? 'Сначала загрузите расписание семестра из ЛК' : 'Подключите Android-приложение для синхронизации'}</span>
      </div>
      ${HAS_BRIDGE ? '<button class="full-btn" id="rulesScanBtn">Загрузить семестр</button>' : '<button class="full-btn secondary" id="rulesCloseBtn">Понятно</button>'}
    `);
    const scanBtn = $('rulesScanBtn');
    if (scanBtn) {
      scanBtn.addEventListener('click', () => {
        closeSheet();
        if (!requireBackendConnected()) return;
        window.AndroidBridge.scanSemesterNow('', '', '', '');
        showToast('Загрузка расписания семестра...');
      });
    }
    const closeBtn = $('rulesCloseBtn');
    if (closeBtn) closeBtn.addEventListener('click', closeSheet);
    return;
  }

  const cardsHtml = SUBJECT_CATALOG.map((subj) => {
    const allOn = subj.types.every((t) => isSubjectTypeAuto(subj.name, t));
    const pillsHtml = subj.types.map((t) => {
      const on = isSubjectTypeAuto(subj.name, t);
      const tKey = getTypeKey(t);
      return `
        <button class="toggle-chip c-${tKey} ${on ? 'active' : ''}" data-rule-subj="${escapeHtml(subj.name)}" data-rule-type="${escapeHtml(t)}">
          <span class="color-dot dot-${tKey}"></span>${escapeHtml(t)}
        </button>
      `;
    }).join('');

    return `
      <div class="rule-card">
        <div class="rule-head">
          <span class="rule-title">${escapeHtml(subj.name)}</span>
          <button class="switch" role="switch" aria-checked="${allOn}" data-rule-all="${escapeHtml(subj.name)}" style="transform:scale(0.84);transform-origin:right center;"></button>
        </div>
        <div class="rule-pills">${pillsHtml}</div>
      </div>
    `;
  }).join('');

  openSheet(`
    <div class="sheet-title">Правила по предметам</div>
    <div class="sheet-sub">Выберите, на каких типах пар отмечаться автоматически</div>
    <div class="preset-row">
      <button class="pill-btn" id="presetAllOn">Все вкл</button>
      <button class="pill-btn" id="presetLecturesOnly">Лекции</button>
      <button class="pill-btn" id="presetAllOff">Все выкл</button>
    </div>
    ${cardsHtml}
  `);

  $('presetAllOn').addEventListener('click', () => {
    SUBJECT_CATALOG.forEach((s) => s.types.forEach((t) => setSubjectTypeRule(s.name, t, true)));
    syncAfterRulesChange();
    openSubjectRulesSheet();
    showToast('Включены все пары');
  });

  $('presetLecturesOnly').addEventListener('click', () => {
    SUBJECT_CATALOG.forEach((s) => s.types.forEach((t) => setSubjectTypeRule(s.name, t, t === 'Лекция')));
    syncAfterRulesChange();
    openSubjectRulesSheet();
    showToast('Оставлены только лекции');
  });

  $('presetAllOff').addEventListener('click', () => {
    SUBJECT_CATALOG.forEach((s) => s.types.forEach((t) => setSubjectTypeRule(s.name, t, false)));
    syncAfterRulesChange();
    openSubjectRulesSheet();
    showToast('Автоотметка по предметам выключена');
  });

  $('sheetContent').querySelectorAll('[data-rule-subj]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const subj = btn.dataset.ruleSubj;
      const type = btn.dataset.ruleType;
      setSubjectTypeRule(subj, type, !isSubjectTypeAuto(subj, type));
      syncAfterRulesChange();
      openSubjectRulesSheet();
    });
  });

  $('sheetContent').querySelectorAll('[data-rule-all]').forEach((sw) => {
    sw.addEventListener('click', () => {
      const name = sw.dataset.ruleAll;
      const subj = SUBJECT_CATALOG.find((s) => s.name === name);
      if (!subj) return;
      const allOn = subj.types.every((t) => isSubjectTypeAuto(name, t));
      subj.types.forEach((t) => setSubjectTypeRule(name, t, !allOn));
      syncAfterRulesChange();
      openSubjectRulesSheet();
    });
  });
}

function syncAfterRulesChange() {
  renderSettings();
  renderToday();
  renderSchedule();
}

function handleLoginResult(success, errorMsg) {
  if (loginAttempt.timeoutId) {
    clearTimeout(loginAttempt.timeoutId);
    loginAttempt.timeoutId = null;
  }
  loginAttempt.pending = false;

  const submitBtn = $('loginSubmitBtn');
  const errEl = $('loginError');
  if (submitBtn) {
    submitBtn.disabled = false;
    submitBtn.innerHTML = 'Войти и синхронизировать';
  }

  if (success) {
    if ($('loginForm')) closeSheet();
    const welcomeName = getRealInitials(state.account.name) ? `, ${state.account.name.split(' ')[0]}` : '';
    showToast(`Вход выполнен успешно${welcomeName}`, 'success');
  } else {
    const msg = errorMsg || 'Не удалось войти. Проверьте логин и пароль.';
    showToast(msg, 'error');
    if (errEl) {
      errEl.textContent = msg;
      const formEl = $('loginForm');
      if (formEl) {
        formEl.classList.remove('shake');
        void formEl.offsetWidth;
        formEl.classList.add('shake');
      }
    }
  }
}

window.onPulseLoginResult = handleLoginResult;

function openAccountSheet() {
  const acc = state.account;
  if (acc.loggedIn) {
    openSheet(`
      <div class="sheet-title">${escapeHtml(acc.name || 'Аккаунт ЛК СПбГУТ')}</div>
      <div class="sheet-sub">${escapeHtml((acc.group ? acc.group + ' · ' : '') + (acc.email || ''))}</div>
      <div class="settings-group">
        <div class="settings-row">
          <div><div class="row-title">Статус</div><div class="row-sub">Данные хранятся локально на устройстве</div></div>
          <span class="badge accent">Подключён</span>
        </div>
      </div>
      <button class="full-btn danger" id="logoutBtn">Выйти из аккаунта</button>
    `);
    $('logoutBtn').addEventListener('click', () => {
      confirmDeleteAction({
        title: 'Выйти из аккаунта?',
        message: 'Автоотметка остановится, а локальный кеш расписания и сообщений будет очищен.',
        confirmLabel: 'Выйти',
        onConfirm: () => {
          if (HAS_BRIDGE) {
            try { window.AndroidBridge.logoutAccount(); } catch (e) {}
          }
          state.account = { loggedIn: false, name: '', group: '', email: '' };
          state.autoCheckEnabled = false;
          state.todayClasses = [];
          state.semesterWeeks = {};
          state.messages = [];
          state.groupFiles = [];
          state.diary = [];
          SUBJECT_CATALOG = [];
          renderAllViews();
          closeSheet();
          showToast('Вы вышли из аккаунта');
        }
      });
    });
  } else {
    openSheet(`
      <div class="sheet-title">Вход в ЛК СПбГУТ</div>
      <div class="sheet-sub">Данные хранятся только на вашем устройстве</div>
      <form id="loginForm">
        <div class="field">
          <label for="loginEmail">Логин или почта от lk.sut.ru</label>
          <input id="loginEmail" type="text" required placeholder="student@sut.ru" value="${escapeHtml(acc.email || '')}" />
        </div>
        <div class="field">
          <label for="loginPass">Пароль</label>
          <input id="loginPass" type="password" required placeholder="••••••••" />
        </div>
        <div class="field-error" id="loginError"></div>
        <button type="submit" class="full-btn" id="loginSubmitBtn" style="margin-top:6px;">Войти и синхронизировать</button>
        <div class="row-sub" style="margin-top:10px;line-height:1.45;text-align:center;">Если сервер lk.sut.ru перегружен и вход не прошёл с первого раза — просто нажмите «Войти» ещё раз. После входа начнётся загрузка расписания.</div>
      </form>
    `);
    $('loginForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const errEl = $('loginError');
      if (errEl) errEl.textContent = '';
      if (!HAS_BRIDGE) {
        handleLoginResult(false, 'Вход доступен только внутри Android-приложения');
        return;
      }
      const email = $('loginEmail').value.trim();
      const pass = $('loginPass').value.trim();
      if (!email || !pass) return;

      const btn = $('loginSubmitBtn');
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<span class="spinner"></span>Подключение...';
      }

      if (loginAttempt.timeoutId) clearTimeout(loginAttempt.timeoutId);
      loginAttempt = {
        pending: true,
        startedAt: Date.now(),
        prevLogCount: Array.isArray(state.logs) ? state.logs.length : 0,
        timeoutId: setTimeout(() => {
          if (loginAttempt.pending && !state.account.loggedIn) {
            handleLoginResult(false, 'Сервер lk.sut.ru не ответил вовремя (возможно, перегружен). Попробуйте войти ещё раз.');
          }
        }, 15000)
      };

      try {
        const res = window.AndroidBridge.loginAccount(email, pass);
        if (res === false) {
          handleLoginResult(false, 'Неверный логин или пароль');
          return;
        }
        if (typeof res === 'string' && /(error|fail|ошибк|неверн)/i.test(res)) {
          handleLoginResult(false, res);
          return;
        }
      } catch (err) {
        handleLoginResult(false, 'Ошибка при обращении к службе входа');
        return;
      }

      showToast('Проверка данных в lk.sut.ru...');
      setTimeout(() => syncFromAndroid(true), 700);
      setTimeout(() => { if (loginAttempt.pending) syncFromAndroid(true); }, 1800);
      setTimeout(() => { if (loginAttempt.pending) syncFromAndroid(true); }, 3500);
    });
  }
}
function openExternalLink(url) {
  if (!url) return;
  if (HAS_BRIDGE && window.AndroidBridge && typeof window.AndroidBridge.openExternalUrl === 'function') {
    try {
      window.AndroidBridge.openExternalUrl(url);
      return;
    } catch (e) {}
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

function shouldShowStarBanner() {
  if (!state.account.loggedIn) return false;
  const now = Date.now();
  if (!state.firstSeenAt) {
    state.firstSeenAt = now;
    saveState();
    return false;
  }
  if (now - state.firstSeenAt < STAR_FIRST_DELAY_MS) return false;
  if (state.starLastDismissedAt && (now - state.starLastDismissedAt) < STAR_COOLDOWN_MS) return false;
  return true;
}

function dismissStarBanner() {
  state.starLastDismissedAt = Date.now();
  saveState();
  renderToday();
}

function openUpdateSheet() {
  const u = state.updateInfo || {};
  const curVer = u.currentVersion || APP_BUILD;
  const latestVer = u.latestVersion || curVer;
  const isTest = !!(u.isTestRepo || u.isFallback);
  const sourceNote = isTest
    ? `Тестовый репозиторий (${u.sourceRepo || 'g1tm4estr0/bonch-autocheck'})`
    : `Основной репозиторий (${u.sourceRepo || 'Daniitl/bonch-autocheck'})`;
  const testWarnHtml = isTest
    ? `<div class="beta-notice"><span>⚠️</span><span>Это тестовая сборка из второго репозитория. В ней могут быть нестабильные изменения — устанавливайте, если готовы тестировать обновления раньше основного релиза.</span></div>`
    : '';
  const notesHtml = u.releaseNotes
    ? `<div style="padding:12px 14px;border-radius:14px;background:var(--surface);border:1px solid var(--border);font-size:12.5px;line-height:1.45;color:var(--text-secondary);white-space:pre-wrap;margin-bottom:14px;max-height:180px;overflow-y:auto;">${escapeHtml(u.releaseNotes)}</div>`
    : '';

  if (u.hasUpdate) {
    openSheet(`
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:4px;">
        <div class="sheet-title" style="margin-bottom:0;">${isTest ? 'Тестовая сборка' : 'Доступно обновление'}</div>
        <span class="badge ${isTest ? 'warn' : 'accent'} tabular">v${escapeHtml(latestVer)}</span>
      </div>
      <div class="sheet-sub">${escapeHtml(sourceNote)} · текущая v${escapeHtml(curVer)}</div>
      ${testWarnHtml}
      ${notesHtml}
      <div style="display:flex;flex-direction:column;gap:8px;">
        <button class="full-btn ${isTest ? 'secondary' : 'accent'}" id="downloadApkBtn">${isTest ? 'Скачать тестовый APK' : 'Скачать APK'}</button>
        <button class="full-btn secondary" id="openReleasePageBtn">GitHub</button>
        ${isTest ? '' : '<button class="full-btn secondary" id="dismissUpdateBtn">Позже</button>'}
      </div>
    `);
    $('downloadApkBtn').addEventListener('click', () => {
      if (HAS_BRIDGE && window.AndroidBridge.downloadAndInstallUpdate) {
        const ok = window.AndroidBridge.downloadAndInstallUpdate(u.apkUrl || '', u.apkName || '', u.releaseUrl || PRIMARY_REPO_URL + '/releases');
        closeSheet();
        showToast(ok ? 'Загрузка APK началась — откройте уведомление после скачивания' : 'Не удалось начать загрузку', ok ? 'success' : 'error');
      } else {
        openExternalLink(u.apkUrl || u.releaseUrl || PRIMARY_REPO_URL + '/releases');
        closeSheet();
      }
    });

    $('openReleasePageBtn').addEventListener('click', () => {
      openExternalLink(u.releaseUrl || PRIMARY_REPO_URL + '/releases');
    });

    const dismissUpd = $('dismissUpdateBtn');
    if (dismissUpd) {
      dismissUpd.addEventListener('click', () => {
        state.dismissedUpdateVersion = latestVer;
        saveState();
        renderToday();
        closeSheet();
      });
    }
  } else {
    openSheet(`
      <div class="sheet-title">Обновления Pulse</div>
      <div class="sheet-sub tabular">Установлена актуальная версия v${escapeHtml(curVer)}</div>
      <div class="settings-group">
        <div class="settings-row">
          <div>
            <div class="row-title">Источники проверки</div>
            <div class="row-sub">1. Daniitl/bonch-autocheck (основной)<br/>2. g1tm4estr0/bonch-autocheck (тестовый)</div>
          </div>
        </div>
      </div>
      <button class="full-btn secondary" id="recheckUpdateBtn">Проверить ещё раз</button>
    `);

    $('recheckUpdateBtn').addEventListener('click', () => {
      if (HAS_BRIDGE && window.AndroidBridge.checkForUpdatesNow) {
        window.AndroidBridge.checkForUpdatesNow();
        showToast('Проверяем GitHub...');
        setTimeout(() => {
          syncFromAndroid(false);
          if (state.updateInfo && state.updateInfo.hasUpdate) openUpdateSheet();
          else showToast('У вас последняя версия', 'success');
        }, 2200);
      }
    });
  }
}
function openCreditsSheet() {
  versionTapCount = 0;
  openSheet(`
    <div class="sheet-title">Pulse · Автоотметка</div>
    <div class="sheet-sub">Минималистичный клиент для ЛК СПбГУТ</div>
    <div class="settings-group">
      <div class="settings-row tap" id="aboutVersionRow">
        <div>
          <div class="row-title">Версия</div>
          <div class="row-sub">${APP_VERSION} · Android Native Service + WebView</div>
        </div>
        <span class="badge accent tabular">${APP_BUILD}</span>
      </div>
    </div>

    <div class="section-label"><span>Разработчики</span></div>
    <div class="settings-group">
      ${renderCreditsRowsHtml()}
    </div>

    <div class="section-label"><span>Поддержать проект ⭐</span></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
      <button type="button" class="pill-btn" style="flex:1;" data-credits-star="${PRIMARY_REPO_URL}">⭐ Основной (Daniitl)</button>
      <button type="button" class="pill-btn" style="flex:1;" data-credits-star="${FALLBACK_REPO_URL}">⭐ Тестовый (g1tm4estr0)</button>
    </div>

    <button class="full-btn secondary" id="closeCreditsBtn">Готово</button>
  `);

  $('aboutVersionRow').addEventListener('click', () => {
    if (state.devModeUnlocked) {
      showToast('Меню разработчика уже открыто');
      openDeveloperMenuSheet();
      return;
    }
    clearTimeout(versionTapTimer);
    versionTapCount += 1;
    versionTapTimer = setTimeout(() => { versionTapCount = 0; }, 2200);

    const left = DEV_TAP_THRESHOLD - versionTapCount;
    if (left > 0 && versionTapCount >= 3) {
      showToast(`До режима разработчика: ${left}`);
    } else if (left <= 0) {
      versionTapCount = 0;
      openDevPasswordSheet();
    }
  });
  $('sheetContent').querySelectorAll('[data-credits-star]').forEach((btn) => {
    btn.addEventListener('click', () => openExternalLink(btn.dataset.creditsStar));
  });
  $('closeCreditsBtn').addEventListener('click', closeSheet);
}

function openNotesBackupSheet() {
  const payload = {
    dayNotes: state.dayNotes || {},
    subjectNotes: state.subjectNotes || {},
    deadlines: state.deadlines || []
  };
  const jsonStr = JSON.stringify(payload, null, 2);
  const totalNotes = Object.values(state.dayNotes || {}).reduce((acc, a) => acc + (Array.isArray(a) ? a.length : 0), 0)
    + Object.keys(state.subjectNotes || {}).length
    + (Array.isArray(state.deadlines) ? state.deadlines.length : 0);
  openSheet(`
    <div class="sheet-title">Резервная копия заметок</div>
    <div class="sheet-sub">Сохранено заметок: ${totalNotes}. Заметки хранятся в памяти приложения и сохраняются при обычных обновлениях.</div>
    <div style="display:flex;gap:8px;margin-bottom:14px;">
      <button type="button" class="full-btn secondary" id="copyNotesBackupBtn" style="flex:1;height:40px;font-size:13px;">Копировать JSON</button>
    </div>
    <div class="field">
      <label for="importNotesArea">Восстановить из JSON</label>
      <textarea id="importNotesArea" placeholder='Вставьте ранее скопированный JSON заметок...'></textarea>
    </div>
    <button type="button" class="full-btn accent" id="applyImportNotesBtn">Импортировать заметки</button>
  `);

  $('copyNotesBackupBtn').addEventListener('click', () => copyTextSafe(jsonStr));
  $('applyImportNotesBtn').addEventListener('click', () => {
    const raw = $('importNotesArea').value.trim();
    const parsed = safeParse(raw, null);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      showToast('Некорректный формат JSON', 'error');
      return;
    }
    if (parsed.dayNotes || parsed.subjectNotes || parsed.deadlines) {
      if (parsed.dayNotes && typeof parsed.dayNotes === 'object') {
        state.dayNotes = Object.assign({}, state.dayNotes || {}, parsed.dayNotes);
      }
      if (parsed.subjectNotes && typeof parsed.subjectNotes === 'object') {
        state.subjectNotes = Object.assign({}, state.subjectNotes || {}, parsed.subjectNotes);
      }
      if (Array.isArray(parsed.deadlines)) {
        state.deadlines = parsed.deadlines;
      }
    } else {
      state.dayNotes = Object.assign({}, state.dayNotes || {}, parsed);
    }
    persistDayNotes();
    persistSubjectNotes();
    persistDeadlines();
    renderToday();
    renderSchedule();
    renderDiary();
    closeSheet();
    showToast('Заметки и дедлайны восстановлены', 'success');
  });
}
