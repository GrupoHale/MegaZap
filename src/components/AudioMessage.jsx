import { useRef, useState } from 'react'
import Icon from './Icon.jsx'

function formatDuration(value) {
  if (!Number.isFinite(value) || value < 0) return '0:00'
  const seconds = Math.floor(value)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

function formatFileSize(value) {
  const bytes = Number(value)
  if (!Number.isFinite(bytes) || bytes < 0) return ''
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(2)} MB`
    : `${(bytes / 1024).toFixed(2)} KB`
}

export default function AudioMessage({ media }) {
  const audioRef = useRef(null)
  const [playing, setPlaying] = useState(false)
  const [duration, setDuration] = useState(0)
  const [currentTime, setCurrentTime] = useState(0)
  const [playbackRate, setPlaybackRate] = useState(1)
  const [playbackError, setPlaybackError] = useState('')
  const downloadUrl = `${media.url}${media.url.includes('?') ? '&' : '?'}download=1`
  const size = formatFileSize(media.size)
  const progress = duration ? `${(currentTime / duration) * 100}%` : '0%'

  function togglePlayback() {
    const audio = audioRef.current
    if (!audio) return
    setPlaybackError('')
    if (audio.paused) {
      audio.play().catch(() => setPlaybackError('Não foi possível reproduzir este áudio.'))
    } else {
      audio.pause()
    }
  }

  function seek(event) {
    const nextTime = Number(event.target.value)
    if (!audioRef.current || !Number.isFinite(nextTime)) return
    audioRef.current.currentTime = nextTime
    setCurrentTime(nextTime)
  }

  function cyclePlaybackRate() {
    const rates = [1, 1.5, 2]
    const index = rates.indexOf(playbackRate)
    const nextRate = rates[(index + 1) % rates.length]
    setPlaybackRate(nextRate)
    if (audioRef.current) audioRef.current.playbackRate = nextRate
  }

  return (
    <div className="chat-audio-player">
      <audio
        ref={audioRef}
        className="chat-audio-element"
        src={media.url}
        preload="metadata"
        onLoadedMetadata={(event) => {
          if (Number.isFinite(event.currentTarget.duration)) setDuration(event.currentTarget.duration)
        }}
        onDurationChange={(event) => {
          if (Number.isFinite(event.currentTarget.duration)) setDuration(event.currentTarget.duration)
        }}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setCurrentTime(0) }}
        onError={() => setPlaybackError('Não foi possível carregar este áudio.')}
      />
      <button
        type="button"
        className="chat-audio-play"
        onClick={togglePlayback}
        aria-label={playing ? 'Pausar áudio' : 'Reproduzir áudio'}
      >
        <Icon name={playing ? 'pause' : 'play'} size={19} />
      </button>
      <div className="chat-audio-track">
        <input
          type="range"
          className="chat-audio-progress"
          min="0"
          max={duration || 0}
          step="0.1"
          value={Math.min(currentTime, duration || 0)}
          style={{ '--audio-progress': progress }}
          onChange={seek}
          disabled={!duration}
          aria-label="Posição do áudio"
        />
        <div className="chat-audio-meta">
          <span>{formatDuration(currentTime)} / {formatDuration(duration)}</span>
          {size && <><span className="chat-audio-meta-dot">•</span><span>{size}</span></>}
        </div>
        {playbackError && <small className="chat-audio-error" role="alert">{playbackError}</small>}
      </div>
      <button
        type="button"
        className="chat-audio-speed"
        onClick={cyclePlaybackRate}
        title="Alterar velocidade"
        aria-label={`Velocidade ${playbackRate}x`}
      >
        {playbackRate}x
      </button>
      <a className="chat-audio-download" href={downloadUrl} title="Baixar áudio" aria-label="Baixar áudio">
        <Icon name="download" size={18} />
      </a>
    </div>
  )
}
