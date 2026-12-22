export const weekdays = [
  { key: 'monday', label: 'Segunda-feira', short: 'Mon' },
  { key: 'tuesday', label: 'Terça-feira', short: 'Tue' },
  { key: 'wednesday', label: 'Quarta-feira', short: 'Wed' },
  { key: 'thursday', label: 'Quinta-feira', short: 'Thu' },
  { key: 'friday', label: 'Sexta-feira', short: 'Fri' },
  { key: 'saturday', label: 'Sábado', short: 'Sat' },
  { key: 'sunday', label: 'Domingo', short: 'Sun' },
]

export const messageTypes = [
  { key: 'start', title: 'Início de atendimento', description: 'Enviada quando um operador inicia o atendimento.' },
  { key: 'waiting', title: 'Aguardando atendimento', description: 'Enviada quando o cliente é transferido para a fila de espera.' },
  { key: 'end', title: 'Término de atendimento', description: 'Enviada quando o atendimento é encerrado.' },
  { key: 'afterHours', title: 'Fora de expediente', description: 'Enviada quando o contato chega fora do horário configurado.' },
  { key: 'holiday', title: 'Feriados', description: 'Enviada quando o contato chega em um feriado cadastrado.' },
]

const defaultDay = { enabled: false, start: '09:00', end: '18:00' }

function getGoodFriday(year) {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const easterMonth = Math.floor((h + l - 7 * m + 114) / 31)
  const easterDay = ((h + l - 7 * m + 114) % 31) + 1
  const goodFriday = new Date(Date.UTC(year, easterMonth - 1, easterDay - 2))
  return goodFriday.toISOString().slice(0, 10)
}

function getBrazilNationalHolidays(year) {
  const fixedHolidays = [
    ['01-01', 'Confraternização Universal'],
    ['04-21', 'Tiradentes'],
    ['05-01', 'Dia Mundial do Trabalho'],
    ['09-07', 'Independência do Brasil'],
    ['10-12', 'Nossa Senhora Aparecida'],
    ['11-02', 'Finados'],
    ['11-15', 'Proclamação da República'],
    ['11-20', 'Dia Nacional de Zumbi e da Consciência Negra'],
    ['12-25', 'Natal'],
  ]
  const holidays = fixedHolidays.map(([monthDay, name]) => ({
    id: `national-${year}-${monthDay}`,
    date: `${year}-${monthDay}`,
    name,
  }))
  const goodFriday = getGoodFriday(year)
  holidays.push({ id: `national-${goodFriday}`, date: goodFriday, name: 'Sexta-feira Santa (Paixão de Cristo)' })
  return holidays
}

function getCurrentYear(timezone) {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric' }).format(new Date()))
}

export function createDefaultEnvironmentSettings(year = getCurrentYear('America/Sao_Paulo')) {
  return {
    timezone: 'America/Sao_Paulo',
    businessHours: Object.fromEntries(weekdays.map(({ key }) => [
      key,
      { ...defaultDay, enabled: !['saturday', 'sunday'].includes(key) },
    ])),
    holidays: getBrazilNationalHolidays(year).sort((left, right) => left.date.localeCompare(right.date)),
    nationalHolidayYears: [year],
    messages: Object.fromEntries(messageTypes.map(({ key }) => [key, []])),
  }
}

function isValidTimezone(timezone) {
  if (typeof timezone !== 'string' || !timezone) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone })
    return true
  } catch {
    return false
  }
}

export function normalizeEnvironmentSettings(value) {
  const defaults = createDefaultEnvironmentSettings()
  if (!value || typeof value !== 'object' || Array.isArray(value)) return defaults

  const timezone = isValidTimezone(value.timezone) ? value.timezone : defaults.timezone
  const businessHours = Object.fromEntries(weekdays.map(({ key }) => {
    const saved = value.businessHours?.[key]
    return [key, {
      enabled: typeof saved?.enabled === 'boolean' ? saved.enabled : defaults.businessHours[key].enabled,
      start: typeof saved?.start === 'string' && /^\d{2}:\d{2}$/.test(saved.start) ? saved.start : defaults.businessHours[key].start,
      end: typeof saved?.end === 'string' && /^\d{2}:\d{2}$/.test(saved.end) ? saved.end : defaults.businessHours[key].end,
    }]
  }))
  const currentYear = getCurrentYear(timezone)
  const holidays = Array.isArray(value.holidays)
    ? value.holidays.filter((holiday) => holiday && typeof holiday.date === 'string' && typeof holiday.name === 'string')
      .map((holiday) => ({ id: String(holiday.id || `${holiday.date}-${holiday.name}`), date: holiday.date, name: holiday.name }))
      .filter((holiday) => !holiday.id.startsWith('national-') || holiday.id.startsWith(`national-${currentYear}-`))
    : []
  const nationalHolidayYears = Array.isArray(value.nationalHolidayYears) ? value.nationalHolidayYears : []
  if (!nationalHolidayYears.includes(currentYear)) {
    for (const holiday of getBrazilNationalHolidays(currentYear)) {
      if (!holidays.some((existing) => existing.date === holiday.date)) holidays.push(holiday)
    }
  }
  holidays.sort((left, right) => left.date.localeCompare(right.date))
  const messages = Object.fromEntries(messageTypes.map(({ key }) => [
    key,
    Array.isArray(value.messages?.[key])
      ? value.messages[key].filter((message) => typeof message === 'string' && message.trim()).map((message) => message.trim())
      : [],
  ]))

  const knowledgeBase = typeof value.ai?.knowledgeBase === 'string'
    ? value.ai.knowledgeBase.slice(0, 100_000)
    : ''
  const ai = {
    enabled: typeof value.ai?.enabled === 'boolean' ? value.ai.enabled : true,
    knowledgeBase,
  }

  return { timezone, businessHours, holidays, nationalHolidayYears: [currentYear], messages, ai }
}

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function isValidTime(value) {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
}

export function getEnvironmentSettingsValidationError(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return 'As configurações do ambiente são inválidas.'
  if (!isValidTimezone(value.timezone)) return 'Selecione um fuso horário válido.'

  for (const { key, label } of weekdays) {
    const schedule = value.businessHours?.[key]
    if (!schedule || typeof schedule.enabled !== 'boolean'
      || !isValidTime(schedule.start) || !isValidTime(schedule.end)) {
      return `Informe horários válidos para ${label.toLocaleLowerCase('pt-BR')}.`
    }
    if (schedule.enabled && schedule.start >= schedule.end) {
      return `O horário de encerramento de ${label.toLocaleLowerCase('pt-BR')} deve ser posterior ao início.`
    }
  }

  if (!Array.isArray(value.holidays) || value.holidays.length > 500) return 'A lista de feriados é inválida.'
  const holidayDates = new Set()
  for (const holiday of value.holidays) {
    if (!holiday || !isValidDate(holiday.date) || typeof holiday.name !== 'string'
      || !holiday.name.trim() || holiday.name.trim().length > 100) {
      return 'Informe uma data e um nome válidos para cada feriado.'
    }
    if (holidayDates.has(holiday.date)) return 'Já existe um feriado cadastrado nessa data.'
    holidayDates.add(holiday.date)
  }

  for (const { key, title } of messageTypes) {
    const messages = value.messages?.[key]
    if (!Array.isArray(messages) || messages.length > 20
      || messages.some((message) => typeof message !== 'string' || !message.trim() || message.length > 1000)) {
      return `Revise as mensagens cadastradas em "${title}". Cada situação aceita até 20 mensagens de 1000 caracteres.`
    }
  }
  if (!value.ai || typeof value.ai.enabled !== 'boolean'
    || typeof value.ai.knowledgeBase !== 'string' || value.ai.knowledgeBase.length > 100_000) {
    return 'Revise as configurações de Inteligência Artificial. A base de conhecimento aceita até 100.000 caracteres.'
  }
  return ''
}

function getLocalDateTime(date, timezone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date).map(({ type, value }) => [type, value]))
  const weekday = weekdays.find((day) => day.short === parts.weekday)?.key
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    weekday,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  }
}

export function selectEnvironmentMessage(settings, type) {
  const messages = settings?.messages?.[type] || []
  if (!messages.length) return ''
  return messages[Math.floor(Math.random() * messages.length)]
}

export function formatEnvironmentMessage(message, { operatorName, contactName } = {}) {
  if (typeof message !== 'string') return ''
  const variables = { operador: operatorName, contato: contactName }
  return message.replace(/\{(operador|contato)\}/gi, (token, name) => {
    const value = variables[name.toLocaleLowerCase('pt-BR')]
    return typeof value === 'string' && value.trim() ? value.trim() : token
  })
}

export function getInboundEnvironmentMessage(settings, date = new Date()) {
  if (!settings || !isValidTimezone(settings.timezone)) return null
  const local = getLocalDateTime(date, settings.timezone)
  const isHoliday = settings.holidays?.some((holiday) => holiday.date === local.date)
  if (isHoliday) {
    const holidayMessage = selectEnvironmentMessage(settings, 'holiday')
    if (holidayMessage) return { type: 'holiday', text: holidayMessage }
  }

  const schedule = settings.businessHours?.[local.weekday]
  const isBusinessHours = !isHoliday && schedule?.enabled
    && isValidTime(schedule.start) && isValidTime(schedule.end)
    && local.minutes >= Number(schedule.start.slice(0, 2)) * 60 + Number(schedule.start.slice(3))
    && local.minutes < Number(schedule.end.slice(0, 2)) * 60 + Number(schedule.end.slice(3))
  if (!isBusinessHours) {
    const afterHoursMessage = selectEnvironmentMessage(settings, 'afterHours')
    if (afterHoursMessage) return { type: 'afterHours', text: afterHoursMessage }
  }
  return null
}
