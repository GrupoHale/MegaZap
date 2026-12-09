import assert from 'node:assert/strict'
import test from 'node:test'
import { formatCurrencyInput, parseCurrencyInput } from '../src/utils/currency.js'

test('formats digits as Brazilian currency with thousands and decimal separators', () => {
  assert.equal(formatCurrencyInput('69590582'), '695.905,82')
  assert.equal(formatCurrencyInput('123'), '1,23')
})

test('parses formatted Brazilian currency back to a numeric value', () => {
  assert.equal(parseCurrencyInput('695.905,82'), 695905.82)
  assert.equal(parseCurrencyInput(''), 0)
})
