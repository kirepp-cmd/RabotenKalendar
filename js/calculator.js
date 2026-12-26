// MVR (Министерство за внатрешни работи на РМ) Payroll Calculator Engine
// Verified to 0-denar accuracy against real MVR payslips (08/2026, 10/2026, 11/2026).

import {
  calculateMonthStats,
  calculateMonthTargetHours,
  getEntryExtraShifts,
  getObservedHolidayInfo,
  parseDateISO,
  splitShiftByCalendarDay
} from './calendar.js';

export const FIXED_TAX_EXEMPTION = 10932;
export const FIXED_PERSONAL_TAX_RATE = 10;

export const BENEFICIATED_PRESETS = [
  { id: '12/16', label: '12/16 (МВР стандард — 6.63%)', rate: 6.63 },
  { id: '12/18', label: '12/18 (9.95%)', rate: 9.95 },
  { id: '12/17', label: '12/17 (8.29%)', rate: 8.29 },
  { id: '12/15', label: '12/15 (4.98%)', rate: 4.98 },
  { id: '12/14', label: '12/14 (3.32%)', rate: 3.32 },
  { id: 'none', label: 'Без бенефициран стаж (0%)', rate: 0 }
];

export const EARNING_ROW_DEFS = [
  {
    key: 'effective',
    label: 'Часови од ефективна работа',
    defaultPercent: 100,
    usesEffectiveDivisor: true,
    hint: 'Редовно одработени часови'
  },
  {
    key: 'vacation',
    label: 'Годишен одмор (ГО)',
    defaultPercent: 100,
    usesEffectiveDivisor: true,
    hint: 'Платени часови од годишен одмор'
  },
  {
    key: 'nonWorkingDay',
    label: 'Работа во неработен ден',
    defaultPercent: 150,
    usesEffectiveDivisor: false,
    hint: 'Работа во неработен ден (+150%)'
  },
  {
    key: 'weekend',
    label: 'Надоместок за работа во викенд',
    defaultPercent: 50,
    usesEffectiveDivisor: false,
    hint: 'Додаток за Сабота и Недела (50%)'
  },
  {
    key: 'night',
    label: 'Надоместок за ноќна работа',
    defaultPercent: 40,
    usesEffectiveDivisor: false,
    hint: 'Додаток за ноќни часови 22:00–06:00 (40%)'
  },
  {
    key: 'holiday',
    label: 'Надоместок за работа во празник',
    defaultPercent: 150,
    usesEffectiveDivisor: false,
    hint: 'Додаток за работа во државен празник (150%)'
  },
  {
    key: 'overtime',
    label: 'Надоместок за прекувремена работа',
    defaultPercent: 140,
    usesEffectiveDivisor: false,
    hint: 'Прекувремена работа (140%)'
  },
  {
    key: 'shiftWork',
    label: 'Надоместок за сменска работа',
    defaultPercent: 5,
    usesEffectiveDivisor: false,
    hint: 'Додаток за сменско работење (5%)'
  }
];

/**
 * The 3 official MVR payslips provided by the user as built-in calculation examples.
 * Base monthly gross salary before 7.00% past service: 53,322.43 MKD -> +7% = 57,055.00 MKD.
 */
export const MVR_EXAMPLE_PRESETS = [
  {
    id: 'mvr-08-2026',
    title: 'Пример 1 · МВР 08/2026',
    subtitle: '168ч ефект. · 24ч викенд · 70ч ноќна · 17ч прек. · 184ч сменска',
    summaryBadge: 'Нето 52.732 · Испл. 51.646 ден.',
    input: {
      baseSalaryNoPast: 53322.43,
      pastServiceYears: 14,
      pastServicePercent: 7.00,
      effectiveFundHours: 168,
      allowanceFundHours: 184,
      hours: {
        effective: 168,
        vacation: 0,
        nonWorkingDay: 0,
        weekend: 24,
        night: 70,
        holiday: 0,
        overtime: 17,
        shiftWork: 184
      },
      percents: {
        effective: 100,
        vacation: 100,
        nonWorkingDay: 150,
        weekend: 50,
        night: 40,
        holiday: 150,
        overtime: 140,
        shiftWork: 5
      },
      customRates: {},
      piomRate: 19.90,
      healthRate: 7.50,
      injuryRate: 0.50,
      employmentRate: 0.10,
      beneficiatedId: '12/16',
      beneficiatedRate: 6.63,
      taxExemption: 10932,
      personalTaxRate: 10.00,
      unionSSPercent: 0.80,
      unionSSFixed: 0,
      unionSPM: 250,
      unionNSPPercent: 0.50,
      unionNSPFixed: 0,
      otherDeductions: 150
    }
  },
  {
    id: 'mvr-10-2026',
    title: 'Пример 2 · МВР 10/2026',
    subtitle: '80ч ефект. · 96ч ГО · 14ч викенд · 30ч ноќна · 10ч празник · 25ч прек.',
    summaryBadge: 'Нето 53.316 · Испл. 52.222 ден.',
    input: {
      baseSalaryNoPast: 53322.43,
      pastServiceYears: 14,
      pastServicePercent: 7.00,
      effectiveFundHours: 176,
      allowanceFundHours: 176,
      hours: {
        effective: 80,
        vacation: 96,
        nonWorkingDay: 0,
        weekend: 14,
        night: 30,
        holiday: 10,
        overtime: 25,
        shiftWork: 72
      },
      percents: {
        effective: 100,
        vacation: 100,
        nonWorkingDay: 150,
        weekend: 50,
        night: 40,
        holiday: 150,
        overtime: 140,
        shiftWork: 5
      },
      customRates: {},
      piomRate: 19.90,
      healthRate: 7.50,
      injuryRate: 0.50,
      employmentRate: 0.10,
      beneficiatedId: '12/16',
      beneficiatedRate: 6.63,
      taxExemption: 10932,
      personalTaxRate: 10.00,
      unionSSPercent: 0.80,
      unionSSFixed: 0,
      unionSPM: 250,
      unionNSPPercent: 0.50,
      unionNSPFixed: 0,
      otherDeductions: 150
    }
  },
  {
    id: 'mvr-11-2026',
    title: 'Пример 3 · МВР 11/2026',
    subtitle: '168ч ефект. · 12ч нераб. ден · 39ч викенд · 56ч ноќна · 9ч празник · 18ч прек.',
    summaryBadge: 'Нето 60.374 · Испл. 59.189 ден.',
    input: {
      baseSalaryNoPast: 53322.43,
      pastServiceYears: 14,
      pastServicePercent: 7.00,
      effectiveFundHours: 168,
      allowanceFundHours: 176,
      hours: {
        effective: 168,
        vacation: 0,
        nonWorkingDay: 12,
        weekend: 39,
        night: 56,
        holiday: 9,
        overtime: 18,
        shiftWork: 152
      },
      percents: {
        effective: 100,
        vacation: 100,
        nonWorkingDay: 150,
        weekend: 50,
        night: 40,
        holiday: 150,
        overtime: 140,
        shiftWork: 5
      },
      customRates: {},
      piomRate: 19.90,
      healthRate: 7.50,
      injuryRate: 0.50,
      employmentRate: 0.10,
      beneficiatedId: '12/16',
      beneficiatedRate: 6.63,
      taxExemption: 10932,
      personalTaxRate: 10.00,
      unionSSPercent: 0.80,
      unionSSFixed: 0,
      unionSPM: 250,
      unionNSPPercent: 0.50,
      unionNSPFixed: 0,
      otherDeductions: 150
    }
  }
];

export function createDefaultCalculatorInput() {
  return structuredClone(MVR_EXAMPLE_PRESETS[1].input);
}

/**
 * Computes complete MVR gross-to-net payroll breakdown:
 * - Past service (Минат труд %) applied to base monthly gross salary
 * - Individual hourly rates per category (auto-calculated from base/fund/%, or custom user override!)
 * - Total Bruto
 * - Mandatory contributions (PIOM 19.90%, Health 7.50%, Injury 0.50%, Employment 0.10%)
 * - Beneficiated PIOM contribution (e.g. 12/16 = 6.63%, employer-paid)
 * - Taxable base, personal exemption (10,932 MKD), Personal Income Tax (10%)
 * - Total Neto
 * - Other deductions (union fees & withholdings)
 * - Final payout (Вкупно за исплата)
 */
export function calculateMvrPayroll(input) {
  const baseSalaryNoPast = Math.max(0, Number(input.baseSalaryNoPast) || 0);
  const pastServicePercent = Math.max(0, Number(input.pastServicePercent) || 0);
  const effectiveFundHours = Math.max(1, Number(input.effectiveFundHours) || 176);
  const allowanceFundHours = Math.max(1, Number(input.allowanceFundHours) || effectiveFundHours);

  const pastServiceAmount = Math.round((baseSalaryNoPast * (pastServicePercent / 100)) * 100) / 100;
  const monthlyGrossBase = Math.round((baseSalaryNoPast + pastServiceAmount) * 100) / 100;

  const autoEffectiveHourly = monthlyGrossBase / effectiveFundHours;
  const autoAllowanceHourly = monthlyGrossBase / allowanceFundHours;

  const hoursMap = input.hours || {};
  const percentsMap = input.percents || {};
  const customRatesMap = input.customRates || {};

  const earningRows = [];
  let totalBruto = 0;

  for (const def of EARNING_ROW_DEFS) {
    const hours = Math.max(0, Number(hoursMap[def.key]) || 0);
    const percent = Math.max(0, Number(percentsMap[def.key] ?? def.defaultPercent));
    const baseAutoHourly = def.usesEffectiveDivisor ? autoEffectiveHourly : autoAllowanceHourly;
    const autoHourlyRate = Math.round(baseAutoHourly * (percent / 100) * 100) / 100;

    const hasCustomRate = customRatesMap[def.key] !== undefined &&
      customRatesMap[def.key] !== null &&
      customRatesMap[def.key] !== '';

    const exactAutoRate = baseAutoHourly * (percent / 100);
    const effectiveRate = hasCustomRate
      ? Math.max(0, Number(customRatesMap[def.key]) || 0)
      : exactAutoRate;

    const amount = Math.round(hours * effectiveRate);
    totalBruto += amount;

    earningRows.push({
      key: def.key,
      label: def.label,
      hint: def.hint,
      hours,
      percent,
      autoHourlyRate,
      appliedHourlyRate: Math.round(effectiveRate * 100) / 100,
      hasCustomRate,
      amount
    });
  }

  // Mandatory contributions (28.00% total)
  const piomRate = Math.max(0, Number(input.piomRate ?? 19.90));
  const healthRate = Math.max(0, Number(input.healthRate ?? 7.50));
  const injuryRate = Math.max(0, Number(input.injuryRate ?? 0.50));
  const employmentRate = Math.max(0, Number(input.employmentRate ?? 0.10));

  const piomAmount = Math.round(totalBruto * (piomRate / 100));
  const healthAmount = Math.round(totalBruto * (healthRate / 100));
  const injuryAmount = Math.round(totalBruto * (injuryRate / 100));
  const employmentAmount = Math.round(totalBruto * (employmentRate / 100));
  const totalContributions = piomAmount + healthAmount + injuryAmount + employmentAmount;
  const totalContribPercent = Math.round((piomRate + healthRate + injuryRate + employmentRate) * 100) / 100;

  // Beneficiated PIOM (employer-paid, does NOT reduce employee Neto)
  const beneficiatedRate = Math.max(0, Number(input.beneficiatedRate ?? 6.63));
  const beneficiatedAmount = Math.round(totalBruto * (beneficiatedRate / 100));
  const totalEmployerCost = totalBruto + beneficiatedAmount;

  // Personal Income Tax & Neto (fixed statutory exemption 10,932 MKD & 10% personal tax)
  const taxBase = Math.max(0, totalBruto - totalContributions);
  const taxExemption = FIXED_TAX_EXEMPTION;
  const personalTaxRate = FIXED_PERSONAL_TAX_RATE;
  const taxableAfterExemption = Math.max(0, taxBase - taxExemption);
  const personalTax = Math.round(taxableAfterExemption * (personalTaxRate / 100));
  const totalNeto = Math.max(0, taxBase - personalTax);

  // Union & Other Deductions
  const unionSSPercent = Math.max(0, Number(input.unionSSPercent) || 0);
  const unionSSFixed = Math.max(0, Number(input.unionSSFixed) || 0);
  const unionSSAmount = unionSSFixed > 0 ? Math.round(unionSSFixed) : Math.round(totalNeto * (unionSSPercent / 100));

  const unionSPM = Math.round(Math.max(0, Number(input.unionSPM) || 0));

  const unionNSPPercent = Math.max(0, Number(input.unionNSPPercent) || 0);
  const unionNSPFixed = Math.max(0, Number(input.unionNSPFixed) || 0);
  const unionNSPAmount = unionNSPFixed > 0 ? Math.round(unionNSPFixed) : Math.round(totalNeto * (unionNSPPercent / 100));

  const otherDeductions = Math.round(Math.max(0, Number(input.otherDeductions) || 0));
  const totalDeductions = unionSSAmount + unionSPM + unionNSPAmount + otherDeductions;

  // Final payout to bank account
  const totalPayout = Math.max(0, totalNeto - totalDeductions);

  return {
    baseSalaryNoPast,
    pastServicePercent,
    pastServiceAmount,
    monthlyGrossBase,
    effectiveFundHours,
    allowanceFundHours,
    autoEffectiveHourly: Math.round(autoEffectiveHourly * 100) / 100,
    autoAllowanceHourly: Math.round(autoAllowanceHourly * 100) / 100,
    earningRows,
    totalBruto,
    contributions: {
      piom: { rate: piomRate, amount: piomAmount },
      health: { rate: healthRate, amount: healthAmount },
      injury: { rate: injuryRate, amount: injuryAmount },
      employment: { rate: employmentRate, amount: employmentAmount },
      totalPercent: totalContribPercent,
      total: totalContributions
    },
    beneficiated: {
      id: input.beneficiatedId || '12/16',
      rate: beneficiatedRate,
      amount: beneficiatedAmount
    },
    totalEmployerCost,
    tax: {
      taxBase,
      exemption: taxExemption,
      taxableAmount: taxableAfterExemption,
      rate: personalTaxRate,
      amount: personalTax
    },
    totalNeto,
    deductions: {
      unionSS: unionSSAmount,
      unionSPM,
      unionNSP: unionNSPAmount,
      other: otherDeductions,
      total: totalDeductions
    },
    totalPayout
  };
}

/**
 * Extracts worked/vacation/weekend/night/holiday/overtime/shift hours from the calendar
 * for a given month so the user can populate the MVR Calculator with 1 tap!
 */
export function extractCalendarHoursForCalculator(year, month, entriesMap, shifts, holidaysMap) {
  const stats = calculateMonthStats(year, month, entriesMap, shifts, holidaysMap);
  const target = calculateMonthTargetHours(year, month, holidaysMap);

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const startISO = `${year}-${String(month + 1).padStart(2, '0')}-01`;
  const endISO = `${year}-${String(month + 1).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`;
  const shiftMap = new Map(shifts.map((s) => [s.id, s]));

  // Count Mon-Fri total calendar hours (for allowance divisor) and exact weekend/holiday worked hours
  let calendarMonFriHours = 0;
  for (let d = 1; d <= daysInMonth; d++) {
    const dow = new Date(year, month, d).getDay();
    if (dow !== 0 && dow !== 6) calendarMonFriHours += 8;
  }

  let weekendHours = 0;
  let holidayHours = 0;
  let shiftWorkHours = 0;

  const prevDay = new Date(year, month, 0);
  const prevISO = `${prevDay.getFullYear()}-${String(prevDay.getMonth() + 1).padStart(2, '0')}-${String(prevDay.getDate()).padStart(2, '0')}`;

  for (const [dateISO, entry] of entriesMap.entries()) {
    if (dateISO < prevISO || dateISO > endISO) continue;
    const primary = entry.primaryShiftId ? shiftMap.get(entry.primaryShiftId) : null;
    const extras = getEntryExtraShifts(entry)
      .map((item) => ({ shift: shiftMap.get(item.shiftId) || null, isOvertime: item.isOvertime }))
      .filter((item) => item.shift !== null);

    const processShift = (shiftObj) => {
      if (!shiftObj || shiftObj.category !== 'work' || shiftObj.id === 'shift-excess') return;
      const segs = splitShiftByCalendarDay(dateISO, shiftObj);
      for (const seg of segs) {
        if (seg.date < startISO || seg.date > endISO) continue;
        const dow = parseDateISO(seg.date).getDay();
        const isWknd = dow === 0 || dow === 6;
        const holInfo = getObservedHolidayInfo(seg.date, holidaysMap);

        if (isWknd) weekendHours += seg.totalHours;
        if (holInfo) holidayHours += seg.totalHours;
        if (shiftObj.id !== 'shift-admin') shiftWorkHours += seg.totalHours;
      }
    };

    processShift(primary);
    for (const ex of extras) processShift(ex.shift);

    if (dateISO >= startISO && dateISO <= endISO && Number(entry.sundayExtraHours) > 0) {
      weekendHours += Number(entry.sundayExtraHours);
    }
  }

  const effectiveHours = Math.max(0, Math.round((stats.regularHours - stats.paidLeaveHours) * 100) / 100);
  const vacationHours = Math.round(stats.paidLeaveHours * 100) / 100;

  return {
    effectiveFundHours: target.targetWorkHours || 168,
    allowanceFundHours: calendarMonFriHours || target.targetWorkHours || 176,
    hours: {
      effective: effectiveHours,
      vacation: vacationHours,
      nonWorkingDay: 0,
      weekend: Math.round(weekendHours * 100) / 100,
      night: Math.round(stats.nightHours * 100) / 100,
      holiday: Math.round(holidayHours * 100) / 100,
      overtime: Math.round(stats.totalOvertimeHours * 100) / 100,
      shiftWork: Math.round(shiftWorkHours * 100) / 100
    }
  };
}
