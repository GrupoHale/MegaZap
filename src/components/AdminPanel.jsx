import { useEffect, useMemo, useRef, useState } from 'react'
import Icon from './Icon.jsx'
import './AdminPanel.css'

const navigation = [
  { id: 'overview', label: 'Visão geral', icon: 'grid' },
  { id: 'environments', label: 'Ambientes', icon: 'building' },
  { id: 'users', label: 'Usuários', icon: 'users' },
  { id: 'finance', label: 'Financeiro', icon: 'layers' },
  { id: 'announcements', label: 'Avisos e novidades', icon: 'message' },
]

const initialEnvironments = [
  {
    id: 'env-1', name: 'Acme Vendas', owner: 'Mariana Costa', email: 'mariana@acme.com.br',
    plan: 'Pro', monthly: 799, billing: 'Em dia', renewal: '25 dez, 2026', blocked: false,
    features: { Atendimento: true, CRM: true, Agenda: true, Tickets: true },
    users: [
      { name: 'Mariana Costa', email: 'mariana@acme.com.br', role: 'Administradora' },
      { name: 'Lucas Ferreira', email: 'lucas@acme.com.br', role: 'Operador' },
    ],
  },
  {
    id: 'env-2', name: 'Clínica Horizonte', owner: 'Rafael Mendes', email: 'rafael@horizonte.com.br',
    plan: 'Essencial', monthly: 399, billing: 'Pendente', renewal: '18 dez, 2026', blocked: false,
    features: { Atendimento: true, CRM: false, Agenda: true, Tickets: false },
    users: [
      { name: 'Rafael Mendes', email: 'rafael@horizonte.com.br', role: 'Administrador' },
      { name: 'Ana Paula', email: 'ana@horizonte.com.br', role: 'Operadora' },
    ],
  },
  {
    id: 'env-3', name: 'Grupo Solaris', owner: 'Paulo Nunes', email: 'paulo@solaris.com.br',
    plan: 'Business', monthly: 1299, billing: 'Em dia', renewal: '04 jan, 2027', blocked: false,
    features: { Atendimento: true, CRM: true, Agenda: false, Tickets: true },
    users: [
      { name: 'Paulo Nunes', email: 'paulo@solaris.com.br', role: 'Administrador' },
      { name: 'Beatriz Lima', email: 'beatriz@solaris.com.br', role: 'Operadora' },
    ],
  },
  {
    id: 'env-4', name: 'Estúdio Aurora', owner: 'Camila Rocha', email: 'camila@aurora.com.br',
    plan: 'Essencial', monthly: 399, billing: 'Pendente', renewal: '12 dez, 2026', blocked: true,
    features: { Atendimento: true, CRM: false, Agenda: false, Tickets: false },
    users: [
      { name: 'Camila Rocha', email: 'camila@aurora.com.br', role: 'Administradora' },
    ],
  },
]

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const featureNames = ['Atendimento', 'CRM', 'Agenda', 'Tickets']
const emptyEnvironmentForm = {
  name: '',
  owner: '',
  email: '',
  plan: 'Essencial',
  monthly: '399',
  features: { Atendimento: true, CRM: false, Agenda: false, Tickets: false },
}

function initials(name = '') {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
}

function MetricCard({ label, value, note, icon, tone }) {
  return (
    <article className="admin-metric-card">
      <span className={`admin-metric-icon ${tone}`}><Icon name={icon} size={19} /></span>
      <span className="admin-metric-label">{label}</span>
      <strong>{value}</strong>
      <small>{note}</small>
    </article>
  )
}

function StatusBadge({ children }) {
  const tone = children === 'Em dia' || children === 'Ativo' ? 'positive' : children === 'Pendente' || children === 'Bloqueado' ? 'warning' : 'neutral'
  return <span className={`admin-status ${tone}`}><i />{children}</span>
}

function ActionMenu({ label, options }) {
  const [open, setOpen] = useState(false)
  const [menuPosition, setMenuPosition] = useState(null)
  const menuRef = useRef(null)

  useEffect(() => {
    function closeOnOutsideClick(event) {
      if (!menuRef.current?.contains(event.target)) setOpen(false)
    }
    function closeOnEscape(event) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [])

  return (
    <div className="admin-action-menu" ref={menuRef}>
      <button type="button" className="admin-gear-button" aria-label={`Opções: ${label}`} aria-haspopup="menu" aria-expanded={open} onClick={(event) => {
        if (open) {
          setOpen(false)
          return
        }
        const bounds = event.currentTarget.getBoundingClientRect()
        const menuHeight = options.length * 36 + 8
        const top = bounds.bottom + menuHeight < window.innerHeight
          ? bounds.bottom + 4
          : Math.max(8, bounds.top - menuHeight - 4)
        setMenuPosition({ top, right: Math.max(8, window.innerWidth - bounds.right) })
        setOpen(true)
      }}>
        <Icon name="settings" size={17} />
      </button>
      {open && <div className="admin-action-popover" style={menuPosition} role="menu" aria-label={`Opções de ${label}`}>
        {options.map((option) => (
          <button type="button" role="menuitem" key={option.label} className={option.danger ? 'danger' : ''} onClick={() => { setOpen(false); option.onClick() }}>
            {option.label}
          </button>
        ))}
      </div>}
    </div>
  )
}

export default function AdminPanel({ user, theme, onToggleTheme, onLogout }) {
  const [section, setSection] = useState('overview')
  const [environments, setEnvironments] = useState(initialEnvironments)
  const [search, setSearch] = useState('')
  const [showEnvironmentForm, setShowEnvironmentForm] = useState(false)
  const [editingEnvironment, setEditingEnvironment] = useState(null)
  const [showUserForm, setShowUserForm] = useState(false)
  const [userForm, setUserForm] = useState({ environmentId: initialEnvironments[0].id, name: '', email: '', role: 'Operador' })
  const [pendingAction, setPendingAction] = useState(null)
  const [notice, setNotice] = useState('')
  const [announcements, setAnnouncements] = useState([
    { title: 'Novidades no HaleChat', audience: 'Todos os ambientes', date: '16 dez, 2026', status: 'Publicado' },
    { title: 'Manutenção programada', audience: 'Todos os ambientes', date: '10 dez, 2026', status: 'Publicado' },
  ])
  const [environmentForm, setEnvironmentForm] = useState(emptyEnvironmentForm)
  const noticeTimer = useRef(null)

  const activeSection = navigation.find((item) => item.id === section) || navigation[0]
  const environmentCount = environments.length
  const currentRevenue = environments.filter((item) => !item.blocked).reduce((sum, item) => sum + item.monthly, 0)
  const pendingCount = environments.filter((item) => item.billing === 'Pendente').length
  const filteredEnvironments = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('pt-BR')
    return environments.filter((environment) => (
      !query || `${environment.name} ${environment.owner} ${environment.email}`.toLocaleLowerCase('pt-BR').includes(query)
    ))
  }, [environments, search])
  const users = useMemo(() => environments.flatMap((environment) => (
    environment.users.map((account) => ({ ...account, environment: environment.name, environmentId: environment.id }))
  )), [environments])
  useEffect(() => () => window.clearTimeout(noticeTimer.current), [])

  function showMessage(message) {
    setNotice(message)
    window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setNotice(''), 3500)
  }

  function openEnvironmentForm(environment = null) {
    setEditingEnvironment(environment)
    setEnvironmentForm(environment ? {
      name: environment.name,
      owner: environment.owner,
      email: environment.email,
      plan: environment.plan,
      monthly: String(environment.monthly),
      features: { ...emptyEnvironmentForm.features, ...environment.features },
    } : { ...emptyEnvironmentForm, features: { ...emptyEnvironmentForm.features } })
    setShowEnvironmentForm(true)
  }

  function saveEnvironment(event) {
    event.preventDefault()
    const values = {
      name: environmentForm.name.trim(),
      owner: environmentForm.owner.trim(),
      email: environmentForm.email.trim(),
      plan: environmentForm.plan,
      monthly: Number(environmentForm.monthly),
      features: environmentForm.features,
    }
    if (editingEnvironment) {
      setEnvironments((current) => current.map((item) => item.id === editingEnvironment.id ? { ...item, ...values } : item))
      showMessage(`Ambiente ${values.name} atualizado nesta prévia. Nenhum dado foi gravado.`)
    } else {
      const newEnvironment = {
        id: crypto.randomUUID(),
        ...values,
        billing: 'Em dia',
        renewal: 'A definir',
        blocked: false,
        users: [{ name: values.owner, email: values.email, role: 'Administradora' }],
      }
      setEnvironments((current) => [newEnvironment, ...current])
      showMessage('Ambiente incluído nesta prévia. Nenhum dado foi gravado.')
    }
    setShowEnvironmentForm(false)
    setEditingEnvironment(null)
  }

  function toggleEnvironmentBlock(environment) {
    const nextBlocked = !environment.blocked
    setEnvironments((current) => current.map((item) => (
      item.id === environment.id ? { ...item, blocked: nextBlocked } : item
    )))
    showMessage(`Prévia: ${environment.name} ${nextBlocked ? 'marcado como bloqueado' : 'marcado como ativo'}. O acesso real não foi alterado.`)
  }

  function saveUser(event) {
    event.preventDefault()
    const newUser = { name: userForm.name.trim(), email: userForm.email.trim(), role: userForm.role }
    setEnvironments((current) => current.map((environment) => (
      environment.id === userForm.environmentId
        ? { ...environment, users: [...environment.users, newUser] }
        : environment
    )))
    setShowUserForm(false)
    setUserForm((current) => ({ ...current, name: '', email: '' }))
    showMessage('Usuário adicionado à prévia. Nenhum acesso real foi criado.')
  }

  function deleteUser(account) {
    setEnvironments((current) => current.map((environment) => (
      environment.id === account.environmentId
        ? { ...environment, users: environment.users.filter((item) => item.email !== account.email) }
        : environment
    )))
    setPendingAction(null)
    showMessage('Usuário removido da prévia. Nenhuma conta real foi excluída.')
  }

  function publishAnnouncement(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const title = String(form.get('announcement-title') || '').trim()
    if (!title) return
    setAnnouncements((current) => [
      { title, audience: String(form.get('announcement-audience') || 'Todos os ambientes'), date: 'Agora', status: 'Rascunho local' },
      ...current,
    ])
    event.currentTarget.reset()
    showMessage('Aviso adicionado à prévia; não foi enviado aos ambientes.')
  }

  function renderEnvironmentRows(rows, { showActions = true } = {}) {
    if (!rows.length) return <div className="admin-empty">Nenhum ambiente encontrado.</div>
    return (
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead><tr><th>Ambiente</th><th>Plano</th><th>Mensalidade</th><th>Financeiro</th><th>Acesso</th>{showActions && <th>Ações</th>}</tr></thead>
          <tbody>{rows.map((environment) => (
            <tr key={environment.id}>
              <td><span className="admin-tenant-cell"><span className="admin-tenant-avatar">{initials(environment.name)}</span><span><strong>{environment.name}</strong><small>{environment.owner}</small></span></span></td>
              <td>{environment.plan}</td>
              <td>{currency.format(environment.monthly)}</td>
              <td><StatusBadge>{environment.billing}</StatusBadge></td>
              <td><StatusBadge>{environment.blocked ? 'Bloqueado' : 'Ativo'}</StatusBadge></td>
              {showActions && <td><ActionMenu label={environment.name} options={[
                { label: 'Personificar', onClick: () => setPendingAction({ type: 'impersonate', environment }) },
                { label: environment.blocked ? 'Desbloquear' : 'Bloquear', onClick: () => toggleEnvironmentBlock(environment) },
                { label: 'Editar', onClick: () => openEnvironmentForm(environment) },
              ]} /></td>}
            </tr>
          ))}</tbody>
        </table>
      </div>
    )
  }

  return (
    <div className="admin-shell" data-theme={theme}>
      <aside className="admin-sidebar">
        <a className="admin-brand" href="/admin" onClick={(event) => event.preventDefault()}>
          <img src="/favicon.png" alt="" />
          <span>HaleChat<small>ADMINISTRAÇÃO</small></span>
        </a>
        <p className="admin-nav-label">PAINEL DO SISTEMA</p>
        <nav className="admin-navigation" aria-label="Navegação administrativa">
          {navigation.map((item) => (
            <button type="button" key={item.id} className={section === item.id ? 'selected' : ''} onClick={() => setSection(item.id)}>
              <Icon name={item.icon} size={18} /><span>{item.label}</span>
              {item.id === 'environments' && <small>{environmentCount}</small>}
            </button>
          ))}
        </nav>
        <div className="admin-sidebar-bottom">
          <div className="admin-account"><span>{initials(user.name) || 'SA'}</span><div><strong>{user.name}</strong><small>Super administrador</small></div></div>
          <button type="button" className="admin-logout" onClick={onLogout}><Icon name="login" size={17} />Sair do painel</button>
        </div>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <div className="admin-breadcrumb"><span>Administração</span><Icon name="chevron" size={14} /><strong>{activeSection.label}</strong></div>
          <div className="admin-topbar-actions">
            <span className="admin-preview-badge"><i /> Prévia sem persistência</span>
            <button type="button" className="admin-icon-button" aria-label={theme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'} onClick={onToggleTheme}><Icon name={theme === 'dark' ? 'sun' : 'moon'} size={18} /></button>
            <span className="admin-user-avatar">{initials(user.name) || 'SA'}</span>
          </div>
        </header>

        <div className="admin-content">
          <div className="admin-preview-notice"><Icon name="alert" size={17} /><span><strong>Modo de prévia.</strong> Esta tela não está conectada aos dados reais. Alterações são temporárias; bloqueios, senhas, avisos e personificação não serão aplicados ao sistema.</span></div>

          <div className="admin-page-heading">
            <div><p className="admin-eyebrow">HaleChat</p><h1>{section === 'overview' ? 'Visão geral' : activeSection.label}</h1><p>{section === 'overview' ? 'Acompanhe os ambientes e a operação da plataforma.' : `Gerencie ${activeSection.label.toLocaleLowerCase('pt-BR')} da plataforma.`}</p></div>
            {section === 'environments' && <button type="button" className="admin-primary-button" onClick={() => openEnvironmentForm()}><Icon name="plus" size={17} /> Criar ambiente</button>}
          </div>

          {notice && <div role="status" className="admin-toast">{notice}</div>}

          {section === 'overview' && (
            <>
              <div className="admin-metrics">
                <MetricCard label="Ambientes" value={environmentCount} note="Cadastrados na prévia" icon="building" tone="blue" />
                <MetricCard label="Receita recorrente mensal" value={currency.format(currentRevenue)} note="Ambientes não bloqueados" icon="layers" tone="green" />
                <MetricCard label="Receita projetada anual" value={currency.format(currentRevenue * 12)} note="Projeção baseada na mensalidade" icon="calendar" tone="violet" />
                <MetricCard label="Mensalidades pendentes" value={pendingCount} note="Requerem acompanhamento" icon="alert" tone="orange" />
              </div>
              <div className="admin-overview-grid">
                <section className="admin-card admin-revenue-card">
                  <div className="admin-card-heading"><div><h2>Faturamento</h2><p>Receita recorrente mensal estimada</p></div><span className="admin-period-select">Últimos 6 meses <Icon name="down" size={14} /></span></div>
                  <div className="admin-chart-summary"><strong>{currency.format(currentRevenue)}</strong><span>MRR atual</span></div>
                  <div className="admin-chart" aria-label="Gráfico ilustrativo de faturamento mensal">
                    {[38, 52, 45, 70, 61, 88].map((height, index) => <div className="admin-chart-column" key={index}><span style={{ height: `${height}%` }} /><small>{['jul', 'ago', 'set', 'out', 'nov', 'dez'][index]}</small></div>)}
                  </div>
                </section>
                <section className="admin-card admin-health-card">
                  <div className="admin-card-heading"><div><h2>Saúde dos ambientes</h2><p>Status financeiro na prévia</p></div><Icon name="more" size={20} /></div>
                  <div className="admin-health-total"><strong>{environmentCount}</strong><span>ambientes no total</span></div>
                  <div className="admin-health-line"><span><i className="dot-green" />Em dia</span><strong>{environments.filter((item) => item.billing === 'Em dia').length}</strong></div>
                  <div className="admin-health-line"><span><i className="dot-orange" />Pendentes</span><strong>{pendingCount}</strong></div>
                  <div className="admin-health-line"><span><i className="dot-red" />Bloqueados</span><strong>{environments.filter((item) => item.blocked).length}</strong></div>
                </section>
                <section className="admin-card admin-recent-card">
                  <div className="admin-card-heading"><div><h2>Ambientes recentes</h2><p>Acesso rápido à gestão</p></div><button type="button" className="admin-text-button" onClick={() => setSection('environments')}>Ver todos <Icon name="chevron" size={14} /></button></div>
                  {environments.slice(0, 4).map((environment) => (
                    <div className="admin-recent-row" key={environment.id}><span className="admin-tenant-avatar">{initials(environment.name)}</span><div><strong>{environment.name}</strong><small>{environment.plan} · {currency.format(environment.monthly)}/mês</small></div><StatusBadge>{environment.billing}</StatusBadge></div>
                  ))}
                </section>
              </div>
            </>
          )}

          {section === 'environments' && (
            <section className="admin-card admin-directory-card">
              <div className="admin-card-heading"><div><h2>Todos os ambientes</h2><p>{environmentCount} ambientes nesta prévia</p></div><label className="admin-search"><Icon name="search" size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar ambiente..." /></label></div>
              {renderEnvironmentRows(filteredEnvironments)}
            </section>
          )}

          {section === 'users' && (
            <section className="admin-card admin-directory-card">
              <div className="admin-card-heading">
                <div><h2>Usuários dos ambientes</h2><p>{users.length} usuários ilustrativos</p></div>
                <div className="admin-directory-actions">
                  <label className="admin-search"><Icon name="search" size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar usuário ou ambiente..." /></label>
                  <button type="button" className="admin-primary-button" onClick={() => setShowUserForm(true)}><Icon name="plus" size={16} /> Criar usuário</button>
                </div>
              </div>
              <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Usuário</th><th>Ambiente</th><th>Perfil</th><th>Acesso</th><th>Ações</th></tr></thead><tbody>
                {users.filter((account) => `${account.name} ${account.email} ${account.environment}`.toLocaleLowerCase('pt-BR').includes(search.trim().toLocaleLowerCase('pt-BR'))).map((account) => {
                  const environment = environments.find((item) => item.id === account.environmentId)
                  return <tr key={`${account.email}-${account.environmentId}`}><td><span className="admin-tenant-cell"><span className="admin-user-avatar admin-small-avatar">{initials(account.name)}</span><span><strong>{account.name}</strong><small>{account.email}</small></span></span></td><td>{account.environment}</td><td>{account.role}</td><td><StatusBadge>{environment?.blocked ? 'Bloqueado' : 'Ativo'}</StatusBadge></td><td><ActionMenu label={account.name} options={[
                    { label: 'Redefinir senha', onClick: () => setPendingAction({ type: 'reset', account }) },
                    { label: 'Excluir', danger: true, onClick: () => setPendingAction({ type: 'delete-user', account }) },
                  ]} /></td></tr>
                })}
              </tbody></table></div>
              {!users.filter((account) => `${account.name} ${account.email} ${account.environment}`.toLocaleLowerCase('pt-BR').includes(search.trim().toLocaleLowerCase('pt-BR'))).length && <div className="admin-empty">Nenhum usuário encontrado.</div>}
            </section>
          )}

          {section === 'finance' && (
            <>
              <div className="admin-metrics">
                <MetricCard label="Receita mensal estimada" value={currency.format(currentRevenue)} note="Ambientes ativos" icon="layers" tone="blue" />
                <MetricCard label="Projeção anual" value={currency.format(currentRevenue * 12)} note="Com base no MRR atual" icon="calendar" tone="green" />
                <MetricCard label="Em dia" value={environments.filter((item) => item.billing === 'Em dia').length} note="Ambientes adimplentes" icon="check" tone="violet" />
                <MetricCard label="Pendentes" value={pendingCount} note="Mensalidades em aberto" icon="alert" tone="orange" />
              </div>
              <section className="admin-card admin-directory-card"><div className="admin-card-heading"><div><h2>Acompanhamento de mensalidades</h2><p>Valores ilustrativos, sem integração de cobrança</p></div></div>{renderEnvironmentRows(environments.filter((item) => item.billing === 'Pendente'), { showActions: false })}</section>
            </>
          )}

          {section === 'announcements' && (
            <div className="admin-announcements-grid">
              <section className="admin-card admin-compose-card"><div className="admin-card-heading"><div><h2>Novo aviso</h2><p>Prepare uma comunicação para os ambientes.</p></div></div>
                <form className="admin-form" onSubmit={publishAnnouncement}>
                  <label>Título<input name="announcement-title" required maxLength="100" placeholder="Ex.: Novidade na plataforma" /></label>
                  <label>Mensagem<textarea name="announcement-body" rows="5" placeholder="Escreva os detalhes do aviso..." /></label>
                  <label>Destinatários<select name="announcement-audience"><option>Todos os ambientes</option>{environments.map((environment) => <option key={environment.id}>{environment.name}</option>)}</select></label>
                  <button type="submit" className="admin-primary-button"><Icon name="send" size={16} /> Preparar aviso</button>
                </form>
              </section>
              <section className="admin-card admin-announcement-list"><div className="admin-card-heading"><div><h2>Avisos recentes</h2><p>{announcements.length} itens na prévia</p></div></div>
                {announcements.map((item, index) => <article className="admin-announcement-row" key={`${item.title}-${index}`}><span className="admin-announcement-icon"><Icon name="message" size={18} /></span><div><strong>{item.title}</strong><small>{item.audience} · {item.date}</small></div><StatusBadge>{item.status === 'Publicado' ? 'Ativo' : 'Rascunho'}</StatusBadge></article>)}
              </section>
            </div>
          )}

        </div>
      </main>

      {showEnvironmentForm && <div className="admin-modal-backdrop" role="presentation"><section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="environment-form-title">
        <button type="button" className="admin-modal-close" aria-label="Fechar" onClick={() => { setShowEnvironmentForm(false); setEditingEnvironment(null) }}>×</button><span className="admin-modal-icon"><Icon name="building" size={20} /></span>
        <h2 id="environment-form-title">{editingEnvironment ? 'Editar ambiente' : 'Criar ambiente'}</h2><p>Configure os dados e módulos disponíveis neste ambiente.</p>
        <form className="admin-form" onSubmit={saveEnvironment}>
          <label>Nome do ambiente<input required maxLength="100" value={environmentForm.name} onChange={(event) => setEnvironmentForm((current) => ({ ...current, name: event.target.value }))} placeholder="Ex.: Empresa Exemplo" /></label>
          <label>Responsável<input required maxLength="100" value={environmentForm.owner} onChange={(event) => setEnvironmentForm((current) => ({ ...current, owner: event.target.value }))} placeholder="Nome do responsável" /></label>
          <label>E-mail de acesso<input required type="email" value={environmentForm.email} onChange={(event) => setEnvironmentForm((current) => ({ ...current, email: event.target.value }))} placeholder="nome@empresa.com.br" /></label>
          <div className="admin-form-row"><label>Plano<select value={environmentForm.plan} onChange={(event) => setEnvironmentForm((current) => ({ ...current, plan: event.target.value }))}><option>Essencial</option><option>Pro</option><option>Business</option></select></label><label>Mensalidade (R$)<input required type="number" min="0" step="0.01" value={environmentForm.monthly} onChange={(event) => setEnvironmentForm((current) => ({ ...current, monthly: event.target.value }))} /></label></div>
          <fieldset className="admin-module-fieldset"><legend>Módulos liberados</legend>{featureNames.map((feature) => <label key={feature}><input type="checkbox" checked={Boolean(environmentForm.features[feature])} onChange={(event) => setEnvironmentForm((current) => ({ ...current, features: { ...current.features, [feature]: event.target.checked } }))} />{feature}</label>)}</fieldset>
          <div className="admin-modal-actions"><button type="button" className="admin-secondary-button" onClick={() => { setShowEnvironmentForm(false); setEditingEnvironment(null) }}>Cancelar</button><button type="submit" className="admin-primary-button">{editingEnvironment ? 'Salvar alterações' : 'Criar ambiente'}</button></div>
        </form>
      </section></div>}

      {showUserForm && <div className="admin-modal-backdrop" role="presentation"><section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="create-user-title">
        <button type="button" className="admin-modal-close" aria-label="Fechar" onClick={() => setShowUserForm(false)}>×</button><span className="admin-modal-icon"><Icon name="users" size={20} /></span>
        <h2 id="create-user-title">Criar usuário</h2><p>Adicione um usuário a um dos ambientes na prévia.</p>
        <form className="admin-form" onSubmit={saveUser}>
          <label>Ambiente<select required value={userForm.environmentId} onChange={(event) => setUserForm((current) => ({ ...current, environmentId: event.target.value }))}>{environments.map((environment) => <option key={environment.id} value={environment.id}>{environment.name}</option>)}</select></label>
          <label>Nome<input required maxLength="100" value={userForm.name} onChange={(event) => setUserForm((current) => ({ ...current, name: event.target.value }))} placeholder="Nome completo" /></label>
          <label>E-mail<input required type="email" value={userForm.email} onChange={(event) => setUserForm((current) => ({ ...current, email: event.target.value }))} placeholder="nome@empresa.com.br" /></label>
          <label>Perfil<select value={userForm.role} onChange={(event) => setUserForm((current) => ({ ...current, role: event.target.value }))}><option>Operador</option><option>Administradora</option></select></label>
          <div className="admin-modal-actions"><button type="button" className="admin-secondary-button" onClick={() => setShowUserForm(false)}>Cancelar</button><button type="submit" className="admin-primary-button">Adicionar à prévia</button></div>
        </form>
      </section></div>}

      {pendingAction && <div className="admin-modal-backdrop" role="presentation"><section className="admin-modal admin-action-modal" role="dialog" aria-modal="true" aria-labelledby="admin-action-title">
        <button type="button" className="admin-modal-close" aria-label="Fechar" onClick={() => setPendingAction(null)}>×</button><span className="admin-modal-icon"><Icon name={pendingAction.type === 'reset' ? 'settings' : 'users'} size={20} /></span>
        <h2 id="admin-action-title">{pendingAction.type === 'reset' ? 'Redefinir senha' : pendingAction.type === 'delete-user' ? 'Excluir usuário' : 'Personificar ambiente'}</h2>
        <p>{pendingAction.type === 'reset' || pendingAction.type === 'delete-user' ? `Usuário: ${pendingAction.account.name} (${pendingAction.account.email}).` : `Ambiente: ${pendingAction.environment.name}.`}</p>
        <div className="admin-action-disclaimer">{pendingAction.type === 'delete-user' ? 'O usuário será removido apenas desta prévia. A conta real continuará inalterada.' : 'Esta ação exige integração segura com o servidor e não está habilitada nesta prévia. Nenhuma senha foi alterada e nenhuma sessão foi iniciada.'}</div>
        <div className="admin-modal-actions"><button type="button" className="admin-secondary-button" onClick={() => setPendingAction(null)}>Cancelar</button>{pendingAction.type === 'delete-user' ? <button type="button" className="admin-primary-button admin-danger-button" onClick={() => deleteUser(pendingAction.account)}>Excluir da prévia</button> : <button type="button" className="admin-primary-button" onClick={() => setPendingAction(null)}>Entendi</button>}</div>
      </section></div>}
    </div>
  )
}
