// Shared default shifts, cycle templates, and schema constants (used by both Node disk server and browser)

export const SCHEMA_VERSION = 1;

export const DEFAULT_SHIFTS = [
  {
    id: 'shift-1',
    name: 'Прва смена',
    shortCode: 'I',
    startTime: '06:00',
    endTime: '14:00',
    durationHours: 8,
    hourlyRate: 0,
    nightHourlyRate: 0,
    sundayHourlyRate: 0,
    color: '#3b82f6',
    category: 'work',
    isNight: false,
    order: 1,
    builtIn: true
  },
  {
    id: 'shift-2',
    name: 'Втора смена',
    shortCode: 'II',
    startTime: '14:00',
    endTime: '22:00',
    durationHours: 8,
    hourlyRate: 0,
    nightHourlyRate: 0,
    sundayHourlyRate: 0,
    color: '#f59e0b',
    category: 'work',
    isNight: false,
    order: 2,
    builtIn: true
  },
  {
    id: 'shift-3',
    name: 'Трета смена',
    shortCode: 'III',
    startTime: '22:00',
    endTime: '06:00',
    durationHours: 8,
    hourlyRate: 0,
    nightHourlyRate: 0,
    sundayHourlyRate: 0,
    color: '#8b5cf6',
    category: 'work',
    isNight: true,
    order: 3,
    builtIn: true
  },
  {
    id: 'shift-admin',
    name: 'Прва Администрација',
    shortCode: 'I AD',
    startTime: '08:00',
    endTime: '16:00',
    durationHours: 8,
    hourlyRate: 0,
    nightHourlyRate: 0,
    sundayHourlyRate: 0,
    color: '#0ea5e9',
    category: 'work',
    isNight: false,
    order: 4,
    builtIn: true
  },
  {
    id: 'shift-12-day',
    name: 'Прва 12-ка',
    shortCode: '12Д',
    startTime: '07:00',
    endTime: '19:00',
    durationHours: 12,
    hourlyRate: 0,
    nightHourlyRate: 0,
    sundayHourlyRate: 0,
    color: '#14b8a6',
    category: 'work',
    isNight: false,
    order: 5,
    builtIn: true
  },
  {
    id: 'shift-12-night',
    name: 'Ноќна 12ч',
    shortCode: '12Н',
    startTime: '19:00',
    endTime: '07:00',
    durationHours: 12,
    hourlyRate: 0,
    nightHourlyRate: 0,
    sundayHourlyRate: 0,
    color: '#6366f1',
    category: 'work',
    isNight: true,
    order: 6,
    builtIn: true
  },
  {
    id: 'shift-overtime',
    name: 'Прекувремени сати',
    shortCode: 'ПКВ',
    startTime: '',
    endTime: '',
    durationHours: 0,
    hourlyRate: 0,
    nightHourlyRate: 0,
    sundayHourlyRate: 0,
    color: '#f59e0b',
    category: 'overtime',
    isNight: false,
    order: 7,
    builtIn: true
  },
  {
    id: 'shift-rest',
    name: 'Неделен одмор',
    shortCode: 'НО',
    startTime: '',
    endTime: '',
    durationHours: 0,
    hourlyRate: 0,
    nightHourlyRate: 0,
    color: '#64748b',
    category: 'rest',
    isNight: false,
    order: 8,
    builtIn: true
  },
  {
    id: 'shift-excess',
    name: 'Вишок Сати',
    shortCode: 'ВС',
    startTime: '',
    endTime: '',
    durationHours: 8,
    hourlyRate: 0,
    nightHourlyRate: 0,
    color: '#ec4899',
    category: 'work',
    isNight: false,
    order: 9,
    builtIn: true
  },
  {
    id: 'shift-blood',
    name: 'Денови од дарување крв',
    shortCode: 'КРВ',
    startTime: '',
    endTime: '',
    durationHours: 0,
    hourlyRate: 0,
    nightHourlyRate: 0,
    color: '#be123c',
    category: 'leave',
    isNight: false,
    order: 10,
    builtIn: true
  },
  {
    id: 'shift-vacation',
    name: 'Годишен одмор',
    shortCode: 'ГО',
    startTime: '',
    endTime: '',
    durationHours: 8,
    hourlyRate: 0,
    nightHourlyRate: 0,
    color: '#10b981',
    category: 'leave',
    isNight: false,
    order: 11,
    builtIn: true
  },
  {
    id: 'shift-sick',
    name: 'Боледување',
    shortCode: 'БО',
    startTime: '',
    endTime: '',
    durationHours: 0,
    hourlyRate: 0,
    nightHourlyRate: 0,
    color: '#ef4444',
    category: 'leave',
    isNight: false,
    order: 12,
    builtIn: true
  }
];

export const DEFAULT_TEMPLATES = [
  {
    id: 'tpl-12h-1off',
    name: '12-ка со 1 ден слободен',
    description: 'Прва 12-ка (07:00–19:00), Ноќна 12ч (19:00–07:00), 3-ти ден празно (излез), 4-ти ден Неделен одмор (НО).',
    days: [
      { primaryShiftId: 'shift-12-day', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-12-night', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: null, secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-rest', secondaryShiftId: null, overtimeHours: 0 }
    ],
    builtIn: true
  },
  {
    id: 'tpl-12h-2off',
    name: '12-ка со 2 дена слободни',
    description: 'Прва 12-ка (07:00–19:00), Ноќна 12ч (19:00–07:00), 3-ти ден празно (излез), па 2 дена Неделен одмор (НО).',
    days: [
      { primaryShiftId: 'shift-12-day', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-12-night', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: null, secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-rest', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-rest', secondaryShiftId: null, overtimeHours: 0 }
    ],
    builtIn: true
  },
  {
    id: 'tpl-8h-weekly',
    name: '3 смени (8ч) — Неделна ротација',
    description: '5× Прва (06–14) + 2 НО → 5× Втора (14–22) + 2 НО → 5× Трета (22–06) + 2 НО.',
    days: [
      { primaryShiftId: 'shift-1', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-1', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-1', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-1', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-1', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-rest', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-rest', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-2', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-2', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-2', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-2', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-2', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-rest', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-rest', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-3', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-3', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-3', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-3', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-3', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-rest', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-rest', secondaryShiftId: null, overtimeHours: 0 }
    ],
    builtIn: true
  },
  {
    id: 'tpl-8h-fast',
    name: 'Брз 3-сменски циклус (I → II → III → НО)',
    description: 'Прва (06–14), Втора (14–22), Трета (22–06), па 1 ден Неделен одмор (НО).',
    days: [
      { primaryShiftId: 'shift-1', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-2', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-3', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-rest', secondaryShiftId: null, overtimeHours: 0 }
    ],
    builtIn: true
  },
  {
    id: 'tpl-8h-fast-no-rest',
    name: 'Брз 3-сменски циклус без НО (I → II → III)',
    description: 'Прва (06–14), Втора (14–22), Трета (22–06) — без неделен одмор.',
    days: [
      { primaryShiftId: 'shift-1', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-2', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-3', secondaryShiftId: null, overtimeHours: 0 }
    ],
    builtIn: true
  },
  {
    id: 'tpl-8h-fast-rev',
    name: 'Обратен 3-сменски циклус (III → II → I → НО)',
    description: 'Трета (22–06), Втора (14–22), Прва (06–14), па 1 ден Неделен одмор (НО).',
    days: [
      { primaryShiftId: 'shift-3', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-2', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-1', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-rest', secondaryShiftId: null, overtimeHours: 0 }
    ],
    builtIn: true
  },
  {
    id: 'tpl-8h-fast-rev-no-rest',
    name: 'Обратен 3-сменски циклус без НО (III → II → I)',
    description: 'Трета (22–06), Втора (14–22), Прва (06–14) — без неделен одмор.',
    days: [
      { primaryShiftId: 'shift-3', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-2', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-1', secondaryShiftId: null, overtimeHours: 0 }
    ],
    builtIn: true
  },
  {
    id: 'tpl-8h-double',
    name: 'Сменски циклус по 2 смени (I-I → II-II → III-III → НО-НО)',
    description: '2× Прва (06–14), 2× Втора (14–22), 2× Трета (22–06), 2× Неделен одмор (НО).',
    days: [
      { primaryShiftId: 'shift-1', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-1', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-2', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-2', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-3', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-3', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-rest', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-rest', secondaryShiftId: null, overtimeHours: 0 }
    ],
    builtIn: true
  },
  {
    id: 'tpl-8h-double-rev',
    name: 'Обратен циклус по 2 смени (III-III → II-II → I-I → НО-НО)',
    description: '2× Трета (22–06), 2× Втора (14–22), 2× Прва (06–14), 2× Неделен одмор (НО).',
    days: [
      { primaryShiftId: 'shift-3', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-3', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-2', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-2', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-1', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-1', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-rest', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-rest', secondaryShiftId: null, overtimeHours: 0 }
    ],
    builtIn: true
  },
  {
    id: 'tpl-5-2-first',
    name: 'Работна недела 5+2 (Прва 06–14)',
    description: '5 дена Прва смена (06:00–14:00) + 2 дена неделен одмор.',
    days: [
      { primaryShiftId: 'shift-1', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-1', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-1', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-1', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-1', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-rest', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-rest', secondaryShiftId: null, overtimeHours: 0 }
    ],
    builtIn: true
  },
  {
    id: 'tpl-5-2-admin',
    name: 'Работна недела Администрација 5+2 (08–16)',
    description: '5 дена Прва Администрација (08:00–16:00) + 2 дена Неделен одмор (НО).',
    days: [
      { primaryShiftId: 'shift-admin', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-admin', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-admin', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-admin', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-admin', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-rest', secondaryShiftId: null, overtimeHours: 0 },
      { primaryShiftId: 'shift-rest', secondaryShiftId: null, overtimeHours: 0 }
    ],
    builtIn: true
  }
];

export const DEFAULT_HOLIDAYS = [
  { date: '2026-01-01', name: 'Нова Година' },
  { date: '2026-01-07', name: 'Божиќ' },
  { date: '2026-03-20', name: 'Рамазан Бајрам (прв ден)' },
  { date: '2026-04-13', name: 'Велигден (втор ден)' },
  { date: '2026-05-01', name: 'Ден на трудот' },
  { date: '2026-05-24', name: 'Св. Кирил и Методиј' },
  { date: '2026-08-02', name: 'Ден на Републиката (Илинден)' },
  { date: '2026-09-08', name: 'Ден на независноста' },
  { date: '2026-10-11', name: 'Ден на народното востание' },
  { date: '2026-10-23', name: 'Ден на македонската револуционерна борба' },
  { date: '2026-12-08', name: 'Св. Климент Охридски' },
  { date: '2027-01-01', name: 'Нова Година' },
  { date: '2027-01-07', name: 'Божиќ' },
  { date: '2027-01-19', name: 'Државен празник' },
  { date: '2027-03-09', name: 'Рамазан Бајрам (прв ден)' },
  { date: '2027-05-01', name: 'Ден на трудот' },
  { date: '2027-05-03', name: 'Велигден (втор ден)' },
  { date: '2027-05-24', name: 'Св. Кирил и Методиј' },
  { date: '2027-08-02', name: 'Ден на Републиката (Илинден)' },
  { date: '2027-09-08', name: 'Ден на независноста' },
  { date: '2027-10-11', name: 'Ден на народното востание' },
  { date: '2027-10-23', name: 'Ден на македонската револуционерна борба' },
  { date: '2027-12-08', name: 'Св. Климент Охридски' }
];

export function validateBackupPayload(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Невалиден JSON формат.');
  }
  const data = payload.data || payload;
  const shifts = Array.isArray(data.shifts) ? data.shifts : null;
  const entries = Array.isArray(data.entries) ? data.entries : null;
  const templates = Array.isArray(data.templates) ? data.templates : null;
  const holidays = Array.isArray(data.holidays) ? data.holidays : null;

  if (!shifts && !entries && !templates && !holidays) {
    throw new Error('Датотеката не содржи препознатливи податоци за Работен Календар.');
  }

  const validShifts = (shifts || []).filter((s) => s && typeof s.id === 'string' && typeof s.name === 'string');
  const validEntries = (entries || []).filter((e) => e && typeof e.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.date));
  const validTemplates = (templates || []).filter((t) => t && typeof t.id === 'string' && Array.isArray(t.days));
  const validHolidays = (holidays || []).filter((h) => h && typeof h.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(h.date));

  return {
    shifts: validShifts,
    entries: validEntries,
    templates: validTemplates,
    holidays: validHolidays,
    settings: data.settings || {}
  };
}

export function validateShiftsPayload(payload) {
  let rawShifts = null;
  if (Array.isArray(payload)) {
    rawShifts = payload;
  } else if (payload && typeof payload === 'object') {
    if (Array.isArray(payload.shifts)) rawShifts = payload.shifts;
    else if (Array.isArray(payload.data?.shifts)) rawShifts = payload.data.shifts;
  }
  if (!rawShifts) {
    throw new Error('JSON датотеката не содржи листа на типови смени.');
  }

  const validShifts = rawShifts
    .filter((s) => s && typeof s.name === 'string' && s.name.trim())
    .map((s, idx) => ({
      id: typeof s.id === 'string' && s.id.trim() ? s.id.trim() : `shift-imp-${Date.now()}-${idx}`,
      name: s.name.trim(),
      shortCode: (typeof s.shortCode === 'string' && s.shortCode.trim()
        ? s.shortCode.trim()
        : s.name.trim().slice(0, 3)).toUpperCase(),
      startTime: typeof s.startTime === 'string' ? s.startTime : '',
      endTime: typeof s.endTime === 'string' ? s.endTime : '',
      durationHours: Math.max(0, Math.min(24, Number(s.durationHours) || 0)),
      hourlyRate: Math.max(0, Number(s.hourlyRate) || 0),
      nightHourlyRate: Math.max(0, Number(s.nightHourlyRate) || 0),
      sundayHourlyRate: Math.max(0, Number(s.sundayHourlyRate) || 0),
      color: typeof s.color === 'string' && s.color.trim() ? s.color.trim() : '#3b82f6',
      category: ['work', 'overtime', 'rest', 'leave'].includes(s.category) ? s.category : 'work',
      isNight: Boolean(s.isNight),
      order: Number.isFinite(Number(s.order)) ? Number(s.order) : 100 + idx
    }));

  if (validShifts.length === 0) {
    throw new Error('Не се пронајдени валидни типови смени во датотеката.');
  }
  return validShifts;
}

export function validateTemplatesPayload(payload) {
  let rawTemplates = null;
  let rawRefShifts = [];

  if (Array.isArray(payload)) {
    rawTemplates = payload;
  } else if (payload && typeof payload === 'object') {
    if (Array.isArray(payload.templates)) rawTemplates = payload.templates;
    else if (Array.isArray(payload.data?.templates)) rawTemplates = payload.data.templates;
    else if (payload.name && Array.isArray(payload.days)) rawTemplates = [payload];

    if (Array.isArray(payload.referencedShifts)) rawRefShifts = payload.referencedShifts;
    else if (Array.isArray(payload.data?.shifts)) rawRefShifts = payload.data.shifts;
  }

  if (!rawTemplates) {
    throw new Error('JSON датотеката не содржи листа на шаблони/циклуси.');
  }

  const validTemplates = rawTemplates
    .filter((t) => t && typeof t.name === 'string' && t.name.trim() && Array.isArray(t.days) && t.days.length > 0)
    .map((t, idx) => ({
      id: typeof t.id === 'string' && t.id.trim() ? t.id.trim() : `tpl-imp-${Date.now()}-${idx}`,
      name: t.name.trim(),
      description: typeof t.description === 'string' ? t.description.trim() : '',
      days: t.days.map((d) => ({
        primaryShiftId: d && typeof d.primaryShiftId === 'string' && d.primaryShiftId ? d.primaryShiftId : null,
        secondaryShiftId: d && typeof d.secondaryShiftId === 'string' && d.secondaryShiftId ? d.secondaryShiftId : null,
        overtimeHours: Math.max(0, Number(d?.overtimeHours) || 0)
      }))
    }));

  if (validTemplates.length === 0) {
    throw new Error('Не се пронајдени валидни шаблони/циклуси во датотеката.');
  }

  const validRefShifts = rawRefShifts.filter((s) => s && typeof s.id === 'string' && typeof s.name === 'string');
  return { templates: validTemplates, referencedShifts: validRefShifts };
}
