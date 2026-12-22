import { db } from './db.js';
import {
  MK_MONTHS,
  addDaysISO,
  buildCycleEntries,
  buildMonthCSV,
  buildMonthGrid,
  buildYearCSV,
  calculateDurationHours,
  calculateMonthStats,
  calculateNightOverlapHours,
  calculateShiftPay,
  calculateYearStats,
  daysBetweenInclusive,
  daysUntilEndOfMonth,
  formatHours,
  formatMKD,
  formatReadableDate,
  formatShortDate,
  getEntryExtraShifts,
  getObservedHolidayInfo,
  getTodayISO,
  parseDateISO
} from './calendar.js';
import { initPWA } from './pwa.js';

const COLOR_SWATCHES = [
  '#3b82f6', '#0ea5e9', '#14b8a6', '#10b981',
  '#f59e0b', '#f97316', '#ef4444', '#ec4899',
  '#8b5cf6', '#6366f1', '#64748b', '#475569'
];

const state = {
  shifts: [],
  entriesMap: new Map(),
  holidaysMap: new Map(),
  templates: [],
  theme: 'dark',
  sundayHourlyRate: 0,
  activeTab: 'calendar',
  statsMode: 'month', // 'month' | 'year'
  viewYear: new Date().getFullYear(),
  viewMonth: new Date().getMonth(),
  // Quick paint
  quickPaintEnabled: false,
  quickPaintSlot: 'primary', // 'primary' | 'extra'
  quickPaintShiftId: 'shift-12-day',
  // Day dialog draft
  dayDraft: {
    date: null,
    primaryShiftId: null,
    extraShifts: [], // [{ shiftId, isOvertime }]
    overtimeHours: 0,
    sundayExtraHours: 0,
    note: '',
    isHoliday: false,
    holidayName: ''
  },
  // Apply cycle draft
  applyDurationMode: '30',
  // Template builder draft
  tplDraftDays: [],
  // Pending import payload & scope ('full' | 'shifts' | 'templates')
  pendingImportPayload: null,
  pendingImportScope: 'full'
};

let toastTimer = null;

function showToast(message) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove('visible');
  }, 2800);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function getShiftById(id) {
  return state.shifts.find((s) => s.id === id) || null;
}

function applyTheme(theme) {
  state.theme = theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', state.theme);
  const meta = document.getElementById('themeColorMeta');
  if (meta) {
    meta.setAttribute('content', state.theme === 'dark' ? '#0f172a' : '#ffffff');
  }
  document.getElementById('themeIconSun')?.classList.toggle('hidden', state.theme === 'light');
  document.getElementById('themeIconMoon')?.classList.toggle('hidden', state.theme === 'dark');
  const settingsThemeBtn = document.getElementById('settingsThemeBtn');
  if (settingsThemeBtn) {
    settingsThemeBtn.textContent = state.theme === 'dark' ? 'Темна' : 'Светла';
  }
}

// Safari fallback for <dialog closedby="any"> per Modern Web Guidance
function attachDialogLightDismissFallbacks() {
  const dialogs = document.querySelectorAll('dialog[closedby="any"]');
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    for (const dialog of dialogs) {
      dialog.addEventListener('click', (event) => {
        if (event.target !== dialog) return;
        const rect = dialog.getBoundingClientRect();
        const isDialogContent =
          rect.top <= event.clientY &&
          event.clientY <= rect.top + rect.height &&
          rect.left <= event.clientX &&
          event.clientX <= rect.left + rect.width;
        if (isDialogContent) return;
        dialog.close();
      });
    }
  }

  document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-close-dialog');
      document.getElementById(id)?.close();
    });
  });
}

// Navigation
function switchTab(tabName) {
  const valid = ['calendar', 'templates', 'shifts', 'stats', 'settings'];
  const target = valid.includes(tabName) ? tabName : 'calendar';
  state.activeTab = target;

  document.querySelectorAll('.tab-view').forEach((view) => {
    view.classList.toggle('active', view.dataset.tab === target);
  });
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.target === target);
  });

  if (target === 'stats') renderStats();
  if (target === 'settings') renderSettingsInfo();
}

function changeMonth(delta) {
  const d = new Date(state.viewYear, state.viewMonth + delta, 1);
  state.viewYear = d.getFullYear();
  state.viewMonth = d.getMonth();
  renderCalendar();
  renderStats();
}

function jumpToToday() {
  const now = new Date();
  state.viewYear = now.getFullYear();
  state.viewMonth = now.getMonth();
  renderCalendar();
  renderStats();
}

// ======================================================
// RENDER: CALENDAR
// ======================================================
function renderCalendar() {
  const monthLabel = `${MK_MONTHS[state.viewMonth]} ${state.viewYear}`;
  document.getElementById('currentMonthLabel').textContent = monthLabel;

  const stats = calculateMonthStats(state.viewYear, state.viewMonth, state.entriesMap, state.shifts, state.holidaysMap, state.sundayHourlyRate);
  document.getElementById('stripRegular').textContent = formatHours(stats.regularHours);
  document.getElementById('stripOvertime').textContent = formatHours(stats.totalOvertimeHours);
  document.getElementById('stripTotal').textContent = formatHours(stats.totalHours);
  document.getElementById('stripDouble').textContent = String(stats.doubleShiftDays);

  // Monthly target working hours bar (Mon-Fri x 8h, excluding weekends & state holidays)
  const targetBar = document.getElementById('calendarTargetBar');
  if (targetBar) {
    const holNote = stats.weekdayHolidaysCount > 0
      ? `, без ${stats.weekdayHolidaysCount} празн.`
      : '';
    const diff = stats.hoursDiffFromTarget;
    const diffClass = diff > 0 ? 'positive' : (diff < 0 ? 'negative' : '');
    const diffLabel = diff > 0
      ? `+${formatHours(diff)} над норма`
      : (diff < 0 ? `${formatHours(diff)} до норма` : 'Точно на норма');
    targetBar.innerHTML = `
      <div class="target-hours-left">
        Потребни часови (Пон–Пет): <strong>${formatHours(stats.targetWorkHours)}</strong>
        <span>(${stats.targetWorkDays} раб. дена × 8ч${escapeHtml(holNote)})</span>
      </div>
      <span class="target-diff-pill ${diffClass}">${escapeHtml(diffLabel)}</span>
    `;
  }

  const gridEl = document.getElementById('calendarGrid');
  const cells = buildMonthGrid(state.viewYear, state.viewMonth);
  const shiftMap = new Map(state.shifts.map((s) => [s.id, s]));

  const html = cells.map((cell) => {
    const entry = state.entriesMap.get(cell.iso);
    const holidayInfo = getObservedHolidayInfo(cell.iso, state.holidaysMap);
    const primary = entry?.primaryShiftId ? shiftMap.get(entry.primaryShiftId) : null;
    const extras = getEntryExtraShifts(entry)
      .map((item) => ({ shift: shiftMap.get(item.shiftId) || null, isOvertime: item.isOvertime }))
      .filter((item) => item.shift !== null);

    const extraOT = Math.max(0, Number(entry?.overtimeHours) || 0);
    let shiftOT = primary?.category === 'overtime' ? (Number(primary.durationHours) || 0) : 0;
    for (const item of extras) {
      const h = Number(item.shift.durationHours) || 0;
      if (item.shift.category === 'overtime' || (item.shift.category === 'work' && item.isOvertime)) {
        shiftOT += h;
      }
    }
    const totalDayOT = Math.round((extraOT + shiftOT) * 100) / 100;

    const classes = ['day-cell'];
    if (!cell.inCurrentMonth) classes.push('outside');
    if (cell.isWeekend) classes.push('weekend');
    if (cell.isToday) classes.push('today');
    if (holidayInfo) {
      classes.push('is-holiday');
      if (holidayInfo.isObservedMonday) classes.push('is-observed-monday');
    }
    if (totalDayOT > 0) classes.push('has-overtime');

    const holidayIconHtml = holidayInfo
      ? `<span class="day-holiday-icon" title="${escapeHtml(holidayInfo.name)}" aria-label="${escapeHtml(holidayInfo.name)}">🎉</span>`
      : '';

    const otBadgeHtml = totalDayOT > 0
      ? `<span class="day-ot-badge" title="Прекувремени часови">+${formatHours(totalDayOT)}</span>`
      : '';

    const primaryHtml = primary
      ? `<span class="shift-tag" style="background:${escapeHtml(primary.color)}">${escapeHtml(primary.shortCode)}</span>`
      : '';

    const visibleExtras = extras.slice(0, 2).map((item) => (
      `<span class="shift-tag secondary" style="background:${escapeHtml(item.shift.color)}">+${escapeHtml(item.shift.shortCode)}</span>`
    )).join('');
    const moreExtras = extras.length > 2
      ? `<span class="shift-tag secondary" style="background:#334155">+${extras.length - 2}</span>`
      : '';

    const sunExtra = Number(entry?.sundayExtraHours) || 0;
    const sunExtraHtml = sunExtra > 0
      ? `<span class="sunday-hours-tag">Нед +${formatHours(sunExtra)}</span>`
      : '';

    const noteDot = entry?.note ? '<span class="day-note-dot" aria-hidden="true"></span>' : '';

    return `
      <button type="button" class="${classes.join(' ')}" data-date="${cell.iso}" aria-label="${escapeHtml(formatReadableDate(cell.iso))}${holidayInfo ? ` — ${escapeHtml(holidayInfo.name)}` : ''}">
        <div class="day-top">
          <span class="day-num-wrap">
            <span class="day-num">${cell.dayNumber}</span>
            ${holidayIconHtml}
          </span>
          ${otBadgeHtml}
        </div>
        <div class="day-shifts">
          ${primaryHtml}
          ${visibleExtras}
          ${moreExtras}
          ${sunExtraHtml}
        </div>
        ${noteDot}
      </button>
    `;
  }).join('');

  gridEl.innerHTML = html;
  renderCalendarLegend();
  renderQuickPaintChips();
}

function renderCalendarLegend() {
  const legendEl = document.getElementById('calendarLegend');
  const monthPrefix = `${state.viewYear}-${String(state.viewMonth + 1).padStart(2, '0')}-`;

  // Collect ONLY shift IDs used in the currently displayed month
  const usedShiftIds = new Set();
  for (const [dateISO, entry] of state.entriesMap.entries()) {
    if (!dateISO.startsWith(monthPrefix)) continue;
    if (entry.primaryShiftId) usedShiftIds.add(entry.primaryShiftId);
    for (const ex of getEntryExtraShifts(entry)) {
      if (ex.shiftId) usedShiftIds.add(ex.shiftId);
    }
  }

  let hasMonthHoliday = false;
  const daysInMonth = new Date(state.viewYear, state.viewMonth + 1, 0).getDate();
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${state.viewYear}-${String(state.viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (getObservedHolidayInfo(iso, state.holidaysMap)) {
      hasMonthHoliday = true;
      break;
    }
  }

  const usedShifts = state.shifts.filter((s) => usedShiftIds.has(s.id));
  if (usedShifts.length === 0 && !hasMonthHoliday) {
    legendEl.innerHTML = '<span class="muted-text small">Нема внесени смени за овој месец.</span>';
    return;
  }

  const pills = usedShifts.map((s) => {
    const timeStr = s.startTime && s.endTime ? ` ${s.startTime}–${s.endTime}` : '';
    return `
      <span class="legend-pill">
        <span class="legend-code" style="background:${escapeHtml(s.color)}">${escapeHtml(s.shortCode)}</span>
        <span>${escapeHtml(s.name)}${escapeHtml(timeStr)}</span>
      </span>
    `;
  });

  if (hasMonthHoliday) {
    pills.push(`
      <span class="legend-pill">
        <span>🎉</span>
        <span>Државен празник</span>
      </span>
    `);
  }

  legendEl.innerHTML = pills.join('');
}

function renderQuickPaintChips() {
  const chipsEl = document.getElementById('quickPaintChips');
  const clearActive = state.quickPaintShiftId === '__CLEAR__' ? 'active' : '';
  const clearChip = `
    <button type="button" class="paint-chip ${clearActive}" data-paint-shift="__CLEAR__">
      <span class="paint-dot" style="background:#ef4444"></span>
      <span>Исчисти ден</span>
    </button>
  `;

  const holidayActive = state.quickPaintShiftId === '__HOLIDAY__' ? 'active' : '';
  const holidayChip = `
    <button type="button" class="paint-chip ${holidayActive}" data-paint-shift="__HOLIDAY__">
      <span>🎉</span>
      <span>Државен празник</span>
    </button>
  `;

  // Include ALL shifts currently defined in Смени
  const shiftChips = state.shifts.map((s) => {
    const active = state.quickPaintShiftId === s.id ? 'active' : '';
    return `
      <button type="button" class="paint-chip ${active}" data-paint-shift="${escapeHtml(s.id)}">
        <span class="paint-dot" style="background:${escapeHtml(s.color)}"></span>
        <span>${escapeHtml(s.shortCode)} · ${escapeHtml(s.name)}</span>
      </button>
    `;
  }).join('');

  chipsEl.innerHTML = clearChip + holidayChip + shiftChips;
}

async function handleCalendarDayClick(dateISO) {
  if (!state.quickPaintEnabled) {
    openDayDialog(dateISO);
    return;
  }

  const paintId = state.quickPaintShiftId;

  // Toggle State Holiday on this date
  if (paintId === '__HOLIDAY__') {
    if (state.holidaysMap.has(dateISO)) {
      await db.remove('holidays', dateISO);
      state.holidaysMap.delete(dateISO);
    } else {
      const hol = { date: dateISO, name: 'Државен празник' };
      await db.put('holidays', hol);
      state.holidaysMap.set(dateISO, hol);
    }
    renderCalendar();
    renderStats();
    return;
  }

  // Clear ENTIRE day (primary + all extra shifts + overtime + note) regardless of slot
  if (paintId === '__CLEAR__') {
    await db.remove('entries', dateISO);
    state.entriesMap.delete(dateISO);
    renderCalendar();
    renderStats();
    return;
  }

  const existing = state.entriesMap.get(dateISO) || {
    date: dateISO,
    primaryShiftId: null,
    extraShifts: [],
    overtimeHours: 0,
    note: '',
    updatedAt: Date.now()
  };

  const extraShifts = getEntryExtraShifts(existing);
  const updated = {
    date: dateISO,
    primaryShiftId: existing.primaryShiftId || null,
    extraShifts: [...extraShifts],
    overtimeHours: Number(existing.overtimeHours) || 0,
    note: existing.note || '',
    updatedAt: Date.now()
  };

  if (state.quickPaintSlot === 'extra') {
    const paintedShift = getShiftById(paintId);
    const defaultOt = paintedShift ? (paintedShift.category === 'work' || paintedShift.category === 'overtime') : true;
    updated.extraShifts.push({ shiftId: paintId, isOvertime: defaultOt });
  } else {
    updated.primaryShiftId = paintId;
  }

  updated.secondaryShiftId = updated.extraShifts[0]?.shiftId || null;
  updated.secondaryIsOvertime = updated.extraShifts[0]?.isOvertime ?? true;

  await db.put('entries', updated);
  state.entriesMap.set(dateISO, updated);
  renderCalendar();
  renderStats();
}

// ======================================================
// MODAL 1: DAY EDITOR (MULTIPLE SHIFTS + SEPARATE OVERTIME)
// ======================================================
function openDayDialog(dateISO) {
  const existing = state.entriesMap.get(dateISO);
  const holiday = state.holidaysMap.get(dateISO);
  const observedInfo = getObservedHolidayInfo(dateISO, state.holidaysMap);
  const isSun = parseDateISO(dateISO).getDay() === 0;
  state.dayDraft = {
    date: dateISO,
    primaryShiftId: existing?.primaryShiftId || null,
    extraShifts: getEntryExtraShifts(existing),
    overtimeHours: Number(existing?.overtimeHours) || 0,
    sundayExtraHours: isSun ? (Number(existing?.sundayExtraHours) || 0) : 0,
    note: existing?.note || '',
    isHoliday: Boolean(holiday),
    holidayName: holiday?.name || ''
  };

  document.getElementById('dayDateInput').value = dateISO;
  document.getElementById('dayDialogTitle').textContent = formatReadableDate(dateISO);
  document.getElementById('overtimeHoursInput').value = String(state.dayDraft.overtimeHours);
  document.getElementById('dayNoteInput').value = state.dayDraft.note;

  const sunGroup = document.getElementById('sundayExtraHoursGroup');
  const sunInput = document.getElementById('sundayExtraHoursInput');
  if (sunGroup && sunInput) {
    sunGroup.classList.toggle('hidden', !isSun);
    sunInput.value = String(state.dayDraft.sundayExtraHours);
  }

  const obsNoteEl = document.getElementById('dayObservedHolidayNote');
  if (obsNoteEl) {
    if (observedInfo?.isObservedMonday) {
      obsNoteEl.textContent = `🎉 ${observedInfo.name} — автоматски се смета како неработен ден и се одзема од фондот на работни часови.`;
      obsNoteEl.classList.remove('hidden');
    } else {
      obsNoteEl.classList.add('hidden');
    }
  }

  const holCheckbox = document.getElementById('dayIsHolidayInput');
  const holNameInput = document.getElementById('dayHolidayNameInput');
  holCheckbox.checked = state.dayDraft.isHoliday;
  holNameInput.value = state.dayDraft.holidayName;
  holNameInput.classList.toggle('hidden', !state.dayDraft.isHoliday);

  renderDayEditorPickers();
  updateDayDraftSummary();

  document.getElementById('dayDialog').showModal();
}

function renderDayEditorPickers() {
  const primaryEl = document.getElementById('primaryShiftPicker');
  const extraListEl = document.getElementById('extraShiftsList');

  primaryEl.innerHTML = state.shifts.map((s) => {
    const selected = state.dayDraft.primaryShiftId === s.id ? 'selected' : '';
    const hrs = s.category === 'overtime'
      ? 'ПКВ'
      : (Number(s.durationHours) > 0 ? formatHours(s.durationHours) : '0ч');
    return `
      <button type="button" class="shift-pick-btn ${selected}" data-pick-primary="${escapeHtml(s.id)}">
        <div class="pick-top">
          <span class="pick-badge" style="background:${escapeHtml(s.color)}">${escapeHtml(s.shortCode)}</span>
          <span class="pick-hours">${hrs}</span>
        </div>
        <span class="pick-name">${escapeHtml(s.name)}</span>
      </button>
    `;
  }).join('');

  // Include ALL shifts currently in Смени inside "+ Додај смена"
  const extraOptions = state.shifts;

  if (state.dayDraft.extraShifts.length === 0) {
    extraListEl.innerHTML = '<div class="extra-shifts-empty">Нема додадено дополнителна смена. Допри „+ Додај смена“ за 2-ра, 3-та... смена.</div>';
  } else {
    extraListEl.innerHTML = state.dayDraft.extraShifts.map((item, idx) => {
      const opts = extraOptions.map((s) => {
        const time = s.startTime && s.endTime
          ? ` (${s.startTime}–${s.endTime}, ${formatHours(s.durationHours)})`
          : (Number(s.durationHours) > 0 ? ` (${formatHours(s.durationHours)})` : '');
        const sel = s.id === item.shiftId ? 'selected' : '';
        return `<option value="${escapeHtml(s.id)}" ${sel}>${escapeHtml(s.shortCode)} — ${escapeHtml(s.name)}${escapeHtml(time)}</option>`;
      }).join('');

      return `
        <div class="extra-shift-item">
          <div class="extra-shift-row">
            <select data-extra-shift-idx="${idx}" aria-label="Дополнителна смена ${idx + 2}">
              ${opts}
            </select>
            <button type="button" class="tpl-day-remove" data-extra-remove="${idx}" aria-label="Отстрани смена ${idx + 2}">✕</button>
          </div>
          <label class="extra-shift-ot-toggle">
            <input type="checkbox" data-extra-ot-idx="${idx}" ${item.isOvertime ? 'checked' : ''}>
            <span>Број ја оваа смена посебно како прекувремени сати (не во редовни)</span>
          </label>
        </div>
      `;
    }).join('');
  }

  // Sync quick OT pills & quick Sunday hours pills
  const otVal = Number(state.dayDraft.overtimeHours) || 0;
  document.querySelectorAll('#quickOtButtons .ot-pill').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.ot) === otVal);
  });
  const sunVal = Number(state.dayDraft.sundayExtraHours) || 0;
  document.querySelectorAll('#quickSundayHoursButtons .ot-pill').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.sunH) === sunVal);
  });
}

function updateDayDraftSummary() {
  const s1 = getShiftById(state.dayDraft.primaryShiftId);
  const otDef = state.shifts.find((s) => s.id === 'shift-overtime' || s.category === 'overtime') || null;
  const defaultOtRate = Math.max(0, Number(otDef?.hourlyRate) || 0);
  const isSun = state.dayDraft.date ? parseDateISO(state.dayDraft.date).getDay() === 0 : false;
  const extraOT = Math.max(0, Number(state.dayDraft.overtimeHours) || 0);
  const sunExtra = isSun ? Math.max(0, Number(state.dayDraft.sundayExtraHours) || 0) : 0;

  const p1 = calculateShiftPay(s1);
  let reg = ((s1?.category === 'work' || s1?.category === 'leave') ? p1.totalHours : 0) + sunExtra;
  let ot = extraOT + (s1?.category === 'overtime' ? p1.totalHours : 0);
  let pay = p1.totalPay;

  if (isSun && s1?.category === 'work' && s1.id !== 'shift-excess') {
    const sunRate = Math.max(0, Number(s1.sundayHourlyRate) || 0) || state.sundayHourlyRate;
    if (sunRate > 0) {
      pay = Math.round(p1.totalHours * sunRate * 100) / 100;
    }
  }

  for (const item of state.dayDraft.extraShifts) {
    const s = getShiftById(item.shiftId);
    if (!s) continue;
    const px = calculateShiftPay(s, item.isOvertime ? defaultOtRate : 0);
    const sunRate = isSun ? (Math.max(0, Number(s.sundayHourlyRate) || 0) || state.sundayHourlyRate) : 0;
    pay += (isSun && sunRate > 0 && s.category === 'work') ? (px.totalHours * sunRate) : px.totalPay;
    if (s.category === 'overtime') {
      ot += px.totalHours;
    } else if (s.category === 'leave') {
      reg += px.totalHours;
    } else if (s.category === 'work') {
      if (item.isOvertime) ot += px.totalHours;
      else reg += px.totalHours;
    }
  }

  if (sunExtra > 0) {
    const effSunWorkRate = state.sundayHourlyRate || Math.max(0, Number(s1?.sundayHourlyRate) || 0) || Math.max(0, Number(s1?.hourlyRate) || 0);
    pay += sunExtra * effSunWorkRate;
  }

  if (extraOT > 0) {
    const effOtRate = isSun
      ? (state.sundayHourlyRate || defaultOtRate || Math.max(0, Number(s1?.hourlyRate) || 0))
      : (defaultOtRate || Math.max(0, Number(s1?.hourlyRate) || 0));
    pay += extraOT * effOtRate;
  }

  const summaryEl = document.getElementById('dayDialogSummary');
  if (!s1 && state.dayDraft.extraShifts.length === 0 && extraOT === 0 && sunExtra === 0) {
    summaryEl.textContent = 'Нема внесена смена за овој ден';
  } else {
    const parts = [`Редовни: ${formatHours(reg)}`];
    if (ot > 0) parts.push(`Прекувремени: +${formatHours(ot)}`);
    parts.push(`Вкупно: ${formatHours(reg + ot)}`);
    if (pay > 0) parts.push(formatMKD(pay));
    summaryEl.textContent = parts.join(' • ');
  }
}

async function saveDayDraft(event) {
  event.preventDefault();
  const dateISO = state.dayDraft.date;
  if (!dateISO) return;

  const isSun = parseDateISO(dateISO).getDay() === 0;
  const extraOT = Math.max(0, Math.min(24, Number(document.getElementById('overtimeHoursInput').value) || 0));
  const sundayExtraHours = isSun
    ? Math.max(0, Math.min(24, Number(document.getElementById('sundayExtraHoursInput').value) || 0))
    : 0;
  const note = document.getElementById('dayNoteInput').value.trim();
  const isHoliday = document.getElementById('dayIsHolidayInput').checked;
  const holidayName = document.getElementById('dayHolidayNameInput').value.trim() || 'Државен празник';
  const cleanExtras = state.dayDraft.extraShifts
    .filter((item) => item && item.shiftId)
    .map((item) => ({ shiftId: item.shiftId, isOvertime: Boolean(item.isOvertime) }));

  // Save or remove State Holiday for this date on disk
  if (isHoliday) {
    const hol = { date: dateISO, name: holidayName };
    await db.put('holidays', hol);
    state.holidaysMap.set(dateISO, hol);
  } else if (state.holidaysMap.has(dateISO)) {
    await db.remove('holidays', dateISO);
    state.holidaysMap.delete(dateISO);
  }

  const entry = {
    date: dateISO,
    primaryShiftId: state.dayDraft.primaryShiftId,
    extraShifts: cleanExtras,
    secondaryShiftId: cleanExtras[0]?.shiftId || null,
    secondaryIsOvertime: cleanExtras[0]?.isOvertime ?? true,
    overtimeHours: Math.round(extraOT * 100) / 100,
    sundayExtraHours: Math.round(sundayExtraHours * 100) / 100,
    note,
    updatedAt: Date.now()
  };

  if (!entry.primaryShiftId && entry.extraShifts.length === 0 && entry.overtimeHours === 0 && entry.sundayExtraHours === 0 && !entry.note) {
    await db.remove('entries', dateISO);
    state.entriesMap.delete(dateISO);
    showToast(isHoliday ? 'Државниот празник е зачуван.' : 'Денот е исчистен.');
  } else {
    await db.put('entries', entry);
    state.entriesMap.set(dateISO, entry);
    showToast('Денот е зачуван.');
  }

  document.getElementById('dayDialog').close();
  renderCalendar();
  renderStats();
  renderSettingsInfo();
}

async function clearDayEntry() {
  const dateISO = state.dayDraft.date;
  if (!dateISO) return;
  await db.remove('entries', dateISO);
  state.entriesMap.delete(dateISO);
  if (state.holidaysMap.has(dateISO)) {
    await db.remove('holidays', dateISO);
    state.holidaysMap.delete(dateISO);
  }
  document.getElementById('dayDialog').close();
  renderCalendar();
  renderStats();
  renderSettingsInfo();
  showToast('Целиот ден е исчистен.');
}

// ======================================================
// RENDER: TEMPLATES & CYCLES
// ======================================================
function renderTemplates() {
  const listEl = document.getElementById('templatesList');
  if (state.templates.length === 0) {
    listEl.innerHTML = '<div class="empty-state">Нема креирани шаблони. Допри „+ Нов шаблон“ за да додадеш циклус.</div>';
    return;
  }

  const shiftMap = new Map(state.shifts.map((s) => [s.id, s]));

  listEl.innerHTML = state.templates.map((tpl) => {
    const seqChips = tpl.days.slice(0, 21).map((d) => {
      if (!d.primaryShiftId) {
        return '<span class="seq-chip empty-chip" title="Празно поле">Празно</span>';
      }
      const s = shiftMap.get(d.primaryShiftId);
      const color = s ? s.color : '#475569';
      const code = s ? s.shortCode : '—';
      return `<span class="seq-chip" style="background:${escapeHtml(color)}">${escapeHtml(code)}</span>`;
    }).join('');
    const more = tpl.days.length > 21 ? `<span class="seq-chip" style="background:#334155">+${tpl.days.length - 21}</span>` : '';

    return `
      <article class="template-card">
        <div class="template-top">
          <div>
            <h3 class="template-title">${escapeHtml(tpl.name)}</h3>
            ${tpl.description ? `<p class="template-desc">${escapeHtml(tpl.description)}</p>` : ''}
          </div>
          <span class="cycle-len-badge">${tpl.days.length} дена</span>
        </div>
        <div class="sequence-row">${seqChips}${more}</div>
        <div class="template-actions">
          <button type="button" class="btn btn-primary btn-sm flex-1" data-apply-tpl="${escapeHtml(tpl.id)}">
            Примени циклус
          </button>
          <button type="button" class="btn btn-secondary btn-sm" data-export-tpl="${escapeHtml(tpl.id)}" title="Извези го овој циклус во JSON">
            JSON
          </button>
          <button type="button" class="btn btn-secondary btn-sm" data-edit-tpl="${escapeHtml(tpl.id)}">
            Уреди
          </button>
        </div>
      </article>
    `;
  }).join('');
}

function openApplyCycleDialog(templateId = null) {
  if (state.templates.length === 0) {
    showToast('Прво креирај барем еден шаблон.');
    return;
  }

  const selectEl = document.getElementById('applyTemplateSelect');
  selectEl.innerHTML = state.templates
    .map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)} (${t.days.length} дена)</option>`)
    .join('');

  if (templateId && state.templates.some((t) => t.id === templateId)) {
    selectEl.value = templateId;
  }

  const today = getTodayISO();
  const startInput = document.getElementById('applyStartDate');
  startInput.value = today;

  state.applyDurationMode = '30';
  document.querySelectorAll('#durationPills .dur-pill').forEach((p) => {
    p.classList.toggle('active', p.dataset.duration === '30');
  });
  document.getElementById('customEndDateGroup').classList.add('hidden');
  document.getElementById('applyEndDate').value = addDaysISO(today, 29);

  refreshApplyCycleOffsets();
  refreshApplyCyclePreview();
  document.getElementById('applyCycleDialog').showModal();
}

function refreshApplyCycleOffsets() {
  const tplId = document.getElementById('applyTemplateSelect').value;
  const tpl = state.templates.find((t) => t.id === tplId);
  const offsetSelect = document.getElementById('applyOffsetSelect');
  if (!tpl) {
    offsetSelect.innerHTML = '<option value="0">Ден 1</option>';
    return;
  }
  const shiftMap = new Map(state.shifts.map((s) => [s.id, s]));
  offsetSelect.innerHTML = tpl.days.map((d, idx) => {
    const s = d.primaryShiftId ? shiftMap.get(d.primaryShiftId) : null;
    const label = s ? `${s.shortCode} (${s.name})` : 'Празно поле';
    return `<option value="${idx}">Ден ${idx + 1}: ${escapeHtml(label)}</option>`;
  }).join('');
}

function getApplyDaysCount() {
  const startISO = document.getElementById('applyStartDate').value || getTodayISO();
  const mode = state.applyDurationMode;
  if (mode === 'eom') return daysUntilEndOfMonth(startISO);
  if (mode === 'custom') {
    const endISO = document.getElementById('applyEndDate').value || startISO;
    return Math.min(366, daysBetweenInclusive(startISO, endISO));
  }
  return Number(mode) || 30;
}

function refreshApplyCyclePreview() {
  const tplId = document.getElementById('applyTemplateSelect').value;
  const tpl = state.templates.find((t) => t.id === tplId);
  const startISO = document.getElementById('applyStartDate').value || getTodayISO();
  const offset = Number(document.getElementById('applyOffsetSelect').value) || 0;
  const daysCount = getApplyDaysCount();
  const stripEl = document.getElementById('cyclePreviewStrip');
  const countEl = document.getElementById('cyclePreviewCount');

  if (!tpl || daysCount <= 0) {
    stripEl.innerHTML = '<span class="muted-text small">Избери валиден опсег на датуми.</span>';
    countEl.textContent = '';
    return;
  }

  const shiftMap = new Map(state.shifts.map((s) => [s.id, s]));
  const previewLen = Math.min(7, daysCount);
  const items = [];
  for (let i = 0; i < previewLen; i++) {
    const iso = addDaysISO(startISO, i);
    const dayObj = tpl.days[(i + offset) % tpl.days.length];
    const s = dayObj.primaryShiftId ? shiftMap.get(dayObj.primaryShiftId) : null;
    const chipHtml = s
      ? `<span class="seq-chip" style="background:${escapeHtml(s.color)}">${escapeHtml(s.shortCode)}</span>`
      : '<span class="seq-chip empty-chip">—</span>';
    items.push(`
      <div class="preview-day">
        <span>${escapeHtml(formatShortDate(iso))}</span>
        ${chipHtml}
      </div>
    `);
  }

  stripEl.innerHTML = items.join('');
  const endISO = addDaysISO(startISO, daysCount - 1);
  countEl.textContent = `Ќе се применат вкупно ${daysCount} дена (${formatShortDate(startISO)} → ${formatShortDate(endISO)})`;
}

async function applyCycleSubmit(event) {
  event.preventDefault();
  const tplId = document.getElementById('applyTemplateSelect').value;
  const tpl = state.templates.find((t) => t.id === tplId);
  const startISO = document.getElementById('applyStartDate').value;
  const offset = Number(document.getElementById('applyOffsetSelect').value) || 0;
  const overwrite = document.getElementById('applyOverwriteInput').checked;
  const daysCount = getApplyDaysCount();

  if (!tpl || !startISO || daysCount <= 0) {
    showToast('Провери го почетниот и крајниот датум.');
    return;
  }

  const generated = buildCycleEntries({
    template: tpl,
    startDateISO: startISO,
    daysCount,
    startOffset: offset,
    existingEntriesMap: state.entriesMap,
    overwrite
  });

  const toSave = [];
  const toDelete = [];
  for (const item of generated) {
    if (item.isEmpty) {
      toDelete.push(item.date);
    } else {
      const { isEmpty: _unused, ...cleanEntry } = item;
      toSave.push(cleanEntry);
    }
  }

  if (toSave.length > 0) {
    await db.putMany('entries', toSave);
    for (const entry of toSave) {
      state.entriesMap.set(entry.date, entry);
    }
  }
  for (const dateISO of toDelete) {
    if (state.entriesMap.has(dateISO)) {
      await db.remove('entries', dateISO);
      state.entriesMap.delete(dateISO);
    }
  }

  // Navigate calendar to the start date's month
  const [y, m] = startISO.split('-').map(Number);
  state.viewYear = y;
  state.viewMonth = m - 1;

  document.getElementById('applyCycleDialog').close();
  renderCalendar();
  renderStats();
  renderSettingsInfo();
  switchTab('calendar');
  showToast(`Циклусот е применет на ${generated.length} денови!`);
}

// ======================================================
// MODAL 4: TEMPLATE BUILDER
// ======================================================
function openTemplateDialog(tplId = null) {
  const tpl = tplId ? state.templates.find((t) => t.id === tplId) : null;
  document.getElementById('templateDialogTitle').textContent = tpl ? 'Уреди шаблон' : 'Нов шаблон / циклус';
  document.getElementById('templateIdInput').value = tpl ? tpl.id : '';
  document.getElementById('templateNameInput').value = tpl ? tpl.name : '';
  document.getElementById('templateDescInput').value = tpl ? (tpl.description || '') : '';
  document.getElementById('deleteTemplateBtn').classList.toggle('hidden', !tpl);

  state.tplDraftDays = tpl
    ? tpl.days.map((d) => ({ primaryShiftId: d.primaryShiftId || '' }))
    : [
        { primaryShiftId: 'shift-12-day' },
        { primaryShiftId: 'shift-12-night' },
        { primaryShiftId: '' },
        { primaryShiftId: 'shift-rest' }
      ];

  renderTemplateDaysBuilder();
  document.getElementById('templateDialog').showModal();
}

function renderTemplateDaysBuilder() {
  const container = document.getElementById('tplDaysBuilder');
  document.getElementById('tplDaysCount').textContent = String(state.tplDraftDays.length);

  const optionsHtml = (selectedId) => {
    const emptyOpt = `<option value="" ${!selectedId ? 'selected' : ''}>— Празно поле (без смена)</option>`;
    const shiftOpts = state.shifts.map((s) => {
      const time = s.startTime && s.endTime ? ` (${s.startTime}–${s.endTime})` : '';
      const sel = s.id === selectedId ? 'selected' : '';
      return `<option value="${escapeHtml(s.id)}" ${sel}>${escapeHtml(s.shortCode)} — ${escapeHtml(s.name)}${escapeHtml(time)}</option>`;
    }).join('');
    return emptyOpt + shiftOpts;
  };

  container.innerHTML = state.tplDraftDays.map((day, idx) => `
    <div class="tpl-day-row">
      <span class="tpl-day-num">Ден ${idx + 1}</span>
      <select data-tpl-day-index="${idx}" aria-label="Смена за ден ${idx + 1}">
        ${optionsHtml(day.primaryShiftId)}
      </select>
      <button type="button" class="tpl-day-remove" data-tpl-remove="${idx}" aria-label="Отстрани ден ${idx + 1}">✕</button>
    </div>
  `).join('');
}

async function saveTemplateSubmit(event) {
  event.preventDefault();
  if (state.tplDraftDays.length === 0) {
    showToast('Додај барем 1 ден во циклусот.');
    return;
  }

  const existingId = document.getElementById('templateIdInput').value;
  const name = document.getElementById('templateNameInput').value.trim();
  const description = document.getElementById('templateDescInput').value.trim();
  if (!name) return;

  const tpl = {
    id: existingId || `tpl-${Date.now()}`,
    name,
    description,
    days: state.tplDraftDays.map((d) => ({
      primaryShiftId: d.primaryShiftId || null,
      secondaryShiftId: null,
      overtimeHours: 0
    }))
  };

  await db.put('templates', tpl);
  const idx = state.templates.findIndex((t) => t.id === tpl.id);
  if (idx >= 0) state.templates[idx] = tpl;
  else state.templates.push(tpl);

  document.getElementById('templateDialog').close();
  renderTemplates();
  renderSettingsInfo();
  showToast('Шаблонот е зачуван.');
}

async function deleteCurrentTemplate() {
  const id = document.getElementById('templateIdInput').value;
  if (!id) return;
  await db.remove('templates', id);
  state.templates = state.templates.filter((t) => t.id !== id);
  document.getElementById('templateDialog').close();
  renderTemplates();
  renderSettingsInfo();
  showToast('Шаблонот е избришан.');
}

// ======================================================
// RENDER & MODAL 3: SHIFT TYPES
// ======================================================
function renderShifts() {
  const globalSunInput = document.getElementById('globalSundayRateInput');
  if (globalSunInput) {
    globalSunInput.value = String(state.sundayHourlyRate || 0);
  }

  const listEl = document.getElementById('shiftsList');
  listEl.innerHTML = state.shifts.map((s) => {
    const nightHrs = s.category === 'work'
      ? calculateNightOverlapHours(s.startTime, s.endTime, s.durationHours, s.isNight)
      : 0;
    const nightBadge = nightHrs > 0
      ? `<span class="night-pill">Ноќни 22–06: ${formatHours(nightHrs)}</span>`
      : '';

    const rate = Math.max(0, Number(s.hourlyRate) || 0);
    const nightRate = Math.max(0, Number(s.nightHourlyRate) || 0);
    const sundayRate = Math.max(0, Number(s.sundayHourlyRate) || 0);
    let rateBadge = '';
    if (s.category !== 'rest') {
      if (rate > 0 || nightRate > 0 || sundayRate > 0) {
        const parts = [];
        if (rate > 0) parts.push(`${rate} ден./ч`);
        if (nightRate > 0 && nightHrs > 0) parts.push(`Ноќ: ${nightRate} ден./ч`);
        if (sundayRate > 0) parts.push(`Нед: ${sundayRate} ден./ч`);
        rateBadge = `<span class="rate-pill">${escapeHtml(parts.join(' · '))}</span>`;
      } else {
        rateBadge = '<span class="muted-text small">Цена: 0 ден./ч</span>';
      }
    }

    let metaLine = '';
    if (s.category === 'work') {
      metaLine = s.startTime && s.endTime
        ? `${s.startTime} – ${s.endTime} · ${s.durationHours} ч · Работна смена`
        : `${s.durationHours} ч · Работна смена`;
    } else if (s.category === 'overtime') {
      metaLine = 'Посебна пресметка · цена за 1 прекувремен час (пр. +5ч)';
    } else if (s.category === 'rest') {
      metaLine = 'Неработен · Слободен ден';
    } else {
      metaLine = Number(s.durationHours) > 0
        ? `${s.durationHours} ч · Отсуство / ГО (влегува во работни часови)`
        : 'Отсуство / Одмор';
    }

    return `
      <article class="shift-card">
        <div class="shift-swatch" style="background:${escapeHtml(s.color)}">${escapeHtml(s.shortCode)}</div>
        <div class="shift-info">
          <h3>${escapeHtml(s.name)}</h3>
          <div class="shift-meta">
            <span>${escapeHtml(metaLine)}</span>
            ${nightBadge}
            ${rateBadge}
          </div>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" data-edit-shift="${escapeHtml(s.id)}">Уреди</button>
      </article>
    `;
  }).join('');
}

function renderColorPalette(selectedColor) {
  const palEl = document.getElementById('shiftColorPalette');
  palEl.innerHTML = COLOR_SWATCHES.map((hex) => `
    <button type="button" class="color-swatch ${hex.toLowerCase() === selectedColor.toLowerCase() ? 'active' : ''}" style="background:${hex}" data-swatch="${hex}" aria-label="Боја ${hex}"></button>
  `).join('');
  document.getElementById('shiftColorInput').value = selectedColor;
}

function updateShiftNightPreview() {
  const cat = document.getElementById('shiftCategoryInput').value;
  const start = document.getElementById('shiftStartInput').value;
  const end = document.getElementById('shiftEndInput').value;
  const dur = Number(document.getElementById('shiftDurationInput').value) || 0;
  const isNightChecked = document.getElementById('shiftIsNightInput').checked;
  const label = document.getElementById('shiftNightPreviewLabel');
  if (!label) return;
  if (cat === 'work') {
    const nHrs = calculateNightOverlapHours(start, end, dur, isNightChecked);
    label.textContent = nHrs > 0 ? `Ноќни: ${formatHours(nHrs)} (22–06)` : '0ч ноќни (22–06)';
  } else {
    label.textContent = 'Не важи';
  }
}

function openShiftDialog(shiftId = null) {
  const shift = shiftId ? getShiftById(shiftId) : null;
  document.getElementById('shiftDialogTitle').textContent = shift ? 'Уреди смена' : 'Нова смена';
  document.getElementById('shiftIdInput').value = shift ? shift.id : '';
  document.getElementById('shiftNameInput').value = shift ? shift.name : '';
  document.getElementById('shiftCodeInput').value = shift ? shift.shortCode : '';
  document.getElementById('shiftCategoryInput').value = shift ? shift.category : 'work';
  document.getElementById('shiftStartInput').value = shift ? (shift.startTime || '') : '07:00';
  document.getElementById('shiftEndInput').value = shift ? (shift.endTime || '') : '19:00';
  document.getElementById('shiftDurationInput').value = shift ? String(shift.durationHours ?? 0) : '12';
  document.getElementById('shiftHourlyRateInput').value = shift ? String(shift.hourlyRate ?? 0) : '0';
  document.getElementById('shiftNightRateInput').value = shift ? String(shift.nightHourlyRate ?? 0) : '0';
  document.getElementById('shiftSundayRateInput').value = shift ? String(shift.sundayHourlyRate ?? 0) : '0';
  document.getElementById('shiftIsNightInput').checked = Boolean(shift?.isNight);
  document.getElementById('deleteShiftBtn').classList.toggle('hidden', !shift);

  toggleShiftTimeVisibility();
  updateShiftNightPreview();
  renderColorPalette(shift ? shift.color : '#14b8a6');
  document.getElementById('shiftDialog').showModal();
}

function toggleShiftTimeVisibility() {
  const cat = document.getElementById('shiftCategoryInput').value;
  const isWork = cat === 'work';
  const isRest = cat === 'rest';
  document.getElementById('shiftTimeRow').classList.toggle('hidden', !isWork);
  document.getElementById('shiftRatesRow').classList.toggle('hidden', isRest);
  document.getElementById('shiftNightRateGroup').classList.toggle('hidden', !isWork);
  document.getElementById('shiftSundayRateGroup').classList.toggle('hidden', !isWork && cat !== 'overtime');
  document.getElementById('shiftRateHint').classList.toggle('hidden', isRest);
  if (isRest) {
    document.getElementById('shiftDurationInput').value = '0';
    document.getElementById('shiftHourlyRateInput').value = '0';
    document.getElementById('shiftNightRateInput').value = '0';
    document.getElementById('shiftSundayRateInput').value = '0';
    document.getElementById('shiftIsNightInput').checked = false;
  } else if (isWork) {
    const start = document.getElementById('shiftStartInput').value;
    const end = document.getElementById('shiftEndInput').value;
    if (start && end && Number(document.getElementById('shiftDurationInput').value) === 0) {
      document.getElementById('shiftDurationInput').value = String(calculateDurationHours(start, end));
    }
  } else {
    document.getElementById('shiftIsNightInput').checked = false;
  }
  updateShiftNightPreview();
}

async function saveShiftSubmit(event) {
  event.preventDefault();
  const existingId = document.getElementById('shiftIdInput').value;
  const name = document.getElementById('shiftNameInput').value.trim();
  const shortCode = document.getElementById('shiftCodeInput').value.trim().toUpperCase();
  const category = document.getElementById('shiftCategoryInput').value;
  const startTime = category === 'work' ? document.getElementById('shiftStartInput').value : '';
  const endTime = category === 'work' ? document.getElementById('shiftEndInput').value : '';
  const durationHours = category !== 'rest'
    ? Math.max(0, Math.min(24, Number(document.getElementById('shiftDurationInput').value) || 0))
    : 0;
  const hourlyRate = category !== 'rest'
    ? Math.max(0, Number(document.getElementById('shiftHourlyRateInput').value) || 0)
    : 0;
  const nightHourlyRate = category === 'work'
    ? Math.max(0, Number(document.getElementById('shiftNightRateInput').value) || 0)
    : 0;
  const sundayHourlyRate = (category === 'work' || category === 'overtime')
    ? Math.max(0, Number(document.getElementById('shiftSundayRateInput').value) || 0)
    : 0;
  const computedNight = category === 'work'
    ? calculateNightOverlapHours(startTime, endTime, durationHours, document.getElementById('shiftIsNightInput').checked)
    : 0;
  const isNight = category === 'work' && (computedNight > 0 || document.getElementById('shiftIsNightInput').checked);
  const color = document.getElementById('shiftColorInput').value || '#3b82f6';

  if (!name || !shortCode) return;

  const existing = existingId ? getShiftById(existingId) : null;
  const shiftObj = {
    id: existingId || `shift-${Date.now()}`,
    name,
    shortCode,
    startTime,
    endTime,
    durationHours,
    hourlyRate,
    nightHourlyRate,
    sundayHourlyRate,
    color,
    category,
    isNight,
    order: existing ? existing.order : state.shifts.length + 1
  };

  await db.put('shifts', shiftObj);
  const idx = state.shifts.findIndex((s) => s.id === shiftObj.id);
  if (idx >= 0) state.shifts[idx] = shiftObj;
  else state.shifts.push(shiftObj);

  document.getElementById('shiftDialog').close();
  renderShifts();
  renderCalendar();
  renderTemplates();
  renderStats();
  renderSettingsInfo();
  showToast('Типот на смена е зачуван.');
}

async function deleteCurrentShift() {
  const id = document.getElementById('shiftIdInput').value;
  if (!id) return;
  if (state.shifts.length <= 1) {
    showToast('Мора да остане барем еден тип на смена.');
    return;
  }

  await db.remove('shifts', id);
  state.shifts = state.shifts.filter((s) => s.id !== id);
  document.getElementById('shiftDialog').close();
  renderShifts();
  renderCalendar();
  renderTemplates();
  renderStats();
  renderSettingsInfo();
  showToast('Смената е избришана.');
}

// ======================================================
// RENDER: STATISTICS (MONTHLY + FULL-YEAR WITH OVERTIME)
// ======================================================
function renderStats() {
  const isYear = state.statsMode === 'year';

  document.querySelectorAll('.stats-mode-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.statsMode === state.statsMode);
  });

  document.getElementById('statsMonthLabel').textContent = isYear
    ? `${state.viewYear} година (цела година)`
    : `${MK_MONTHS[state.viewMonth]} ${state.viewYear}`;

  const exportCsvBtn = document.getElementById('exportCsvBtn');
  if (exportCsvBtn) {
    exportCsvBtn.textContent = isYear ? `Извези ${state.viewYear} (CSV)` : 'Извези CSV';
  }

  const stats = isYear
    ? calculateYearStats(state.viewYear, state.entriesMap, state.shifts, state.holidaysMap, state.sundayHourlyRate)
    : calculateMonthStats(state.viewYear, state.viewMonth, state.entriesMap, state.shifts, state.holidaysMap, state.sundayHourlyRate);

  const periodNoun = isYear ? 'оваа година' : 'овој месец';

  const leaveHoursNote = stats.paidLeaveHours > 0 ? ` (од кои ГО: ${formatHours(stats.paidLeaveHours)})` : '';

  document.getElementById('statsKpiGrid').innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">Работни часови (редовни)</div>
      <div class="kpi-value">${formatHours(stats.regularHours)}</div>
      <div class="kpi-sub">${stats.workShiftCount} смени • ${stats.workDays} раб. дена${escapeHtml(leaveHoursNote)}</div>
    </div>
    <div class="kpi-card highlight-ot">
      <div class="kpi-label">Прекувремени (посебно)</div>
      <div class="kpi-value">${formatHours(stats.totalOvertimeHours)}</div>
      <div class="kpi-sub">${stats.overtimeDaysCount} денови • не влегува во редовни</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Вкупно одработени</div>
      <div class="kpi-value">${formatHours(stats.totalHours)}</div>
      <div class="kpi-sub">Повеќе смени во ден: ${stats.multiShiftDays} дена</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Ноќни (22:00–06:00)</div>
      <div class="kpi-value">${formatHours(stats.nightHours)}</div>
      <div class="kpi-sub">НО: ${stats.restDays} • Отсуства: ${stats.leaveDays}</div>
    </div>
    <div class="kpi-card highlight-sunday">
      <div class="kpi-label">Работа во Недела (до 00:00ч)</div>
      <div class="kpi-value">${formatHours(stats.sundayHours)}</div>
      <div class="kpi-sub">Работни: ${formatHours(stats.sundayWorkHours)} • Прекувремени: ${formatHours(stats.sundayOvertimeHours)} • ${stats.sundayDaysCount} недели</div>
    </div>
  `;

  // Midnight boundary carryover notice (31st -> 1st split at 00:00)
  const carryEl = document.getElementById('statsCarryoverNotice');
  if (carryEl) {
    const lines = [];
    for (const item of stats.carryoverInDetails || []) {
      lines.push(`<div><strong>Пренос по 00:00ч (+${formatHours(item.hours)}):</strong> ${escapeHtml(item.shift.name)} од ${escapeHtml(formatShortDate(item.fromDate))} → додадени на ${escapeHtml(formatShortDate(item.toDate))} во овој период.</div>`);
    }
    for (const item of stats.carryoverOutDetails || []) {
      lines.push(`<div><strong>Пренос во следен период (${formatHours(item.hours)}):</strong> ${escapeHtml(item.shift.name)} од ${escapeHtml(formatShortDate(item.fromDate))} → часовите по 00:00ч се пренесени на ${escapeHtml(formatShortDate(item.toDate))}.</div>`);
    }
    if (lines.length > 0) {
      carryEl.innerHTML = lines.join('');
      carryEl.classList.remove('hidden');
    } else {
      carryEl.classList.add('hidden');
      carryEl.innerHTML = '';
    }
  }

  // Target Working Hours Fund Panel (Mon-Fri x 8h, excluding Sat/Sun & State Holidays)
  document.getElementById('statsTargetTitle').textContent = isYear
    ? `Потребни работни часови за ${state.viewYear} (Фонд)`
    : `Потребни работни часови за ${MK_MONTHS[state.viewMonth]} (Фонд)`;
  document.getElementById('statsTargetBadge').textContent = formatHours(stats.targetWorkHours);
  const diff = stats.hoursDiffFromTarget;
  const diffCls = diff > 0 ? 'positive' : (diff < 0 ? 'negative' : '');
  const diffTxt = diff > 0 ? `+${formatHours(diff)}` : formatHours(diff);
  const holSub = stats.weekdayHolidaysCount > 0
    ? `без ${stats.weekdayHolidaysCount} празн.`
    : 'Пон–Пет × 8ч';
  document.getElementById('statsTargetGrid').innerHTML = `
    <div class="target-stat-box">
      <span>Работни дена (${escapeHtml(holSub)})</span>
      <strong>${stats.targetWorkDays} дена</strong>
    </div>
    <div class="target-stat-box">
      <span>Потребни / Редовни</span>
      <strong>${formatHours(stats.targetWorkHours)} / ${formatHours(stats.regularHours)}</strong>
    </div>
    <div class="target-stat-box ${diffCls}">
      <span>Разлика од норма</span>
      <strong>${escapeHtml(diffTxt)}</strong>
    </div>
  `;

  // MKD Earnings Panel (5 separate mutually-exclusive buckets including Sunday Work!)
  document.getElementById('mkdTotalBadge').textContent = formatMKD(stats.totalEarnings);
  const hasAnyRate = state.sundayHourlyRate > 0 || state.shifts.some((s) => (
    (Number(s.hourlyRate) || 0) > 0 ||
    (Number(s.nightHourlyRate) || 0) > 0 ||
    (Number(s.sundayHourlyRate) || 0) > 0
  ));
  document.getElementById('earningsEmptyHint').classList.toggle('hidden', hasAnyRate);
  document.getElementById('earningsGrid').innerHTML = `
    <div class="earnings-box">
      <span>Редовни (дневни часови)</span>
      <strong>${formatMKD(stats.regularDayEarnings)}</strong>
    </div>
    <div class="earnings-box mkd-night">
      <span>Ноќни (22:00–06:00 · ${formatHours(stats.nightHours)})</span>
      <strong>${formatMKD(stats.nightEarnings)}</strong>
    </div>
    <div class="earnings-box mkd-leave">
      <span>Годишен одмор / Отсуства (${formatHours(stats.paidLeaveHours)})</span>
      <strong>${formatMKD(stats.paidLeaveEarnings)}</strong>
    </div>
    <div class="earnings-box mkd-ot">
      <span>Прекувремени (Пон–Саб)</span>
      <strong>${formatMKD(stats.overtimeEarnings)}</strong>
    </div>
    <div class="earnings-box mkd-sunday">
      <span>Работа во Недела (${formatHours(stats.sundayHours)} · раб. ${formatHours(stats.sundayWorkHours)} + прек. ${formatHours(stats.sundayOvertimeHours)})</span>
      <strong>${formatMKD(stats.sundayEarnings)}</strong>
    </div>
  `;

  // Yearly month-by-month breakdown panel
  const yearlyPanel = document.getElementById('yearlyMonthsPanel');
  const yearlyList = document.getElementById('yearlyMonthsList');
  if (isYear) {
    yearlyPanel.classList.remove('hidden');
    yearlyList.innerHTML = stats.monthlyBreakdown.map((m) => {
      const hasData = m.totalHours > 0 || m.workDays > 0;
      const earnStr = m.totalEarnings > 0 ? ` • ${formatMKD(m.totalEarnings)}` : '';
      const sunStr = m.sundayHours > 0 ? ` • Нед: ${formatHours(m.sundayHours)}` : '';
      return `
        <button type="button" class="year-month-row ${hasData ? 'has-data' : ''}" data-jump-month="${m.month}">
          <div>
            <div class="year-month-name">${escapeHtml(m.label)}</div>
            <div class="year-month-sub">Фонд: ${formatHours(m.targetWorkHours)} (${m.targetWorkDays}д) • ${m.workShiftCount} смени${escapeHtml(sunStr)}${escapeHtml(earnStr)}</div>
          </div>
          <div class="year-month-metrics">
            <span>${formatHours(m.regularHours)}</span>
            ${m.totalOvertimeHours > 0 ? `<span class="year-month-ot">+${formatHours(m.totalOvertimeHours)}</span>` : ''}
            <span>(${formatHours(m.totalHours)})</span>
          </div>
        </button>
      `;
    }).join('');
  } else {
    yearlyPanel.classList.add('hidden');
  }

  // Overtime breakdown card
  document.getElementById('otTotalBadge').textContent = `+${formatHours(stats.totalOvertimeHours)}`;
  document.getElementById('otSplitRow').innerHTML = `
    <div class="ot-split-box">
      <span>Дополнителни сати (пр. +5ч)</span>
      <strong>+${formatHours(stats.extraOvertimeHours)}</strong>
    </div>
    <div class="ot-split-box">
      <span>Дополнителни смени (прекувремено)</span>
      <strong>+${formatHours(stats.extraShiftsOvertimeHours)}</strong>
    </div>
  `;

  const otListEl = document.getElementById('overtimeDaysList');
  if (stats.overtimeDetails.length === 0) {
    otListEl.innerHTML = `<div class="empty-state">Нема евидентирани прекувремени часови или повеќе смени во ${periodNoun}.</div>`;
  } else {
    otListEl.innerHTML = stats.overtimeDetails.map((item) => {
      const s1Text = item.primary ? `${item.primary.shortCode} (${item.primary.name})` : 'Само прекувремени';
      const extrasText = (item.extraShifts || []).length > 0
        ? ' + ' + item.extraShifts.map((ex) => `${ex.shift.shortCode} (${ex.shift.name})`).join(' + ')
        : '';
      const extraHoursText = item.extraOvertimeHours > 0 ? ` • +${formatHours(item.extraOvertimeHours)} прек.` : '';
      const noteText = item.note ? ` • „${item.note}“` : '';

      return `
        <button type="button" class="ot-day-row" data-open-day="${escapeHtml(item.date)}">
          <div class="ot-day-left">
            <div class="ot-day-date">${escapeHtml(formatShortDate(item.date))}</div>
            <div class="ot-day-detail">${escapeHtml(s1Text + extrasText + extraHoursText + noteText)}</div>
          </div>
          <span class="ot-day-hours">${item.totalOvertimeHours > 0 ? `+${formatHours(item.totalOvertimeHours)}` : 'Повеќе смени'}</span>
        </button>
      `;
    }).join('');
  }

  // Per-shift breakdown
  const breakdownEl = document.getElementById('shiftBreakdownList');
  if (stats.shiftBreakdown.length === 0) {
    breakdownEl.innerHTML = `<div class="empty-state">Нема внесени смени за ${periodNoun}.</div>`;
  } else {
    const maxCount = Math.max(...stats.shiftBreakdown.map((b) => b.totalCount), 1);
    breakdownEl.innerHTML = stats.shiftBreakdown.map((item) => {
      const pct = Math.round((item.totalCount / maxCount) * 100);
      const countText = item.totalCount > 0 ? `${item.totalCount}×` : 'Пренос';
      const secNote = item.secondaryCount > 0 ? ` (${item.secondaryCount} дод.)` : '';
      const hrsPart = item.hours > 0 ? ` • ${formatHours(item.hours)}` : '';
      const mkdPart = item.earnings > 0 ? ` • ${formatMKD(item.earnings)}` : '';
      return `
        <div class="breakdown-row">
          <div class="breakdown-head">
            <span class="breakdown-name">
              <span class="legend-code" style="background:${escapeHtml(item.shift.color)}">${escapeHtml(item.shift.shortCode)}</span>
              <span>${escapeHtml(item.shift.name)}</span>
            </span>
            <span><strong>${countText}</strong>${escapeHtml(secNote)}${escapeHtml(hrsPart)}${escapeHtml(mkdPart)}</span>
          </div>
          <div class="breakdown-bar-track">
            <div class="breakdown-bar-fill" style="width:${Math.max(pct, item.hours > 0 ? 15 : 0)}%; background:${escapeHtml(item.shift.color)}"></div>
          </div>
        </div>
      `;
    }).join('');
  }
}

// ======================================================
// SETTINGS, EXPORT & IMPORT LOCAL DATABASE
// ======================================================
function renderSettingsInfo() {
  const dbEngineBadge = document.getElementById('dbEngineBadge');
  if (dbEngineBadge) {
    if (!db.connected) dbEngineBadge.textContent = 'Нема врска';
    else dbEngineBadge.textContent = db.storageMode === 'disk' ? 'Диск (JSON)' : 'Локална PWA база';
  }

  const diskPathBox = document.getElementById('diskPathBox');
  if (diskPathBox) {
    if (db.storageMode === 'disk') {
      const dir = db.dataDir || './data';
      const filesStr = (db.files || []).join(', ');
      diskPathBox.innerHTML = `
        <strong>Локација на диск:</strong> <code>${escapeHtml(dir)}</code><br>
        <strong>Датотеки:</strong> <code>${escapeHtml(filesStr)}</code><br>
        <span>Ништо не се снима во меморијата на прелистувачот (IndexedDB / LocalStorage се исчистени).</span>
      `;
    } else {
      diskPathBox.innerHTML = `
        <strong>Режим:</strong> <code>Online PWA (GitHub Pages / Офлајн)</code><br>
        <span>Податоците се чуваат локално на овој уред (IndexedDB) и работат 100% без интернет. За пренос или бекап користи „Извези база (JSON)“.</span>
      `;
    }
  }

  const statsRow = document.getElementById('dbStatsRow');
  if (statsRow) {
    statsRow.innerHTML = `
      <div class="db-stat">
        <strong>${state.entriesMap.size}</strong>
        <span>Денови</span>
      </div>
      <div class="db-stat">
        <strong>${state.shifts.length}</strong>
        <span>Смени</span>
      </div>
      <div class="db-stat">
        <strong>${state.templates.length}</strong>
        <span>Шаблони</span>
      </div>
    `;
  }
}

function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function handleExportJSON() {
  const payload = await db.exportBackup();
  const filename = `raboten-kalendar-backup-${getTodayISO()}.json`;
  downloadFile(filename, JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
  showToast(`Базата е извезена (${filename})`);
}

async function handleExportShiftsJSON() {
  const payload = await db.exportShiftsOnly();
  const filename = `tipovi-smeni-${getTodayISO()}.json`;
  downloadFile(filename, JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
  showToast(`Извезени ${payload.shifts.length} типови смени (${filename})`);
}

async function handleExportTemplatesJSON(templateId = null) {
  const payload = await db.exportTemplatesOnly(templateId);
  const slug = templateId ? 'ciklus' : 'ciklusi-smeni';
  const filename = `${slug}-${getTodayISO()}.json`;
  downloadFile(filename, JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
  showToast(`Извезени ${payload.templates.length} циклуси (${filename})`);
}

async function handleShareBackup() {
  const payload = await db.exportBackup();
  const json = JSON.stringify(payload, null, 2);
  const filename = `raboten-kalendar-backup-${getTodayISO()}.json`;

  try {
    const file = new File([json], filename, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({
        title: 'Работен Календар — Резервна копија',
        text: 'Резервна копија на смени, шаблони и прекувремени часови.',
        files: [file]
      });
      showToast('Резервната копија е споделена!');
      return;
    }
  } catch (err) {
    if (err?.name === 'AbortError') return;
  }

  try {
    await navigator.clipboard.writeText(json);
    showToast('JSON базата е копирана во меморија (Clipboard).');
  } catch {
    downloadFile(filename, json, 'application/json;charset=utf-8');
    showToast('Базата е преземена како JSON датотека.');
  }
}

function handleExportCSV() {
  if (state.activeTab === 'stats' && state.statsMode === 'year') {
    const csv = buildYearCSV(state.viewYear, state.entriesMap, state.shifts, state.sundayHourlyRate);
    const filename = `smeni-${state.viewYear}-cela-godina.csv`;
    downloadFile(filename, csv, 'text/csv;charset=utf-8');
    showToast(`Годишниот преглед е извезен (${filename})`);
    return;
  }
  const csv = buildMonthCSV(state.viewYear, state.viewMonth, state.entriesMap, state.shifts, state.sundayHourlyRate);
  const filename = `smeni-${state.viewYear}-${String(state.viewMonth + 1).padStart(2, '0')}.csv`;
  downloadFile(filename, csv, 'text/csv;charset=utf-8');
  showToast(`Месечниот преглед е извезен (${filename})`);
}

function openScopedImportDialog(file, scope) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      const exportedAt = parsed?.exportedAt
        ? new Date(parsed.exportedAt).toLocaleString('mk-MK')
        : 'Непознато';

      let title = 'Увоз на локална база';
      let summaryLines = '';

      if (scope === 'shifts') {
        const validShifts = db.validateShiftsImport(parsed);
        title = 'Увоз на типови смени (JSON)';
        summaryLines = `
          <strong>Датотека:</strong> ${escapeHtml(file.name)}<br>
          <strong>Датум на извоз:</strong> ${escapeHtml(exportedAt)}<br>
          <strong>Пронајдени типови смени:</strong> ${validShifts.length} смени<br>
          <small>Ќе се ажурираат само типовите смени (календарот и шаблоните остануваат недопрени).</small>
        `;
      } else if (scope === 'templates') {
        const { templates, referencedShifts } = db.validateTemplatesImport(parsed);
        title = 'Увоз на шаблони и циклуси (JSON)';
        const refText = referencedShifts.length > 0
          ? ` (+ ${referencedShifts.length} поврзани смени ако недостасуваат)`
          : '';
        summaryLines = `
          <strong>Датотека:</strong> ${escapeHtml(file.name)}<br>
          <strong>Датум на извоз:</strong> ${escapeHtml(exportedAt)}<br>
          <strong>Пронајдени циклуси:</strong> ${templates.length} шаблони${escapeHtml(refText)}<br>
          <small>Ќе се увезат само шаблоните/циклусите (внесените денови во календарот остануваат недопрени).</small>
        `;
      } else {
        const clean = db.validateBackup(parsed);
        title = 'Увоз на локална база';
        summaryLines = `
          <strong>Датотека:</strong> ${escapeHtml(file.name)}<br>
          <strong>Датум на извоз:</strong> ${escapeHtml(exportedAt)}<br>
          <strong>Содржина:</strong> ${clean.entries.length} денови • ${clean.shifts.length} типови смени • ${clean.templates.length} шаблони
        `;
      }

      state.pendingImportPayload = parsed;
      state.pendingImportScope = scope;
      document.getElementById('importDialogTitle').textContent = title;
      document.getElementById('importSummaryBox').innerHTML = summaryLines;
      document.getElementById('importDialog').showModal();
    } catch (err) {
      showToast(err.message || 'Грешка при читање на JSON датотеката.');
    }
  };
  reader.readAsText(file);
}

function handleImportFileSelected(event, scope = 'full') {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  openScopedImportDialog(file, scope);
}

async function confirmImportBackup() {
  if (!state.pendingImportPayload) return;
  const mode = document.querySelector('input[name="importMode"]:checked')?.value || 'merge';
  const scope = state.pendingImportScope || 'full';

  try {
    let msg = '';
    if (scope === 'shifts') {
      const res = await db.importShiftsOnly(state.pendingImportPayload, mode);
      msg = `Увезени ${res.shiftsCount} типови смени.`;
    } else if (scope === 'templates') {
      const res = await db.importTemplatesOnly(state.pendingImportPayload, mode);
      const extra = res.addedShiftsCount > 0 ? ` (+ ${res.addedShiftsCount} нови смени)` : '';
      msg = `Увезени ${res.templatesCount} шаблони/циклуси${extra}.`;
    } else {
      const res = await db.importBackup(state.pendingImportPayload, mode);
      msg = `Увезени: ${res.entriesCount} денови, ${res.shiftsCount} смени, ${res.templatesCount} шаблони.`;
    }

    state.pendingImportPayload = null;
    state.pendingImportScope = 'full';
    await reloadStateFromDB();
    document.getElementById('importDialog').close();
    showToast(msg);
  } catch (err) {
    showToast(err.message || 'Неуспешен увоз на базата.');
  }
}

async function handleResetDatabase() {
  const ok = window.confirm('Дали си сигурен? Сите внесени смени во календарот ќе бидат избришани и ќе се вратат почетните смени и шаблони.');
  if (!ok) return;
  await db.resetAll();
  await reloadStateFromDB();
  showToast('Локалната база е ресетирана на почетни вредности.');
}

async function reloadStateFromDB() {
  const loaded = await db.loadAllState();
  state.shifts = loaded.shifts;
  state.entriesMap = loaded.entriesMap;
  state.holidaysMap = loaded.holidaysMap || new Map();
  state.templates = loaded.templates;
  state.sundayHourlyRate = Math.max(0, Number(loaded.sundayHourlyRate) || 0);
  applyTheme(loaded.theme);

  if (
    state.quickPaintShiftId !== '__CLEAR__' &&
    state.quickPaintShiftId !== '__HOLIDAY__' &&
    !state.shifts.some((s) => s.id === state.quickPaintShiftId)
  ) {
    state.quickPaintShiftId = state.shifts[0]?.id || '__CLEAR__';
  }

  renderCalendar();
  renderTemplates();
  renderShifts();
  renderStats();
  renderSettingsInfo();
}

// ======================================================
// EVENT BINDING & SWIPE GESTURES
// ======================================================
function bindEvents() {
  // Bottom Nav
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.target));
  });

  // Theme toggle
  const toggleTheme = async () => {
    const next = state.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    await db.setMeta('theme', next);
  };
  document.getElementById('themeToggleBtn').addEventListener('click', toggleTheme);
  document.getElementById('settingsThemeBtn').addEventListener('click', toggleTheme);

  // Month / Year Navigation
  document.getElementById('prevMonthBtn').addEventListener('click', () => changeMonth(-1));
  document.getElementById('nextMonthBtn').addEventListener('click', () => changeMonth(1));
  document.getElementById('todayBtn').addEventListener('click', jumpToToday);
  document.getElementById('statsPrevMonthBtn').addEventListener('click', () => {
    if (state.statsMode === 'year') {
      state.viewYear -= 1;
      renderCalendar();
      renderStats();
    } else {
      changeMonth(-1);
    }
  });
  document.getElementById('statsNextMonthBtn').addEventListener('click', () => {
    if (state.statsMode === 'year') {
      state.viewYear += 1;
      renderCalendar();
      renderStats();
    } else {
      changeMonth(1);
    }
  });

  document.querySelectorAll('.stats-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.statsMode = btn.dataset.statsMode;
      renderStats();
    });
  });

  document.getElementById('yearlyMonthsList').addEventListener('click', (e) => {
    const row = e.target.closest('[data-jump-month]');
    if (!row) return;
    state.viewMonth = Number(row.dataset.jumpMonth);
    state.statsMode = 'month';
    renderCalendar();
    renderStats();
  });

  // Touch Swipe Left/Right on Calendar
  let touchStartX = 0;
  let touchStartY = 0;
  const touchArea = document.getElementById('calendarTouchArea');
  touchArea.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }, { passive: true });
  touchArea.addEventListener('touchend', (e) => {
    if (e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      changeMonth(dx < 0 ? 1 : -1);
    }
  }, { passive: true });

  // Quick Paint Toolbar
  const qpToggle = document.getElementById('quickPaintToggle');
  qpToggle.addEventListener('click', () => {
    state.quickPaintEnabled = !state.quickPaintEnabled;
    qpToggle.setAttribute('aria-pressed', String(state.quickPaintEnabled));
    document.getElementById('quickPaintBar').classList.toggle('hidden', !state.quickPaintEnabled);
  });

  document.querySelectorAll('.slot-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.quickPaintSlot = btn.dataset.slot;
      document.querySelectorAll('.slot-btn').forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  document.getElementById('quickPaintChips').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-paint-shift]');
    if (!chip) return;
    state.quickPaintShiftId = chip.dataset.paintShift;
    renderQuickPaintChips();
  });

  document.getElementById('quickCycleBtn').addEventListener('click', () => openApplyCycleDialog());

  // Calendar Grid Click
  document.getElementById('calendarGrid').addEventListener('click', (e) => {
    const cell = e.target.closest('.day-cell[data-date]');
    if (!cell) return;
    handleCalendarDayClick(cell.dataset.date);
  });

  // Day Editor Events
  document.getElementById('primaryShiftPicker').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pick-primary]');
    if (!btn) return;
    const id = btn.dataset.pickPrimary;
    state.dayDraft.primaryShiftId = state.dayDraft.primaryShiftId === id ? null : id;
    renderDayEditorPickers();
    updateDayDraftSummary();
  });

  document.getElementById('addExtraShiftBtn').addEventListener('click', () => {
    const defaultShift = state.shifts.find((s) => s.id !== state.dayDraft.primaryShiftId) || state.shifts[0];
    if (!defaultShift) return;
    const isOtDefault = defaultShift.category === 'work' || defaultShift.category === 'overtime';
    state.dayDraft.extraShifts.push({ shiftId: defaultShift.id, isOvertime: isOtDefault });
    renderDayEditorPickers();
    updateDayDraftSummary();
  });

  document.getElementById('extraShiftsList').addEventListener('change', (e) => {
    const sel = e.target.closest('select[data-extra-shift-idx]');
    if (sel) {
      const idx = Number(sel.dataset.extraShiftIdx);
      state.dayDraft.extraShifts[idx].shiftId = sel.value;
      const chosen = getShiftById(sel.value);
      if (chosen && chosen.category !== 'work' && chosen.category !== 'overtime') {
        state.dayDraft.extraShifts[idx].isOvertime = false;
        renderDayEditorPickers();
      }
      updateDayDraftSummary();
      return;
    }
    const cb = e.target.closest('input[data-extra-ot-idx]');
    if (cb) {
      const idx = Number(cb.dataset.extraOtIdx);
      state.dayDraft.extraShifts[idx].isOvertime = cb.checked;
      updateDayDraftSummary();
    }
  });

  document.getElementById('dayIsHolidayInput').addEventListener('change', (e) => {
    state.dayDraft.isHoliday = e.target.checked;
    document.getElementById('dayHolidayNameInput').classList.toggle('hidden', !e.target.checked);
  });

  document.getElementById('extraShiftsList').addEventListener('click', (e) => {
    const rm = e.target.closest('[data-extra-remove]');
    if (!rm) return;
    const idx = Number(rm.dataset.extraRemove);
    state.dayDraft.extraShifts.splice(idx, 1);
    renderDayEditorPickers();
    updateDayDraftSummary();
  });

  document.getElementById('quickOtButtons').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-ot]');
    if (!btn) return;
    const val = Number(btn.dataset.ot) || 0;
    state.dayDraft.overtimeHours = val;
    document.getElementById('overtimeHoursInput').value = String(val);
    renderDayEditorPickers();
    updateDayDraftSummary();
  });

  document.getElementById('overtimeHoursInput').addEventListener('input', (e) => {
    state.dayDraft.overtimeHours = Math.max(0, Number(e.target.value) || 0);
    renderDayEditorPickers();
    updateDayDraftSummary();
  });

  document.getElementById('quickSundayHoursButtons').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-sun-h]');
    if (!btn) return;
    const val = Number(btn.dataset.sunH) || 0;
    state.dayDraft.sundayExtraHours = val;
    document.getElementById('sundayExtraHoursInput').value = String(val);
    renderDayEditorPickers();
    updateDayDraftSummary();
  });

  document.getElementById('sundayExtraHoursInput').addEventListener('input', (e) => {
    state.dayDraft.sundayExtraHours = Math.max(0, Number(e.target.value) || 0);
    renderDayEditorPickers();
    updateDayDraftSummary();
  });

  document.getElementById('dayForm').addEventListener('submit', saveDayDraft);
  document.getElementById('clearDayBtn').addEventListener('click', clearDayEntry);

  // Templates Events
  document.getElementById('addTemplateBtn').addEventListener('click', () => openTemplateDialog());
  document.getElementById('exportTemplatesJsonBtn').addEventListener('click', () => handleExportTemplatesJSON());
  document.getElementById('importTemplatesJsonBtn').addEventListener('click', () => {
    document.getElementById('importTemplatesFileInput').click();
  });
  document.getElementById('importTemplatesFileInput').addEventListener('change', (e) => {
    handleImportFileSelected(e, 'templates');
  });
  document.getElementById('templatesList').addEventListener('click', (e) => {
    const applyBtn = e.target.closest('[data-apply-tpl]');
    if (applyBtn) {
      openApplyCycleDialog(applyBtn.dataset.applyTpl);
      return;
    }
    const exportBtn = e.target.closest('[data-export-tpl]');
    if (exportBtn) {
      handleExportTemplatesJSON(exportBtn.dataset.exportTpl);
      return;
    }
    const editBtn = e.target.closest('[data-edit-tpl]');
    if (editBtn) {
      openTemplateDialog(editBtn.dataset.editTpl);
    }
  });

  // Apply Cycle Modal Events
  document.getElementById('applyTemplateSelect').addEventListener('change', () => {
    refreshApplyCycleOffsets();
    refreshApplyCyclePreview();
  });
  document.getElementById('applyStartDate').addEventListener('change', refreshApplyCyclePreview);
  document.getElementById('applyOffsetSelect').addEventListener('change', refreshApplyCyclePreview);
  document.getElementById('applyEndDate').addEventListener('change', refreshApplyCyclePreview);
  document.getElementById('durationPills').addEventListener('click', (e) => {
    const pill = e.target.closest('.dur-pill');
    if (!pill) return;
    state.applyDurationMode = pill.dataset.duration;
    document.querySelectorAll('#durationPills .dur-pill').forEach((p) => p.classList.toggle('active', p === pill));
    document.getElementById('customEndDateGroup').classList.toggle('hidden', state.applyDurationMode !== 'custom');
    refreshApplyCyclePreview();
  });
  document.getElementById('applyCycleForm').addEventListener('submit', applyCycleSubmit);

  // Template Builder Modal Events
  document.getElementById('tplAddDayBtn').addEventListener('click', () => {
    const lastId = state.tplDraftDays[state.tplDraftDays.length - 1]?.primaryShiftId || state.shifts[0]?.id || '';
    state.tplDraftDays.push({ primaryShiftId: lastId });
    renderTemplateDaysBuilder();
  });
  document.getElementById('tplDaysBuilder').addEventListener('change', (e) => {
    const sel = e.target.closest('select[data-tpl-day-index]');
    if (!sel) return;
    const idx = Number(sel.dataset.tplDayIndex);
    state.tplDraftDays[idx].primaryShiftId = sel.value;
  });
  document.getElementById('tplDaysBuilder').addEventListener('click', (e) => {
    const rm = e.target.closest('[data-tpl-remove]');
    if (!rm) return;
    const idx = Number(rm.dataset.tplRemove);
    state.tplDraftDays.splice(idx, 1);
    renderTemplateDaysBuilder();
  });
  document.getElementById('templateForm').addEventListener('submit', saveTemplateSubmit);
  document.getElementById('deleteTemplateBtn').addEventListener('click', deleteCurrentTemplate);

  // Shift Types Events
  document.getElementById('addShiftBtn').addEventListener('click', () => openShiftDialog());
  document.getElementById('saveGlobalSundayRateBtn').addEventListener('click', async () => {
    const val = Math.max(0, Number(document.getElementById('globalSundayRateInput').value) || 0);
    state.sundayHourlyRate = val;
    await db.setMeta('sundayHourlyRate', val);
    renderCalendar();
    renderStats();
    showToast(`Цената за 1 час во Недела е зачувана (${val} ден./ч).`);
  });
  document.getElementById('exportShiftsJsonBtn').addEventListener('click', handleExportShiftsJSON);
  document.getElementById('importShiftsJsonBtn').addEventListener('click', () => {
    document.getElementById('importShiftsFileInput').click();
  });
  document.getElementById('importShiftsFileInput').addEventListener('change', (e) => {
    handleImportFileSelected(e, 'shifts');
  });
  document.getElementById('shiftsList').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-edit-shift]');
    if (btn) openShiftDialog(btn.dataset.editShift);
  });
  document.getElementById('shiftCategoryInput').addEventListener('change', toggleShiftTimeVisibility);
  const autoRecalcShiftHours = () => {
    const start = document.getElementById('shiftStartInput').value;
    const end = document.getElementById('shiftEndInput').value;
    if (start && end) {
      const hrs = calculateDurationHours(start, end);
      document.getElementById('shiftDurationInput').value = String(hrs);
      const nightHrs = calculateNightOverlapHours(start, end, hrs, false);
      document.getElementById('shiftIsNightInput').checked = nightHrs > 0;
    }
    updateShiftNightPreview();
  };
  document.getElementById('shiftStartInput').addEventListener('change', autoRecalcShiftHours);
  document.getElementById('shiftEndInput').addEventListener('change', autoRecalcShiftHours);
  document.getElementById('shiftDurationInput').addEventListener('input', updateShiftNightPreview);
  document.getElementById('shiftIsNightInput').addEventListener('change', updateShiftNightPreview);
  document.getElementById('shiftColorPalette').addEventListener('click', (e) => {
    const sw = e.target.closest('[data-swatch]');
    if (!sw) return;
    renderColorPalette(sw.dataset.swatch);
  });
  document.getElementById('shiftColorInput').addEventListener('input', (e) => {
    renderColorPalette(e.target.value);
  });
  document.getElementById('shiftForm').addEventListener('submit', saveShiftSubmit);
  document.getElementById('deleteShiftBtn').addEventListener('click', deleteCurrentShift);

  // Stats Overtime Day Click -> open Day Editor
  document.getElementById('overtimeDaysList').addEventListener('click', (e) => {
    const row = e.target.closest('[data-open-day]');
    if (row) openDayDialog(row.dataset.openDay);
  });

  // Export / Import / Reset
  document.getElementById('exportJsonBtn').addEventListener('click', handleExportJSON);
  document.getElementById('shareBackupBtn').addEventListener('click', handleShareBackup);
  document.getElementById('exportCsvBtn').addEventListener('click', handleExportCSV);
  document.getElementById('exportMonthCsvSettingsBtn').addEventListener('click', handleExportCSV);
  document.getElementById('importJsonBtn').addEventListener('click', () => {
    document.getElementById('importFileInput').click();
  });
  document.getElementById('importFileInput').addEventListener('change', (e) => {
    handleImportFileSelected(e, 'full');
  });
  document.getElementById('confirmImportBtn').addEventListener('click', confirmImportBackup);
  document.getElementById('resetDbBtn').addEventListener('click', handleResetDatabase);
}

async function bootstrap() {
  attachDialogLightDismissFallbacks();
  bindEvents();

  try {
    await db.init();
    await reloadStateFromDB();
  } catch (err) {
    console.error('Disk DB init failed:', err);
    showToast('Серверот за диск база не е достапен — стартувај node server.mjs.');
  }

  // Support PWA shortcut hashes (#calendar, #templates, #stats)
  const hashTab = window.location.hash.replace('#', '');
  if (hashTab) switchTab(hashTab);

  initPWA({ onToast: showToast });
}

bootstrap();
