import Icon from './Icon.jsx'
import Avatar from './Avatar.jsx'

const navigation = [
  { section: 'ATENDIMENTO', items: [{ id: 'inbox', label: 'Caixa de entrada', icon: 'inbox', badge: '12' }] },
  {
    section: 'GERENCIAR', items: [
      { id: 'contacts', label: 'Contatos', icon: 'users' },
      { id: 'companies', label: 'Empresas', icon: 'building' },
      { id: 'departments', label: 'Setores', icon: 'grid' },
      { id: 'operators', label: 'Operadores', icon: 'users' },
    ]
  },
  {
    section: 'FERRAMENTAS', items: [
      { id: 'quickReplies', label: 'Mensagens rápidas', icon: 'message' },
      { id: 'templates', label: 'Templates', icon: 'file' },
    ]
  },
]

const crmNavigation = [
  { section: 'CRM', items: [
    { id: 'crm:Visão geral', label: 'Visão geral', icon: 'grid' },
    { id: 'crm:Negócios', label: 'Negócios', icon: 'layers' },
    { id: 'crm:Contatos', label: 'Contatos', icon: 'users' },
    { id: 'crm:Empresas', label: 'Empresas', icon: 'building' },
    { id: 'crm:Atividades', label: 'Atividades', icon: 'clock' },
  ] },
]

const agendaNavigation = [
  { section: 'OPERAÇÃO DE CAMPO', items: [
    { id: 'agenda:Calendário', label: 'Calendário', icon: 'grid' },
    { id: 'agenda:Serviços', label: 'Serviços', icon: 'layers' },
    { id: 'agenda:Equipe', label: 'Equipe', icon: 'users' },
  ] },
]

const routineNavigation = [
  { section: 'ORGANIZAÇÃO', items: [{ id: 'routine', label: 'Quadro da rotina', icon: 'grid' }] },
]

const ticketNavigation = [
  { section: 'SUPORTE', items: [{ id: 'ticket', label: 'Todos os tickets', icon: 'ticket' }] },
]

export default function Sidebar({ activePage, onNavigate, onLogout, user, workspace = 'service' }) {
  const baseNavigation = workspace === 'crm' ? crmNavigation : workspace === 'agenda' ? agendaNavigation : workspace === 'routine' ? routineNavigation : workspace === 'ticket' ? ticketNavigation : navigation
  const currentNavigation = workspace === 'service' && user?.role === 'admin'
    ? [...baseNavigation, { section: 'ADMINISTRAÇÃO', items: [{ id: 'users', label: 'Usuários', icon: 'users' }] }]
    : baseNavigation
  const currentId = workspace === 'crm' ? `crm:${activePage === 'crm' ? 'Negócios' : activePage}` : workspace === 'agenda' ? `agenda:${activePage}` : activePage
  const userInitials = String(user?.name || '').split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
  return (
    <aside className="sidebar">
      <a className="brand" href="#" onClick={(event) => { event.preventDefault(); onNavigate(workspace === 'crm' ? 'crm:Visão geral' : workspace === 'agenda' ? 'agenda:Calendário' : workspace === 'ticket' ? 'ticket' : 'inbox') }}>
        <img src="favicon.png" alt="" />
        <span>Mega<span className="brand-light">Zap</span></span>
      </a>

      <nav className="side-nav">
        {currentNavigation.map((group) => (
          <div className="nav-group" key={group.section}>
            <p className="nav-heading">{group.section}</p>
            {group.items.map((item) => (
              <button
                className={`nav-item ${currentId === item.id ? 'active' : ''}`}
                key={item.id}
                title={item.label}
                aria-label={item.label}
                onClick={() => onNavigate(item.id)}
              >
                <Icon name={item.icon} size={18} />
                <span>{item.label}</span>
                {item.badge && <span className="nav-badge">{item.badge}</span>}
              </button>
            ))}
          </div>
        ))}
      </nav>

      <div className="sidebar-bottom">
        {workspace !== 'service' ? <div className="crm-sidebar-summary"><span className="crm-sidebar-avatar">JV</span><span><strong>João Vitor</strong><small>{workspace === 'crm' ? 'Workspace CRM' : workspace === 'agenda' ? 'Agenda de serviços' : workspace === 'ticket' ? 'Central de tickets' : 'Rotina da equipe'}</small></span></div> : <>
        <button className={`nav-item settings-link ${activePage === 'settings' ? 'active' : ''}`} title="Configurações" aria-label="Configurações" onClick={() => onNavigate('settings')}>
          <Icon name="settings" size={18} /><span>Configurações</span>
        </button>
        <div className="profile">
          <Avatar initials={userInitials || 'U'} color="lilac" />
          <span className="profile-copy"><strong>{user?.name || 'Usuário'}</strong></span>
          <button type="button" className="icon-button" aria-label="Sair" title="Sair" onClick={onLogout}><Icon name="login" size={17} /></button>
        </div>
        </>}
      </div>
    </aside>
  )
}
