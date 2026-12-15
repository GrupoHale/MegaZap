export function normalizeQuickReplyShortcut(value) {
  const shortcut = String(value || '').trim()
  return shortcut ? `/${shortcut.replace(/^\/+/, '')}` : ''
}

export function getQuickReplyCommand(text) {
  const match = /(^|\s)\/([^\s]*)$/.exec(String(text || ''))
  if (!match) return null
  return {
    query: `/${match[2]}`,
    start: match.index + match[1].length,
    end: match.index + match[0].length,
  }
}
