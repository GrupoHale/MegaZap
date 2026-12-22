import { useEffect, useRef, useState } from 'react'
import Avatar from './Avatar.jsx'
import Icon from './Icon.jsx'
import ThemeToggle from './ThemeToggle.jsx'

const platforms = [
  { id: 'service', label: 'HaleChat', description: 'Caixa de entrada e equipe', icon: 'inbox' },
  { id: 'crm', label: 'HaleCRM', description: 'Contatos e oportunidades', icon: 'layers' },
  { id: 'agenda', label: 'HaleAgenda', description: 'Agendamentos e equipes de campo', icon: 'clock' },
  { id: 'routine', label: 'HaleRotina', description: 'Tarefas organizadas por data', icon: 'grid' },
  { id: 'ticket', label: 'HaleTicket', description: 'Solicitações e suporte', icon: 'ticket' },
]
const homePlatform = { id: 'home', label: 'Início', description: 'Visão geral do seu ambiente', icon: 'grid' }

export default function PageHeader({ theme, onToggleTheme, workspace, onWorkspaceChange, user, profileOpen, onOpenProfile, adminLabMode = false, onReturnToAdmin }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const switcherRef = useRef(null)
  const current = workspace === 'home' ? homePlatform : platforms.find((platform) => platform.id === workspace) || platforms[0]
  const enabledPlatforms = platforms.filter((platform) => {
    const features = user?.features
    if (!features) return true
    if (platform.id === 'service') return features.Atendimento === true
    if (platform.id === 'routine') return features.Rotina === true
    if (platform.id === 'crm') return features.CRM === true
    if (platform.id === 'agenda') return features.Agenda === true
    if (platform.id === 'ticket') return features.Tickets === true
    return false
  })
  const userInitials = String(user?.name || '').split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase()

  useEffect(() => {
    function closeOnOutsideClick(event) {
      if (!switcherRef.current?.contains(event.target)) setMenuOpen(false)
    }
    function closeOnEscape(event) {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('mousedown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [])

  return (
    <header className="topbar app-header">
      <div className="topbar-leading">
        <button type="button" className="topbar-brand" aria-label="Ir para início" title="Ir para início" onClick={() => onWorkspaceChange('home')}><img src="/favicon.png" alt="MegaZap" /></button>
        <div className="platform-switcher" ref={switcherRef}>
          <button className="platform-switcher-trigger" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
            <span>{current.label}</span><Icon name="down" size={15} />
          </button>
          {menuOpen && <div className="platform-switcher-menu" role="menu" aria-label="Selecionar plataforma">
            {enabledPlatforms.map((platform) => <button key={platform.id} role="menuitemradio" aria-checked={workspace === platform.id} className={workspace === platform.id ? 'selected' : ''} onClick={() => { onWorkspaceChange(platform.id); setMenuOpen(false) }}>
              <span className="platform-option-icon"><Icon name={platform.icon} size={17} /></span>
              <span className="platform-option-copy"><strong>{platform.label}</strong><small>{platform.description}</small></span>
              {workspace === platform.id && <Icon name="check" size={16} className="platform-option-check" />}
            </button>)}
          </div>}
        </div>
      </div>
      <div className="topbar-actions">
        {adminLabMode && user?.isPlatformAdmin && user?.impersonating && user?.tenantName && <span className="admin-tenant-indicator">Cliente: <strong>{user.tenantName}</strong></span>}
        {adminLabMode && <button type="button" className="topbar-lab-back" onClick={onReturnToAdmin}><Icon name="grid" size={16} /><span>Voltar ao admin</span></button>}
        <ThemeToggle theme={theme} onToggle={onToggleTheme} />
        <button type="button" className="topbar-profile" aria-label={`Abrir perfil de ${user?.name || 'usuário'}`} aria-haspopup="dialog" aria-expanded={profileOpen} title="Meu perfil" onClick={onOpenProfile}>
          <Avatar initials={userInitials || 'U'} color="lilac" />
        </button>
      </div>
    </header>
  )
}
