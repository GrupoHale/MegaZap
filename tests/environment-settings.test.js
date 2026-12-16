import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createDefaultEnvironmentSettings,
  formatEnvironmentMessage,
  getEnvironmentSettingsValidationError,
  getInboundEnvironmentMessage,
  normalizeEnvironmentSettings,
} from '../src/utils/environmentSettings.js'
import { onRequestPost as receiveWebhook } from '../functions/webhooks/gupshup.js'

test('preloads Brazilian national holidays for one year only', () => {
  const settings = createDefaultEnvironmentSettings(2026)
  const holidaysByDate = new Map(settings.holidays.map(({ date, name }) => [date, name]))

  assert.equal(holidaysByDate.get('2026-01-01'), 'Confraternização Universal')
  assert.equal(holidaysByDate.get('2026-04-03'), 'Sexta-feira Santa (Paixão de Cristo)')
  assert.equal(holidaysByDate.get('2026-11-20'), 'Dia Nacional de Zumbi e da Consciência Negra')
  assert.equal(holidaysByDate.has('2027-11-20'), false)
  assert.deepEqual(settings.nationalHolidayYears, [2026])
})

test('adds national holidays to existing settings once and preserves admin removals', () => {
  const currentYear = Number(new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
  }).format(new Date()))
  const legacySettings = normalizeEnvironmentSettings({ timezone: 'America/Sao_Paulo', holidays: [] })
  const newYearHoliday = `${currentYear}-01-01`
  assert.ok(legacySettings.holidays.some((holiday) => holiday.date === newYearHoliday))

  const settings = createDefaultEnvironmentSettings(currentYear)
  const nextYearSettings = createDefaultEnvironmentSettings(currentYear + 1)
  const migratedSettings = normalizeEnvironmentSettings({
    ...settings,
    holidays: [...settings.holidays, ...nextYearSettings.holidays],
    nationalHolidayYears: [currentYear, currentYear + 1],
  })

  assert.ok(migratedSettings.holidays.some((holiday) => holiday.date === newYearHoliday))
  assert.ok(!migratedSettings.holidays.some((holiday) => holiday.date.startsWith(`${currentYear + 1}-`)))
  migratedSettings.holidays = migratedSettings.holidays.filter((holiday) => holiday.date !== newYearHoliday)

  assert.ok(!normalizeEnvironmentSettings(migratedSettings).holidays.some((holiday) => holiday.date === newYearHoliday))
})

test('selects holiday messages before business-hours messages using the configured timezone', () => {
  const settings = createDefaultEnvironmentSettings()
  settings.holidays = [{ id: 'holiday-1', date: '2025-01-06', name: 'Feriado' }]
  settings.messages.holiday = ['Mensagem de feriado']
  settings.messages.afterHours = ['Mensagem fora do expediente']

  assert.deepEqual(
    getInboundEnvironmentMessage(settings, new Date('2025-01-06T12:00:00.000Z')),
    { type: 'holiday', text: 'Mensagem de feriado' },
  )
})

test('selects the after-hours message outside the configured schedule and none inside it', () => {
  const settings = createDefaultEnvironmentSettings()
  settings.messages.afterHours = ['Fora do expediente']

  assert.deepEqual(
    getInboundEnvironmentMessage(settings, new Date('2025-01-06T11:30:00.000Z')),
    { type: 'afterHours', text: 'Fora do expediente' },
  )
  assert.equal(getInboundEnvironmentMessage(settings, new Date('2025-01-06T14:00:00.000Z')), null)
})

test('formats operator and contact variables in automatic messages', () => {
  assert.equal(
    formatEnvironmentMessage('Olá, {contato}! Meu nome é {operador}.\n{CONTATO}', {
      operatorName: 'Ana',
      contactName: 'Mariana',
    }),
    'Olá, Mariana! Meu nome é Ana.\nMariana',
  )
})

test('rejects invalid business hours and duplicate holiday dates', () => {
  const settings = createDefaultEnvironmentSettings()
  settings.businessHours.monday.end = settings.businessHours.monday.start
  assert.match(getEnvironmentSettingsValidationError(settings), /posterior ao início/)

  settings.businessHours.monday.end = '18:00'
  settings.holidays = [
    { id: 'holiday-1', date: '2025-12-25', name: 'Natal' },
    { id: 'holiday-2', date: '2025-12-25', name: 'Outro feriado' },
  ]
  assert.match(getEnvironmentSettingsValidationError(settings), /Já existe um feriado/)
})

test('sends and records the configured outside-hours reply for an inbound message', async () => {
  const settings = createDefaultEnvironmentSettings()
  settings.timezone = 'UTC'
  for (const day of Object.values(settings.businessHours)) day.enabled = false
  settings.messages.afterHours = ['Olá, {contato}! {operador} está fora do expediente.']
  const rows = new Map([['environment-settings', JSON.stringify(settings)]])
  const DB = {
    prepare() {
      return {
        bind(...values) {
          return {
            async first() {
              const [key] = values
              return rows.has(key) ? { value: rows.get(key) } : null
            },
            async run() {
              const [key, value] = values
              rows.set(key, value)
              return { success: true }
            },
          }
        },
      }
    },
  }
  const request = new Request('https://megazap.test/webhooks/gupshup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'message',
      payload: {
        id: 'outside-hours-message',
        source: '5585999993333',
        type: 'text',
        payload: { text: 'Olá' },
        sender: { name: 'Cliente' },
      },
    }),
  })

  const response = await receiveWebhook({ request, env: { DB, GUPSHUP_MODE: 'simulation' } })
  const body = await response.json()
  const inbox = JSON.parse(rows.get('inbox-state'))
  const messages = inbox.messagesByPhone['5585999993333']

  assert.equal(response.status, 200)
  assert.equal(body.automaticMessage, 'afterHours')
  assert.equal(messages.at(-1).text, 'Olá, Cliente! um atendente da equipe está fora do expediente.')
  assert.equal(messages.at(-1).source, 'automation')
})
