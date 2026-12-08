import assert from 'node:assert/strict'
import test from 'node:test'
import {
  calculateLeadTemperature, getLeadTemperature, refreshCachedLeadTemperature,
} from '../src/utils/leadTemperature.js'

const HOUR = 60 * 60 * 1000

test('scores first contact, textual engagement, intent, and conversion events', () => {
  const start = Date.UTC(2026, 0, 1)
  const result = calculateLeadTemperature({
    phone: '5585999990000',
    contactName: 'Cliente',
    now: start + (2 * HOUR),
    messages: [
      { from: 'customer', text: 'Olá', timestamp: start },
      { from: 'customer', text: 'Qual o preço do plano?', timestamp: start + HOUR },
      { from: 'customer', text: 'Segue meu CPF', timestamp: start + (2 * HOUR) },
      { from: 'customer', text: 'Legenda de imagem', media: { type: 'image' }, timestamp: start + (2 * HOUR) },
    ],
  })

  assert.equal(result.score, 90)
  assert.equal(result.temperature, 'hot')
  assert.equal(result.engagementCount, 3)
  assert.equal(result.intentCount, 1)
  assert.equal(result.conversionMessageCount, 1)
})

test('adds conversion points for appointments associated with the contact', () => {
  const result = calculateLeadTemperature({
    phone: '5585999990000',
    now: 1,
    messages: [{ from: 'customer', text: 'Olá', timestamp: 1 }],
    appointments: [
      { phone: '+5585999990000', client: 'Cliente' },
      { phone: '5511999999999', client: 'Cliente' },
      { phone: '5511999999999', client: 'Outra pessoa' },
    ],
  })

  assert.equal(result.score, 55)
  assert.equal(result.appointmentCount, 1)
})

test('subtracts 15 points per full 48-hour cycle and resets the cycle after a new message', () => {
  const start = Date.UTC(2026, 0, 1)
  const result = calculateLeadTemperature({
    now: start + (49 * HOUR),
    messages: [
      { from: 'customer', text: 'Olá', timestamp: start },
      { from: 'customer', text: 'Voltei', timestamp: start + (49 * HOUR) },
    ],
  })

  assert.equal(result.score, 5)
  assert.equal(result.historicalDecayCycles, 1)
  assert.equal(result.decayCycles, 1)
})

test('refreshes a stored score as additional inactivity cycles pass', () => {
  const start = Date.UTC(2026, 0, 1)
  const initial = calculateLeadTemperature({
    now: start,
    messages: [{ from: 'customer', text: 'Olá', timestamp: start }],
  })
  const refreshed = refreshCachedLeadTemperature(initial, start + (48 * HOUR))

  assert.equal(refreshed.score, 0)
  assert.equal(refreshed.temperature, 'cold')
})

test('never drops below the cold-range minimum after prolonged inactivity', () => {
  const start = Date.UTC(2026, 0, 1)
  const result = calculateLeadTemperature({
    now: start + (96 * HOUR),
    messages: [{ from: 'customer', text: 'Olá', timestamp: start }],
  })

  assert.equal(result.score, 0)
  assert.equal(result.temperature, 'cold')
})

test('maps score ranges to cold, warm, and hot', () => {
  assert.equal(getLeadTemperature(24), 'cold')
  assert.equal(getLeadTemperature(25), 'warm')
  assert.equal(getLeadTemperature(49), 'warm')
  assert.equal(getLeadTemperature(50), 'hot')
})
