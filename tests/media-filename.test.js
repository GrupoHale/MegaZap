import assert from 'node:assert/strict'
import test from 'node:test'
import { ensureMediaFilename } from '../functions/_lib/inbox.js'

test('adds a matching extension to audio and PDF filenames', () => {
  assert.equal(ensureMediaFilename('audio-message', 'audio/ogg'), 'audio-message.ogg')
  assert.equal(ensureMediaFilename('arquivo-file', 'application/pdf'), 'arquivo-file.pdf')
})

test('uses a descriptive filename when the provider omits it', () => {
  assert.equal(ensureMediaFilename(undefined, 'audio/mpeg'), 'audio.mp3')
  assert.equal(ensureMediaFilename(undefined, 'application/pdf'), 'documento.pdf')
})

test('replaces an extension that conflicts with the media content type', () => {
  assert.equal(ensureMediaFilename('voice.wav', 'audio/ogg'), 'voice.ogg')
})
