const directAudioExtensions = {
  'audio/aac': 'aac',
  'audio/amr': 'amr',
  'audio/mp4': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/ogg': 'ogg',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/3gpp': '3gp',
}

export const MAX_AUDIO_RECORDING_SECONDS = 8 * 60

export function encodeAudioBufferToWav(audioBuffer, targetSampleRate = 16000) {
  const sourceSampleRate = audioBuffer.sampleRate
  const sourceLength = audioBuffer.length
  const channelCount = audioBuffer.numberOfChannels
  if (!sourceSampleRate || !sourceLength || !channelCount || !targetSampleRate) {
    throw new Error('A gravação de áudio está vazia ou inválida.')
  }

  const sampleCount = Math.ceil(sourceLength * targetSampleRate / sourceSampleRate)
  const bytesPerSample = 2
  const dataLength = sampleCount * bytesPerSample
  const buffer = new ArrayBuffer(44 + dataLength)
  const view = new DataView(buffer)
  const writeText = (offset, text) => {
    for (let index = 0; index < text.length; index += 1) {
      view.setUint8(offset + index, text.charCodeAt(index))
    }
  }

  writeText(0, 'RIFF')
  view.setUint32(4, 36 + dataLength, true)
  writeText(8, 'WAVE')
  writeText(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, targetSampleRate, true)
  view.setUint32(28, targetSampleRate * bytesPerSample, true)
  view.setUint16(32, bytesPerSample, true)
  view.setUint16(34, 16, true)
  writeText(36, 'data')
  view.setUint32(40, dataLength, true)

  const channels = Array.from({ length: channelCount }, (_, index) => audioBuffer.getChannelData(index))
  for (let index = 0; index < sampleCount; index += 1) {
    const sourcePosition = index * sourceSampleRate / targetSampleRate
    const lowerIndex = Math.floor(sourcePosition)
    const upperIndex = Math.min(lowerIndex + 1, sourceLength - 1)
    const fraction = sourcePosition - lowerIndex
    let sample = 0
    for (const channel of channels) {
      const interpolated = channel[lowerIndex] + (channel[upperIndex] - channel[lowerIndex]) * fraction
      sample += interpolated / channelCount
    }
    const boundedSample = Math.max(-1, Math.min(1, sample))
    view.setInt16(44 + index * bytesPerSample, boundedSample < 0
      ? boundedSample * 0x8000
      : boundedSample * 0x7fff, true)
  }

  return new Blob([buffer], { type: 'audio/wav' })
}

export async function createRecordedAudioFile(recordedBlob) {
  let audioBlob = recordedBlob
  let mimeType = String(recordedBlob.type || '').split(';')[0].trim().toLowerCase()
  let extension = directAudioExtensions[mimeType]

  if (!extension) {
    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext
    if (!AudioContextConstructor) {
      throw new Error('Este navegador não consegue preparar a gravação para envio.')
    }
    const audioContext = new AudioContextConstructor()
    try {
      const audioBuffer = await audioContext.decodeAudioData(await recordedBlob.arrayBuffer())
      audioBlob = encodeAudioBufferToWav(audioBuffer)
      mimeType = 'audio/wav'
      extension = 'wav'
    } finally {
      await audioContext.close()
    }
  }

  if (audioBlob.size > 16 * 1024 * 1024) {
    throw new Error('A gravação excede o limite de 16 MB. Grave um áudio mais curto.')
  }

  return new File([audioBlob], `audio-${Date.now()}.${extension}`, { type: mimeType })
}
