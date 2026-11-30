import Icon from './Icon.jsx'

export default function ThemeToggle({ theme, onToggle }) {
  const isDark = theme === 'dark'
  const label = isDark ? 'Ativar modo claro' : 'Ativar modo escuro'
  return (
    <button
      type="button"
      className="icon-button theme-toggle"
      onClick={onToggle}
      title={label}
      aria-label={label}
      aria-pressed={isDark}
    >
      <Icon name={isDark ? 'sun' : 'moon'} size={18} />
    </button>
  )
}
