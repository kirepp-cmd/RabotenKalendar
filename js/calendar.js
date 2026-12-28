// Calendar grid builder, time/duration calculations, cycle expansion, and overtime statistics

export const MK_MONTHS = [
  'Јануари', 'Февруари', 'Март', 'Април', 'Мај', 'Јуни',
  'Јули', 'Август', 'Септември', 'Октомври', 'Ноември', 'Декември'
];

export const MK_WEEKDAYS_SHORT = ['Пон', 'Вто', 'Сре', 'Чет', 'Пет', 'Саб', 'Нед'];
export const MK_WEEKDAYS_FULL = [
  'Понеделник', 'Вторник', 'Среда', 'Четврток', 'Петок', 'Сабота', 'Недела'
];

export function pad2(n) {
  return String(n).padStart(2, '0');
}

export function formatDateISO(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseDateISO(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDaysISO(iso, days) {
  const d = parseDateISO(iso);
  d.setDate(d.getDate() + days);
  return formatDateISO(d);
}

export function getTodayISO() {
  return formatDateISO(new Date());
}

export function formatReadableDate(iso) {
  const d = parseDateISO(iso);
  const mondayIdx = (d.getDay() + 6) % 7;
  return `${MK_WEEKDAYS_FULL[mondayIdx]}, ${d.getDate()} ${MK_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatShortDate(iso) {
  const d = parseDateISO(iso);
  const mondayIdx = (d.getDay() + 6) % 7;
  return `${MK_WEEKDAYS_SHORT[mondayIdx]} ${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}`;
}

export function formatFullDayShortYear(iso) {
  const d = parseDateISO(iso);
  const mondayIdx = (d.getDay() + 6) % 7;
  const yy = String(d.getFullYear()).slice(-2);
  return `${MK_WEEKDAYS_FULL[mondayIdx]} ${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${yy}`;
}

/**
 * Calculates duration in hours between HH:MM start and HH:MM end.
 * Properly handles overnight shifts (e.g. 19:00 -> 07:00 = 12h, 22:00 -> 06:00 = 8h).
 */
export function calculateDurationHours(startTime, endTime) {
  if (!startTime || !endTime || !startTime.includes(':') || !endTime.includes(':')) {
    return 0;
  }
  const [sh, sm] = startTime.split(':').map(Number);
  const [eh, em] = endTime.split(':').map(Number);
  if ([sh, sm, eh, em].some(Number.isNaN)) return 0;

  const startMin = sh * 60 + sm;
  let endMin = eh * 60 + em;
  if (endMin <= startMin) {
    endMin += 24 * 60;
  }
  return Math.round(((endMin - startMin) / 60) * 100) / 100;
}

export function formatHours(hours) {
  const val = Math.round((Number(hours) || 0) * 100) / 100;
  return Number.isInteger(val) ? `${val}ч` : `${val.toFixed(1).replace(/\.0$/, '')}ч`;
}

export function formatMKD(amount) {
  const val = Math.round((Number(amount) || 0) * 100) / 100;
  const isInt = Math.abs(val - Math.round(val)) < 0.001;
  const fixed = isInt ? String(Math.round(val)) : val.toFixed(2);
  const [intPart, decPart] = fixed.split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return decPart ? `${grouped},${decPart} ден.` : `${grouped} ден.`;
}

/**
 * Calculates exact night-shift hours strictly inside the 22:00 - 06:00 window.
 * Examples:
 * - 22:00 -> 06:00 => 8h night (0h day)
 * - 19:00 -> 07:00 => 8h night (4h day)
 * - 06:00 -> 14:00 => 0h night
 * - 20:00 -> 04:00 => 6h night (2h day)
 */
export function calculateNightOverlapHours(startTime, endTime, durationHours = null, isNightFallback = false) {
  const maxDur = durationHours !== null && durationHours !== undefined
    ? Math.max(0, Number(durationHours) || 0)
    : null;

  if (startTime && endTime && startTime.includes(':') && endTime.includes(':')) {
    const [sh, sm] = startTime.split(':').map(Number);
    const [eh, em] = endTime.split(':').map(Number);
    if (![sh, sm, eh, em].some(Number.isNaN)) {
      const startMin = sh * 60 + sm;
      let endMin = eh * 60 + em;
      if (endMin <= startMin) {
        endMin += 24 * 60;
      }

      // 22:00-06:00 windows across a 48-hour span
      const nightWindows = [
        [0, 360],       // Day 1 00:00 - 06:00
        [1320, 1800],   // Day 1 22:00 - Day 2 06:00
        [2760, 2880]    // Day 2 22:00 - Day 2 24:00
      ];

      let overlapMin = 0;
      for (const [wStart, wEnd] of nightWindows) {
        overlapMin += Math.max(0, Math.min(endMin, wEnd) - Math.max(startMin, wStart));
      }

      let nightHrs = Math.round((overlapMin / 60) * 100) / 100;
      if (maxDur !== null) {
        nightHrs = Math.min(nightHrs, maxDur);
      }
      return nightHrs;
    }
  }

  return isNightFallback && maxDur !== null ? maxDur : 0;
}

/**
 * Computes daytime hours, 22:00-06:00 night hours, and MKD pay for a shift.
 */
export function calculateShiftPay(shift, fallbackHourlyRate = 0) {
  if (!shift) {
    return { totalHours: 0, dayHours: 0, nightHours: 0, dayPay: 0, nightPay: 0, totalPay: 0 };
  }

  const hrs = Math.max(0, Number(shift.durationHours) || 0);
  const baseRate = Math.max(0, Number(shift.hourlyRate) || 0) || Math.max(0, Number(fallbackHourlyRate) || 0);

  if (shift.category === 'work') {
    const nightHrs = calculateNightOverlapHours(shift.startTime, shift.endTime, hrs, shift.isNight);
    const dayHrs = Math.max(0, Math.round((hrs - nightHrs) * 100) / 100);
    const nightRate = Math.max(0, Number(shift.nightHourlyRate) || 0) || baseRate;
    const dayPay = Math.round(dayHrs * baseRate * 100) / 100;
    const nightPay = Math.round(nightHrs * nightRate * 100) / 100;
    return {
      totalHours: hrs,
      dayHours: dayHrs,
      nightHours: nightHrs,
      dayPay,
      nightPay,
      totalPay: Math.round((dayPay + nightPay) * 100) / 100
    };
  }

  if (shift.category === 'leave' || shift.category === 'overtime') {
    const pay = Math.round(hrs * baseRate * 100) / 100;
    return {
      totalHours: hrs,
      dayHours: hrs,
      nightHours: 0,
      dayPay: pay,
      nightPay: 0,
      totalPay: pay
    };
  }

  return { totalHours: 0, dayHours: 0, nightHours: 0, dayPay: 0, nightPay: 0, totalPay: 0 };
}

/**
 * Generates a 42-cell (6-week) Monday-first calendar grid for year/month (0-indexed month).
 */
export function buildMonthGrid(year, month) {
  const firstDay = new Date(year, month, 1);
  const startOffset = (firstDay.getDay() + 6) % 7; // 0 = Monday ... 6 = Sunday
  const gridStart = new Date(year, month, 1 - startOffset);
  const todayISO = getTodayISO();

  const cells = [];
  for (let i = 0; i < 42; i++) {
    const cellDate = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
    const iso = formatDateISO(cellDate);
    const dayOfWeek = (cellDate.getDay() + 6) % 7;
    cells.push({
      iso,
      dayNumber: cellDate.getDate(),
      inCurrentMonth: cellDate.getMonth() === month && cellDate.getFullYear() === year,
      isToday: iso === todayISO,
      isWeekend: dayOfWeek >= 5
    });
  }
  return cells;
}

/**
 * Generates entries from a cycle template starting at startDateISO.
 */
export function buildCycleEntries({
  template,
  startDateISO,
  daysCount,
  startOffset = 0,
  existingEntriesMap,
  overwrite = true
}) {
  if (!template || !Array.isArray(template.days) || template.days.length === 0) {
    return [];
  }
  const len = template.days.length;
  const results = [];
  const now = Date.now();

  for (let i = 0; i < daysCount; i++) {
    const dateISO = addDaysISO(startDateISO, i);
    const existing = existingEntriesMap?.get(dateISO);

    if (!overwrite && existing && (existing.primaryShiftId || existing.secondaryShiftId || (existing.overtimeHours || 0) > 0)) {
      continue;
    }

    const patternDay = template.days[(i + startOffset) % len];
    const primaryShiftId = patternDay.primaryShiftId || null;
    const secondaryShiftId = patternDay.secondaryShiftId || null;
    const overtimeHours = Number(patternDay.overtimeHours) || 0;
    const note = existing?.note || '';

    results.push({
      date: dateISO,
      primaryShiftId,
      extraShifts: secondaryShiftId
        ? [{ shiftId: secondaryShiftId, isOvertime: patternDay.secondaryIsOvertime ?? true }]
        : [],
      secondaryShiftId,
      secondaryIsOvertime: Boolean(secondaryShiftId ? (patternDay.secondaryIsOvertime ?? true) : true),
      overtimeHours,
      note,
      isEmpty: !primaryShiftId && !secondaryShiftId && overtimeHours === 0 && !note,
      updatedAt: now
    });
  }

  return results;
}

export function daysUntilEndOfMonth(startDateISO) {
  const start = parseDateISO(startDateISO);
  const endOfMonth = new Date(start.getFullYear(), start.getMonth() + 1, 0);
  const diffMs = endOfMonth.getTime() - start.getTime();
  return Math.max(1, Math.round(diffMs / 86400000) + 1);
}

export function daysBetweenInclusive(startDateISO, endDateISO) {
  const start = parseDateISO(startDateISO);
  const end = parseDateISO(endDateISO);
  const diffMs = end.getTime() - start.getTime();
  if (diffMs < 0) return 0;
  return Math.round(diffMs / 86400000) + 1;
}

/**
 * Returns normalized list of additional shifts ({ shiftId, isOvertime }) on a day entry.
 * Backward compatible with legacy single secondaryShiftId field.
 */
export function getEntryExtraShifts(entry) {
  if (!entry) return [];
  if (Array.isArray(entry.extraShifts)) {
    return entry.extraShifts
      .filter((item) => item && typeof item.shiftId === 'string' && item.shiftId)
      .map((item) => ({
        shiftId: item.shiftId,
        isOvertime: item.isOvertime !== false
      }));
  }
  if (entry.secondaryShiftId) {
    return [{
      shiftId: entry.secondaryShiftId,
      isOvertime: entry.secondaryIsOvertime !== false
    }];
  }
  return [];
}

/**
 * Splits a shift assigned to `dateISO` into calendar-day segments across midnight (00:00).
 * - Non-overnight shifts return 1 segment on `dateISO`.
 * - Overnight shifts (e.g. 19:00-07:00 on 31st) return 2 segments:
 *     1) `dateISO` (19:00-00:00 => 5h: 3h day + 2h night)
 *     2) `dateISO + 1 day` (00:00-07:00 => 7h: 6h night + 1h day)
 * Works identically for Sunday 00:00-00:00 tracking and month/year boundary carryover!
 */
export function splitShiftByCalendarDay(dateISO, shift, fallbackHourlyRate = 0) {
  if (!shift) return [];
  const totalHrs = Math.max(0, Number(shift.durationHours) || 0);
  const baseRate = Math.max(0, Number(shift.hourlyRate) || 0) || Math.max(0, Number(fallbackHourlyRate) || 0);
  const round2 = (n) => Math.round(n * 100) / 100;

  if (shift.category === 'work') {
    const nightRate = Math.max(0, Number(shift.nightHourlyRate) || 0) || baseRate;
    const hasTimes = shift.startTime && shift.endTime && shift.startTime.includes(':') && shift.endTime.includes(':');

    if (hasTimes) {
      const [sh, sm] = shift.startTime.split(':').map(Number);
      const [eh, em] = shift.endTime.split(':').map(Number);

      if (![sh, sm, eh, em].some(Number.isNaN)) {
        const startMin = sh * 60 + sm;
        const endMinRaw = eh * 60 + em;
        const crossesMidnight = endMinRaw <= startMin && endMinRaw > 0;

        if (crossesMidnight) {
          const spanDay1Min = 1440 - startMin;
          const spanDay2Min = endMinRaw;
          const spanTotalMin = spanDay1Min + spanDay2Min;
          const scale = spanTotalMin > 0 ? (totalHrs * 60) / spanTotalMin : 1;

          const hrs1 = round2((spanDay1Min * scale) / 60);
          const hrs2 = round2(Math.max(0, totalHrs - hrs1));

          // Night window on Day 1: [22:00..24:00] => [1320..1440]
          const night1Min = Math.max(0, Math.min(1440, 1440) - Math.max(startMin, 1320));
          const night1 = Math.min(hrs1, round2((night1Min * scale) / 60));
          const day1 = round2(Math.max(0, hrs1 - night1));

          // Night window on Day 2: [00:00..06:00] => [0..360]
          const night2Min = Math.max(0, Math.min(endMinRaw, 360) - 0);
          const night2 = Math.min(hrs2, round2((night2Min * scale) / 60));
          const day2 = round2(Math.max(0, hrs2 - night2));

          const day1Pay = round2(day1 * baseRate);
          const night1Pay = round2(night1 * nightRate);
          const day2Pay = round2(day2 * baseRate);
          const night2Pay = round2(night2 * nightRate);

          return [
            {
              date: dateISO,
              sourceDate: dateISO,
              isCarryover: false,
              totalHours: hrs1,
              dayHours: day1,
              nightHours: night1,
              dayPay: day1Pay,
              nightPay: night1Pay,
              totalPay: round2(day1Pay + night1Pay)
            },
            {
              date: addDaysISO(dateISO, 1),
              sourceDate: dateISO,
              isCarryover: true,
              totalHours: hrs2,
              dayHours: day2,
              nightHours: night2,
              dayPay: day2Pay,
              nightPay: night2Pay,
              totalPay: round2(day2Pay + night2Pay)
            }
          ];
        }
      }
    }

    // Same-day work shift
    const pay = calculateShiftPay(shift, fallbackHourlyRate);
    return [{
      date: dateISO,
      sourceDate: dateISO,
      isCarryover: false,
      ...pay
    }];
  }

  // Leave / overtime / rest shifts stay on their assigned date
  const pay = calculateShiftPay(shift, fallbackHourlyRate);
  return [{
    date: dateISO,
    sourceDate: dateISO,
    isCarryover: false,
    ...pay
  }];
}

/**
 * Core statistics calculator for a date window [startISO, endISO] (monthly or full-year).
 * - Splits overnight shifts strictly at 00:00 across dates/months/years.
 * - Tracks Sunday work hours (00:00–00:00 Sunday, including working shifts & Sunday overtime).
 * - Strictly separates regular working shifts from overtime hours.
 * - Calculates exact 22:00–06:00 night hours and MKD earnings.
 */
function computeStatsForWindow(entriesMap, shifts, startISO, endISO, globalSundayRate = 0) {
  const shiftMap = new Map(shifts.map((s) => [s.id, s]));
  const overtimeShiftDef = shifts.find((s) => s.id === 'shift-overtime' || s.category === 'overtime') || null;
  const defaultOvertimeRate = Math.max(0, Number(overtimeShiftDef?.hourlyRate) || 0);
  const sundayGlobalRate = Math.max(0, Number(globalSundayRate) || 0);
  const round2 = (n) => Math.round(n * 100) / 100;

  const isInWindow = (iso) => iso >= startISO && iso <= endISO;
  const isSunday = (iso) => parseDateISO(iso).getDay() === 0;
  const prevDayISO = addDaysISO(startISO, -1);

  const getSundayRateForShift = (shiftObj) => (
    Math.max(0, Number(shiftObj?.sundayHourlyRate) || 0) || sundayGlobalRate
  );

  let regularHours = 0;
  let paidLeaveHours = 0;
  let extraOvertimeHours = 0;
  let extraShiftsOvertimeHours = 0;
  let nightHours = 0;
  let workDays = 0;
  let workShiftCount = 0;
  let multiShiftDays = 0;
  let restDays = 0;
  let leaveDays = 0;
  let overtimeDaysCount = 0;

  // Sunday work tracking (00:00 - 00:00 Sunday, both working & overtime hours)
  let sundayWorkHours = 0;
  let sundayOvertimeHours = 0;
  const sundayDatesSet = new Set();

  // Midnight boundary carryover tracking
  let carryoverInHours = 0;
  let carryoverOutHours = 0;
  const carryoverInDetails = [];
  const carryoverOutDetails = [];

  // MKD earnings breakdown (5 mutually exclusive buckets summing to totalEarnings)
  let regularDayEarnings = 0;
  let nightEarnings = 0;
  let paidLeaveEarnings = 0;
  let overtimeEarnings = 0;
  let sundayEarnings = 0;

  const byShift = new Map();
  for (const s of shifts) {
    byShift.set(s.id, {
      shift: s,
      primaryCount: 0,
      secondaryCount: 0,
      totalCount: 0,
      hours: 0,
      nightHours: 0,
      earnings: 0
    });
  }

  const overtimeDetails = [];

  // Collect candidate entries: from day before window start (for overnight carryover into day 1) through endISO
  const candidateEntries = [];
  for (const [dateISO, entry] of entriesMap.entries()) {
    if (dateISO >= prevDayISO && dateISO <= endISO) {
      candidateEntries.push(entry);
    }
  }
  candidateEntries.sort((a, b) => a.date.localeCompare(b.date));

  for (const entry of candidateEntries) {
    const entryInWindow = isInWindow(entry.date);
    const primary = entry.primaryShiftId ? shiftMap.get(entry.primaryShiftId) : null;
    const extras = getEntryExtraShifts(entry);
    const extraShiftObjs = extras
      .map((item) => ({ shift: shiftMap.get(item.shiftId) || null, isOvertime: item.isOvertime }))
      .filter((item) => item.shift !== null);
    const extraOT = Math.max(0, Number(entry.overtimeHours) || 0);

    let dayHasRegularWork = false;
    let dayRegularShifts = 0;
    let dayExtraShiftOTInWindow = 0;

    // 1. Primary shift (split across midnight if overnight)
    if (primary) {
      const segments = splitShiftByCalendarDay(entry.date, primary);
      const rec = byShift.get(primary.id);
      const countsAsSundayWork = primary.category === 'work' && primary.id !== 'shift-excess';

      if (entryInWindow && rec && primary.category !== 'overtime') {
        rec.primaryCount += 1;
        rec.totalCount += 1;
      }

      if (entryInWindow) {
        if (primary.category === 'work') {
          dayHasRegularWork = true;
          dayRegularShifts += 1;
        } else if (primary.category === 'rest') {
          restDays += 1;
        } else if (primary.category === 'leave') {
          leaveDays += 1;
        }
      }

      for (const seg of segments) {
        const segInWindow = isInWindow(seg.date);

        // Track boundary carryovers for transparent UI reporting
        if (!entryInWindow && segInWindow && seg.isCarryover && seg.totalHours > 0) {
          carryoverInHours += seg.totalHours;
          carryoverInDetails.push({
            fromDate: seg.sourceDate,
            toDate: seg.date,
            shift: primary,
            hours: seg.totalHours
          });
        } else if (entryInWindow && !segInWindow && seg.isCarryover && seg.totalHours > 0) {
          carryoverOutHours += seg.totalHours;
          carryoverOutDetails.push({
            fromDate: seg.sourceDate,
            toDate: seg.date,
            shift: primary,
            hours: seg.totalHours
          });
        }

        if (!segInWindow) continue;

        const segOnSunday = isSunday(seg.date);
        const effSunRate = getSundayRateForShift(primary);
        const sundaySegPay = effSunRate > 0 ? round2(seg.totalHours * effSunRate) : seg.totalPay;

        if (rec && primary.category !== 'overtime') {
          rec.hours += seg.totalHours;
          rec.nightHours += seg.nightHours;
          rec.earnings += (countsAsSundayWork && segOnSunday && seg.totalHours > 0) ? sundaySegPay : seg.totalPay;
        }

        if (primary.category === 'work') {
          regularHours += seg.totalHours;
          nightHours += seg.nightHours;

          if (countsAsSundayWork && segOnSunday && seg.totalHours > 0) {
            sundayWorkHours += seg.totalHours;
            sundayEarnings += sundaySegPay;
            sundayDatesSet.add(seg.date);
          } else {
            regularDayEarnings += seg.dayPay;
            nightEarnings += seg.nightPay;
          }
        } else if (primary.category === 'overtime') {
          if (seg.totalHours > 0) {
            extraShiftsOvertimeHours += seg.totalHours;
            dayExtraShiftOTInWindow += seg.totalHours;
            if (segOnSunday) {
              sundayOvertimeHours += seg.totalHours;
              sundayEarnings += sundaySegPay;
              sundayDatesSet.add(seg.date);
            } else {
              overtimeEarnings += seg.totalPay;
            }
          }
        } else if (primary.category === 'leave') {
          if (seg.totalHours > 0) {
            regularHours += seg.totalHours;
            paidLeaveHours += seg.totalHours;
            paidLeaveEarnings += seg.totalPay;
          }
        }
      }
    }

    // 2. Extra shifts on the same day (also split across midnight if overnight)
    for (const item of extraShiftObjs) {
      const s = item.shift;
      const fallbackRate = item.isOvertime ? defaultOvertimeRate : 0;
      const segments = splitShiftByCalendarDay(entry.date, s, fallbackRate);
      const rec = byShift.get(s.id);
      const countsAsSundayWork = s.category === 'work' && s.id !== 'shift-excess';

      if (entryInWindow && rec && s.category !== 'overtime') {
        rec.secondaryCount += 1;
        rec.totalCount += 1;
      }

      if (entryInWindow && s.category === 'work' && !item.isOvertime) {
        dayHasRegularWork = true;
        dayRegularShifts += 1;
      }

      for (const seg of segments) {
        const segInWindow = isInWindow(seg.date);

        if (!entryInWindow && segInWindow && seg.isCarryover && seg.totalHours > 0) {
          carryoverInHours += seg.totalHours;
          carryoverInDetails.push({
            fromDate: seg.sourceDate,
            toDate: seg.date,
            shift: s,
            hours: seg.totalHours
          });
        } else if (entryInWindow && !segInWindow && seg.isCarryover && seg.totalHours > 0) {
          carryoverOutHours += seg.totalHours;
          carryoverOutDetails.push({
            fromDate: seg.sourceDate,
            toDate: seg.date,
            shift: s,
            hours: seg.totalHours
          });
        }

        if (!segInWindow) continue;

        const segOnSunday = isSunday(seg.date);
        const effSunRate = getSundayRateForShift(s);
        const sundaySegPay = effSunRate > 0 ? round2(seg.totalHours * effSunRate) : seg.totalPay;

        if (rec && s.category !== 'overtime') {
          rec.hours += seg.totalHours;
          rec.nightHours += seg.nightHours;
          rec.earnings += (countsAsSundayWork && segOnSunday && seg.totalHours > 0) ? sundaySegPay : seg.totalPay;
        }

        if (s.category === 'overtime') {
          if (seg.totalHours > 0) {
            extraShiftsOvertimeHours += seg.totalHours;
            dayExtraShiftOTInWindow += seg.totalHours;
            if (segOnSunday) {
              sundayOvertimeHours += seg.totalHours;
              sundayEarnings += sundaySegPay;
              sundayDatesSet.add(seg.date);
            } else {
              overtimeEarnings += seg.totalPay;
            }
          }
        } else if (s.category === 'work') {
          nightHours += seg.nightHours;
          if (item.isOvertime) {
            extraShiftsOvertimeHours += seg.totalHours;
            dayExtraShiftOTInWindow += seg.totalHours;
            if (countsAsSundayWork && segOnSunday && seg.totalHours > 0) {
              sundayOvertimeHours += seg.totalHours;
              sundayEarnings += sundaySegPay;
              sundayDatesSet.add(seg.date);
            } else {
              overtimeEarnings += seg.totalPay;
            }
          } else {
            regularHours += seg.totalHours;
            if (countsAsSundayWork && segOnSunday && seg.totalHours > 0) {
              sundayWorkHours += seg.totalHours;
              sundayEarnings += sundaySegPay;
              sundayDatesSet.add(seg.date);
            } else {
              regularDayEarnings += seg.dayPay;
              nightEarnings += seg.nightPay;
            }
          }
        } else if (s.category === 'leave' && seg.totalHours > 0) {
          regularHours += seg.totalHours;
          paidLeaveHours += seg.totalHours;
          paidLeaveEarnings += seg.totalPay;
        }
      }
    }

    // 3. Explicit overtime hours, standalone Sunday working hours, & day counters (only for entries dated inside this window)
    if (entryInWindow) {
      const sunExtra = isSunday(entry.date) ? Math.max(0, Number(entry.sundayExtraHours) || 0) : 0;
      if (sunExtra > 0) {
        regularHours += sunExtra;
        sundayWorkHours += sunExtra;
        sundayDatesSet.add(entry.date);
        dayHasRegularWork = true;
        const effSunWorkRate = sundayGlobalRate || Math.max(0, Number(primary?.sundayHourlyRate) || 0) || Math.max(0, Number(primary?.hourlyRate) || 0);
        sundayEarnings += round2(sunExtra * effSunWorkRate);
      }

      if (extraOT > 0) {
        extraOvertimeHours += extraOT;
        if (isSunday(entry.date)) {
          sundayOvertimeHours += extraOT;
          sundayDatesSet.add(entry.date);
          const effSunOtRate = sundayGlobalRate || defaultOvertimeRate || Math.max(0, Number(primary?.hourlyRate) || 0);
          sundayEarnings += round2(extraOT * effSunOtRate);
        } else {
          const effectiveOtRate = defaultOvertimeRate || Math.max(0, Number(primary?.hourlyRate) || 0);
          overtimeEarnings += round2(extraOT * effectiveOtRate);
        }
      }

      const totalAssignedCount = (primary ? 1 : 0) + extraShiftObjs.length;
      if (totalAssignedCount >= 2) {
        multiShiftDays += 1;
      }

      if (dayHasRegularWork) {
        workDays += 1;
        workShiftCount += dayRegularShifts;
      }

      const totalDayOT = round2(dayExtraShiftOTInWindow + extraOT);
      if (totalDayOT > 0 || totalAssignedCount >= 2) {
        if (totalDayOT > 0) overtimeDaysCount += 1;
        overtimeDetails.push({
          date: entry.date,
          primary,
          extraShifts: extraShiftObjs,
          secondary: extraShiftObjs[0]?.shift || null,
          secondaryIsOvertime: extraShiftObjs[0]?.isOvertime ?? true,
          secondShiftOvertimeHours: round2(dayExtraShiftOTInWindow),
          extraOvertimeHours: extraOT,
          totalOvertimeHours: totalDayOT,
          note: entry.note || ''
        });
      }
    }
  }

  const totalOvertimeHours = round2(extraOvertimeHours + extraShiftsOvertimeHours);
  const totalRegularHours = round2(regularHours);
  const totalHours = round2(totalRegularHours + totalOvertimeHours);
  const totalSundayHours = round2(sundayWorkHours + sundayOvertimeHours);

  const rDayEarn = round2(regularDayEarnings);
  const rNightEarn = round2(nightEarnings);
  const rLeaveEarn = round2(paidLeaveEarnings);
  const rOtEarn = round2(overtimeEarnings);
  const rSunEarn = round2(sundayEarnings);
  const totalEarnings = round2(rDayEarn + rNightEarn + rLeaveEarn + rOtEarn + rSunEarn);

  const shiftBreakdown = Array.from(byShift.values())
    .filter((item) => (item.totalCount > 0 || item.hours > 0) && item.shift.category !== 'overtime')
    .map((item) => ({
      ...item,
      hours: round2(item.hours),
      nightHours: round2(item.nightHours),
      earnings: round2(item.earnings)
    }));
  shiftBreakdown.sort((a, b) => b.hours - a.hours || b.totalCount - a.totalCount || (a.shift.order ?? 99) - (b.shift.order ?? 99));

  return {
    totalHours,
    regularHours: totalRegularHours,
    paidLeaveHours: round2(paidLeaveHours),
    totalOvertimeHours,
    extraOvertimeHours: round2(extraOvertimeHours),
    secondShiftOvertimeHours: round2(extraShiftsOvertimeHours),
    extraShiftsOvertimeHours: round2(extraShiftsOvertimeHours),
    nightHours: round2(nightHours),
    sundayWorkHours: round2(sundayWorkHours),
    sundayOvertimeHours: round2(sundayOvertimeHours),
    sundayHours: totalSundayHours,
    sundayDaysCount: sundayDatesSet.size,
    carryoverInHours: round2(carryoverInHours),
    carryoverOutHours: round2(carryoverOutHours),
    carryoverInDetails,
    carryoverOutDetails,
    workDays,
    workShiftCount,
    doubleShiftDays: multiShiftDays,
    multiShiftDays,
    overtimeDaysCount,
    restDays,
    leaveDays,
    regularDayEarnings: rDayEarn,
    nightEarnings: rNightEarn,
    paidLeaveEarnings: rLeaveEarn,
    overtimeEarnings: rOtEarn,
    sundayEarnings: rSunEarn,
    totalEarnings,
    shiftBreakdown,
    overtimeDetails
  };
}

/**
 * Calculates Orthodox Easter Monday (Gregorian calendar) for any year.
 */
function getOrthodoxEasterMondayISO(year) {
  const a = year % 4;
  const b = year % 7;
  const c = year % 19;
  const d = (19 * c + 15) % 30;
  const e = (2 * a + 4 * b - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31); // Julian month (3=Mar, 4=Apr)
  const day = ((d + e + 114) % 31) + 1;         // Julian day
  // Julian -> Gregorian offset (+13 days for 1900-2099), +1 day for Easter Monday
  const gregorian = new Date(year, month - 1, day + 13 + 1);
  return formatDateISO(gregorian);
}

/**
 * Official public holidays (non-working days for all citizens) in North Macedonia.
 * Includes exact published dates for 2026 & 2027 (incl. Easter Monday & Ramazan Bajram).
 */
export function getMKHolidaysForYear(year) {
  const y = Number(year);
  const fixed = [
    { date: `${y}-01-01`, name: 'Нова Година' },
    { date: `${y}-01-07`, name: 'Божиќ' },
    { date: `${y}-05-01`, name: 'Ден на трудот' },
    { date: `${y}-05-24`, name: 'Св. Кирил и Методиј' },
    { date: `${y}-08-02`, name: 'Ден на Републиката (Илинден)' },
    { date: `${y}-09-08`, name: 'Ден на независноста' },
    { date: `${y}-10-11`, name: 'Ден на народното востание' },
    { date: `${y}-10-23`, name: 'Ден на македонската револуционерна борба' },
    { date: `${y}-12-08`, name: 'Св. Климент Охридски' }
  ];

  const movableByYear = {
    2026: [
      { date: '2026-03-20', name: 'Рамазан Бајрам (прв ден)' },
      { date: '2026-04-13', name: 'Велигден (втор ден)' }
    ],
    2027: [
      { date: '2027-03-09', name: 'Рамазан Бајрам (прв ден)' },
      { date: '2027-05-03', name: 'Велигден (втор ден)' }
    ]
  };

  const movable = movableByYear[y] || [
    { date: getOrthodoxEasterMondayISO(y), name: 'Велигден (втор ден)' }
  ];

  return [...fixed, ...movable].sort((a, b) => a.date.localeCompare(b.date));
}

export function getFixedMKHolidaysForYear(year) {
  return getMKHolidaysForYear(year);
}

/**
 * Checks whether a date is a State Holiday OR an automatically observed non-working Monday
 * because a State Holiday fell on the preceding Sunday (per Macedonian Law on Holidays).
 */
export function getObservedHolidayInfo(dateISO, holidaysMap = null) {
  if (!holidaysMap || holidaysMap.size === 0) return null;

  const direct = holidaysMap.get(dateISO);
  if (direct) {
    return {
      isHoliday: true,
      isObservedMonday: false,
      date: dateISO,
      name: direct.name || 'Државен празник'
    };
  }

  const d = parseDateISO(dateISO);
  if (d.getDay() === 1) {
    // Monday: check if Sunday (previous day) is a State Holiday
    const sundayISO = addDaysISO(dateISO, -1);
    const sundayHol = holidaysMap.get(sundayISO);
    if (sundayHol) {
      return {
        isHoliday: true,
        isObservedMonday: true,
        date: dateISO,
        sourceDate: sundayISO,
        name: `${sundayHol.name || 'Државен празник'} (неработен понеделник)`
      };
    }
  }

  return null;
}

/**
 * Calculates required monthly working hours (Фонд на часови):
 * Monday–Friday × 8h, excluding Saturdays, Sundays, State Holidays,
 * and Mondays transferred from a State Holiday falling on Sunday.
 */
export function calculateMonthTargetHours(year, month, holidaysMap = null) {
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  let targetWorkDays = 0;
  let weekdayHolidaysCount = 0;
  let observedMondaysCount = 0;
  let totalHolidaysInMonth = 0;

  for (let day = 1; day <= daysInMonth; day++) {
    const d = new Date(year, month, day);
    const dow = d.getDay(); // 0 = Sun, 6 = Sat
    const iso = `${year}-${pad2(month + 1)}-${pad2(day)}`;
    const holInfo = getObservedHolidayInfo(iso, holidaysMap);

    if (holInfo) totalHolidaysInMonth += 1;

    if (dow === 0 || dow === 6) continue;
    if (holInfo) {
      weekdayHolidaysCount += 1;
      if (holInfo.isObservedMonday) observedMondaysCount += 1;
      continue;
    }
    targetWorkDays += 1;
  }

  return {
    targetWorkDays,
    targetWorkHours: targetWorkDays * 8,
    weekdayHolidaysCount,
    observedMondaysCount,
    totalHolidaysInMonth
  };
}

export function calculateMonthStats(year, month, entriesMap, shifts, holidaysMap = null, sundayHourlyRate = 0) {
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const startISO = `${year}-${pad2(month + 1)}-01`;
  const endISO = `${year}-${pad2(month + 1)}-${pad2(daysInMonth)}`;
  const core = computeStatsForWindow(entriesMap, shifts, startISO, endISO, sundayHourlyRate);
  const target = calculateMonthTargetHours(year, month, holidaysMap);
  return {
    year,
    month,
    ...core,
    ...target,
    hoursDiffFromTarget: Math.round((core.regularHours - target.targetWorkHours) * 100) / 100
  };
}

export function calculateYearStats(year, entriesMap, shifts, holidaysMap = null, sundayHourlyRate = 0) {
  const startISO = `${year}-01-01`;
  const endISO = `${year}-12-31`;

  const monthlyBreakdown = [];
  let targetWorkDays = 0;
  let targetWorkHours = 0;
  let weekdayHolidaysCount = 0;
  let totalHolidaysInYear = 0;

  for (let m = 0; m < 12; m++) {
    const mStats = calculateMonthStats(year, m, entriesMap, shifts, holidaysMap, sundayHourlyRate);
    targetWorkDays += mStats.targetWorkDays;
    targetWorkHours += mStats.targetWorkHours;
    weekdayHolidaysCount += mStats.weekdayHolidaysCount;
    totalHolidaysInYear += mStats.totalHolidaysInMonth;

    monthlyBreakdown.push({
      month: m,
      label: MK_MONTHS[m],
      regularHours: mStats.regularHours,
      totalOvertimeHours: mStats.totalOvertimeHours,
      overtimeDaysCount: mStats.overtimeDaysCount,
      totalHours: mStats.totalHours,
      nightHours: mStats.nightHours,
      sundayHours: mStats.sundayHours,
      sundayEarnings: mStats.sundayEarnings,
      totalEarnings: mStats.totalEarnings,
      targetWorkDays: mStats.targetWorkDays,
      targetWorkHours: mStats.targetWorkHours,
      weekdayHolidaysCount: mStats.weekdayHolidaysCount,
      workDays: mStats.workDays,
      workShiftCount: mStats.workShiftCount
    });
  }

  const core = computeStatsForWindow(entriesMap, shifts, startISO, endISO, sundayHourlyRate);
  return {
    year,
    monthlyBreakdown,
    ...core,
    targetWorkDays,
    targetWorkHours,
    weekdayHolidaysCount,
    totalHolidaysInMonth: totalHolidaysInYear,
    hoursDiffFromTarget: Math.round((core.regularHours - targetWorkHours) * 100) / 100
  };
}

/**
 * Aggregates exact midnight-split per-day totals (regular, night 22-06, sunday, overtime, earnings)
 * for every calendar date in [startISO, endISO], including overnight carryover from day before startISO.
 */
function buildDailyAggregates(entriesMap, shifts, startISO, endISO, globalSundayRate = 0) {
  const shiftMap = new Map(shifts.map((s) => [s.id, s]));
  const otDef = shifts.find((s) => s.id === 'shift-overtime' || s.category === 'overtime') || null;
  const defaultOtRate = Math.max(0, Number(otDef?.hourlyRate) || 0);
  const sundayGlobalRate = Math.max(0, Number(globalSundayRate) || 0);
  const prevDayISO = addDaysISO(startISO, -1);
  const isSunday = (iso) => parseDateISO(iso).getDay() === 0;
  const map = new Map();

  const ensure = (iso) => {
    if (!map.has(iso)) {
      map.set(iso, { reg: 0, night: 0, ot: 0, sunday: 0, pay: 0, carryoverNote: '' });
    }
    return map.get(iso);
  };

  for (const [dateISO, entry] of entriesMap.entries()) {
    if (dateISO < prevDayISO || dateISO > endISO) continue;
    const s1 = entry.primaryShiftId ? shiftMap.get(entry.primaryShiftId) : null;
    const extras = getEntryExtraShifts(entry)
      .map((item) => ({ shift: shiftMap.get(item.shiftId) || null, isOvertime: item.isOvertime }))
      .filter((item) => item.shift !== null);

    const applyShift = (shiftObj, isOvertimeFlag) => {
      if (!shiftObj) return;
      const fallbackRate = isOvertimeFlag ? defaultOtRate : 0;
      const segs = splitShiftByCalendarDay(dateISO, shiftObj, fallbackRate);
      const countsSunday = shiftObj.category === 'work' && shiftObj.id !== 'shift-excess';
      const effSunRate = Math.max(0, Number(shiftObj.sundayHourlyRate) || 0) || sundayGlobalRate;

      for (const seg of segs) {
        if (seg.date < startISO || seg.date > endISO) continue;
        const agg = ensure(seg.date);
        const segOnSun = isSunday(seg.date);
        const segPay = ((countsSunday || shiftObj.category === 'overtime') && segOnSun && effSunRate > 0)
          ? (seg.totalHours * effSunRate)
          : seg.totalPay;
        agg.pay += segPay;

        if (seg.isCarryover && seg.totalHours > 0) {
          agg.carryoverNote = agg.carryoverNote
            ? `${agg.carryoverNote}; Пренос по 00:00 (${formatHours(seg.totalHours)})`
            : `Пренос од ${seg.sourceDate} по 00:00 (${formatHours(seg.totalHours)})`;
        }
        if (shiftObj.category === 'overtime') {
          agg.ot += seg.totalHours;
          if (segOnSun) agg.sunday += seg.totalHours;
        } else if (shiftObj.category === 'leave') {
          agg.reg += seg.totalHours;
        } else if (shiftObj.category === 'work') {
          agg.night += seg.nightHours;
          if (isOvertimeFlag) agg.ot += seg.totalHours;
          else agg.reg += seg.totalHours;
          if (countsSunday && segOnSun) agg.sunday += seg.totalHours;
        }
      }
    };

    applyShift(s1, false);
    for (const item of extras) {
      applyShift(item.shift, item.isOvertime);
    }

    if (dateISO >= startISO && dateISO <= endISO) {
      const sunExtra = isSunday(dateISO) ? Math.max(0, Number(entry.sundayExtraHours) || 0) : 0;
      if (sunExtra > 0) {
        const agg = ensure(dateISO);
        agg.reg += sunExtra;
        agg.sunday += sunExtra;
        const effSunRate = sundayGlobalRate || Math.max(0, Number(s1?.sundayHourlyRate) || 0) || Math.max(0, Number(s1?.hourlyRate) || 0);
        agg.pay += sunExtra * effSunRate;
      }

      if (Number(entry.overtimeHours) > 0) {
        const extraOT = Number(entry.overtimeHours);
        const agg = ensure(dateISO);
        agg.ot += extraOT;
        if (isSunday(dateISO)) {
          agg.sunday += extraOT;
          const effSunOtRate = sundayGlobalRate || defaultOtRate || Math.max(0, Number(s1?.hourlyRate) || 0);
          agg.pay += extraOT * effSunOtRate;
        } else {
          const effOtRate = defaultOtRate || Math.max(0, Number(s1?.hourlyRate) || 0);
          agg.pay += extraOT * effOtRate;
        }
      }
    }
  }

  return map;
}

/**
 * Generates CSV text for a given year across all 12 months (with midnight split & Sunday hours).
 */
export function buildYearCSV(year, entriesMap, shifts, sundayHourlyRate = 0) {
  const shiftMap = new Map(shifts.map((s) => [s.id, s]));
  const startISO = `${year}-01-01`;
  const endISO = `${year}-12-31`;
  const dailyAgg = buildDailyAggregates(entriesMap, shifts, startISO, endISO, sundayHourlyRate);
  const round2 = (n) => Math.round(n * 100) / 100;
  const rows = [
    ['Датум', 'Месец', 'Ден', 'Смена 1', 'Време 1', 'Дополнителни смени', 'Редовни (ч)', 'Ноќни 22-06 (ч)', 'Недела (ч)', 'Прекувремени (ч)', 'Вкупно (ч)', 'Заработка (МКД)', 'Забелешка']
  ];

  for (let m = 0; m < 12; m++) {
    const daysInMonth = new Date(year, m + 1, 0).getDate();
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${year}-${pad2(m + 1)}-${pad2(day)}`;
      const entry = entriesMap.get(iso);
      const agg = dailyAgg.get(iso);
      if (!entry && !agg) continue;

      const d = parseDateISO(iso);
      const weekday = MK_WEEKDAYS_FULL[(d.getDay() + 6) % 7];
      const s1 = entry?.primaryShiftId ? shiftMap.get(entry.primaryShiftId) : null;
      const extras = getEntryExtraShifts(entry)
        .map((item) => ({ shift: shiftMap.get(item.shiftId) || null, isOvertime: item.isOvertime }))
        .filter((item) => item.shift !== null);

      const reg = round2(agg?.reg || 0);
      const night = round2(agg?.night || 0);
      const sunday = round2(agg?.sunday || 0);
      const ot = round2(agg?.ot || 0);
      const pay = round2(agg?.pay || 0);
      const noteParts = [entry?.note || '', agg?.carryoverNote || ''].filter(Boolean).join(' | ');

      const fmtTime = (s) => (s?.startTime && s?.endTime ? `${s.startTime}-${s.endTime}` : '');
      const extrasLabel = extras.map((item) => item.shift.name).join(' + ');
      rows.push([
        iso,
        MK_MONTHS[m],
        weekday,
        s1 ? s1.name : '',
        fmtTime(s1),
        extrasLabel,
        reg,
        night,
        sunday,
        ot,
        round2(reg + ot),
        pay,
        noteParts.replace(/"/g, '""')
      ]);
    }
  }

  return '\uFEFF' + rows.map((r) => r.map((v) => `"${v}"`).join(',')).join('\n');
}

/**
 * Generates CSV text for a given month so the user can share/open in Excel/Sheets.
 */
export function buildMonthCSV(year, month, entriesMap, shifts, sundayHourlyRate = 0) {
  const shiftMap = new Map(shifts.map((s) => [s.id, s]));
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const startISO = `${year}-${pad2(month + 1)}-01`;
  const endISO = `${year}-${pad2(month + 1)}-${pad2(daysInMonth)}`;
  const dailyAgg = buildDailyAggregates(entriesMap, shifts, startISO, endISO, sundayHourlyRate);
  const round2 = (n) => Math.round(n * 100) / 100;
  const rows = [
    ['Датум', 'Ден', 'Смена 1', 'Време 1', 'Дополнителни смени', 'Редовни (ч)', 'Ноќни 22-06 (ч)', 'Недела (ч)', 'Прекувремени (ч)', 'Вкупно (ч)', 'Заработка (МКД)', 'Забелешка']
  ];

  for (let day = 1; day <= daysInMonth; day++) {
    const iso = `${year}-${pad2(month + 1)}-${pad2(day)}`;
    const d = parseDateISO(iso);
    const weekday = MK_WEEKDAYS_FULL[(d.getDay() + 6) % 7];
    const entry = entriesMap.get(iso);
    const agg = dailyAgg.get(iso);
    const s1 = entry?.primaryShiftId ? shiftMap.get(entry.primaryShiftId) : null;
    const extras = getEntryExtraShifts(entry)
      .map((item) => ({ shift: shiftMap.get(item.shiftId) || null, isOvertime: item.isOvertime }))
      .filter((item) => item.shift !== null);

    const reg = round2(agg?.reg || 0);
    const night = round2(agg?.night || 0);
    const sunday = round2(agg?.sunday || 0);
    const ot = round2(agg?.ot || 0);
    const pay = round2(agg?.pay || 0);
    const noteParts = [entry?.note || '', agg?.carryoverNote || ''].filter(Boolean).join(' | ');

    const fmtTime = (s) => (s?.startTime && s?.endTime ? `${s.startTime}-${s.endTime}` : '');
    const extrasLabel = extras.map((item) => item.shift.name).join(' + ');
    rows.push([
      iso,
      weekday,
      s1 ? s1.name : '',
      fmtTime(s1),
      extrasLabel,
      reg,
      night,
      sunday,
      ot,
      round2(reg + ot),
      pay,
      noteParts.replace(/"/g, '""')
    ]);
  }

  return '\uFEFF' + rows.map((r) => r.map((v) => `"${v}"`).join(',')).join('\n');
}
