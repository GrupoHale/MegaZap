import ThemeToggle from './ThemeToggle.jsx'

export default function PageHeader({ theme, onToggleTheme }) {
  return (
    <header className="topbar app-header">
      <div className="topbar-leading">
        <div className="topbar-brand"><img src="/favicon.png" alt="MegaZap" /></div>
      </div>
      <div className="topbar-actions">
        <ThemeToggle theme={theme} onToggle={onToggleTheme} />
      </div>
    </header>
  )
}
