import assert from 'node:assert/strict'
import { File as NodeFile } from 'node:buffer'
import test from 'node:test'
import { addMessage, extractIncomingMessage, validateMediaUpload } from '../functions/_lib/inbox.js'
import { createRecordedAudioFile, encodeAudioBufferToMp3 } from '../src/utils/audioRecording.js'

function createAudioBuffer() {
  const samples = new Float32Array(8000)
  for (let index = 0; index < samples.length; index += 1) {
    samples[index] = Math.sin(2 * Math.PI * 440 * index / 8000)
  }
  return {
    sampleRate: 8000,
    length: samples.length,
    numberOfChannels: 1,
    getChannelData: () => samples,
  }
}

test('encodes a mono recording to MP3', () => {
  const mp3 = encodeAudioBufferToMp3(createAudioBuffer())
  assert.equal(mp3.type, 'audio/mpeg')
  assert.ok(mp3.size > 100)
})

test('converts MediaRecorder MP4 output to MP3 before sending', async () => {
  const previousWindow = globalThis.window
  const previousFile = globalThis.File
  globalThis.window = {
    AudioContext: class {
      async decodeAudioData() {
        return createAudioBuffer()
      }

      async close() {}
    },
  }
  globalThis.File = NodeFile

  try {
    const file = await createRecordedAudioFile(new Blob(['recording'], { type: 'audio/mp4' }))
    assert.equal(file.type, 'audio/mpeg')
    assert.match(file.name, /\.mp3$/)
    assert.ok(file.size > 100)
  } finally {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
    if (previousFile === undefined) delete globalThis.File
    else globalThis.File = previousFile
  }
})

test('classifies nested Gupshup audio payloads as incoming audio', () => {
  const incoming = extractIncomingMessage({
    type: 'message',
    payload: {
      type: 'message',
      source: '558599431313',
      sender: { name: 'Cliente' },
      payload: {
        type: 'audio',
        url: 'https://media.gupshup.io/audio.ogg',
        mimeType: 'audio/ogg',
      },
    },
  })

  assert.equal(incoming.text, '[Áudio recebido]')
  assert.equal(incoming.media.type, 'audio')
  assert.equal(incoming.media.mimeType, 'audio/ogg')
})

test('timestamps incoming audio when adding it to the conversation', () => {
  const state = {
    conversations: [{ phone: '558599431313', unread: 0 }],
    messagesByPhone: {},
  }

  const message = addMessage(state, '558599431313', 'customer', '[Áudio recebido]', 'audio-message')

  assert.equal(message.from, 'customer')
  assert.ok(Number.isFinite(message.timestamp))
  assert.ok(Math.abs(Date.now() - message.timestamp) < 1000)
})

test('accepts WAV for received media but rejects it for Gupshup uploads', () => {
  assert.deepEqual(validateMediaUpload({ type: 'audio/wav', size: 1024 }), {
    type: 'audio',
    mimeType: 'audio/wav',
  })
  assert.throws(
    () => validateMediaUpload({ type: 'audio/wav', size: 1024 }, { outgoing: true }),
    { status: 415 },
  )
})
