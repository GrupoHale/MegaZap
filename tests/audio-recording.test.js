import assert from 'node:assert/strict'
import { File as NodeFile } from 'node:buffer'
import test from 'node:test'
import { addMessage, extractIncomingMessage } from '../functions/_lib/inbox.js'
import { createRecordedAudioFile, encodeAudioBufferToWav } from '../src/utils/audioRecording.js'

test('encodes a mono 16 kHz WAV recording', async () => {
  const samples = new Float32Array([-1, 0.5])
  const audioBuffer = {
    sampleRate: 8000,
    length: samples.length,
    numberOfChannels: 1,
    getChannelData: () => samples,
  }

  const wav = encodeAudioBufferToWav(audioBuffer)
  const data = await wav.arrayBuffer()
  const view = new DataView(data)
  const readText = (offset, length) => String.fromCharCode(...new Uint8Array(data, offset, length))

  assert.equal(wav.type, 'audio/wav')
  assert.equal(readText(0, 4), 'RIFF')
  assert.equal(readText(8, 4), 'WAVE')
  assert.equal(view.getUint16(22, true), 1)
  assert.equal(view.getUint32(24, true), 16000)
  assert.equal(view.getUint16(34, true), 16)
  assert.equal(data.byteLength, 44 + 4 * 2)
})

test('converts MediaRecorder MP4 output to WAV before sending', async () => {
  const previousWindow = globalThis.window
  const previousFile = globalThis.File
  const audioBuffer = {
    sampleRate: 8000,
    length: 2,
    numberOfChannels: 1,
    getChannelData: () => new Float32Array([-1, 0.5]),
  }
  globalThis.window = {
    AudioContext: class {
      async decodeAudioData() {
        return audioBuffer
      }

      async close() {}
    },
  }
  globalThis.File = NodeFile

  try {
    const file = await createRecordedAudioFile(new Blob(['recording'], { type: 'audio/mp4' }))
    assert.equal(file.type, 'audio/wav')
    assert.match(file.name, /\.wav$/)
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
