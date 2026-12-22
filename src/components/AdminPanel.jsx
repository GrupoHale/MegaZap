import { useEffect, useMemo, useRef, useState } from 'react'
import Icon from './Icon.jsx'
import {
  createEnvironmentUser,
  deleteEnvironment,
  deleteEnvironmentUser,
  fetchAdminData,
  impersonateEnvironment,
  publishAdminAnnouncement,
  resetEnvironmentUserPassword,
  saveEnvironment,
  setEnvironmentBlocked,
} from '../services/admin.js'
import './AdminPanel.css'

const navigation = [
  { id: 'overview', label: 'VisÃ£o geral', icon: 'grid' },
  { id: 'environments', label: 'Ambientes', icon: 'building' },
  { id: 'users', label: 'UsuÃ¡rios', icon: 'users' },
  { id: 'finance', label: 'Financeiro', icon: 'layers' },
  { id: 'announcements', label: 'Avisos e novidades', icon: 'message' },
  { id: 'lab', label: 'Lab', icon: 'flask' },
]

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const featureNames = ['Atendimento', 'CRM', 'Agenda', 'Rotina', 'Tickets']
const emptyEnvironmentForm = {
  name: '',
  owner: '',
  email: '',
  plan: 'Essencial',
  monthly: '399',
  features: { Atendimento: true, CRM: false, Agenda: false, Rotina: false, Tickets: false },
  gupshupAppId: '',
  gupshupSource: '',
  gupshupAppName: '',
  gupshupApiKey: '',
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
      <button type="button" className="admin-gear-button" aria-label={`OpÃ§Ãµes: ${label}`} aria-haspopup="menu" aria-expanded={open} onClick={(event) => {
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
      {open && <div className="admin-action-popover" style={menuPosition} role="menu" aria-label={`OpÃ§Ãµes de ${label}`}>
        {options.map((option) => (
          <button type="button" role="menuitem" key={option.label} className={option.danger ? 'danger' : ''} onClick={() => { setOpen(false); option.onClick() }}>
            {option.label}
          </button>
        ))}
      </div>}
    </div>
  )
}

export default function AdminPanel({ user, theme, onToggleTheme, onLogout, onOpenLab }) {
  const [section, setSection] = useState('overview')
  const [environments, setEnvironments] = useState([])
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [search, setSearch] = useState('')
  const [showEnvironmentForm, setShowEnvironmentForm] = useState(false)
  const [showLabConfirmation, setShowLabConfirmation] = useState(false)
  const [editingEnvironment, setEditingEnvironment] = useState(null)
  const [viewingEnvironment, setViewingEnvironment] = useState(null)
  const [webhookEnvironment, setWebhookEnvironment] = useState(null)
  const [webhookCopied, setWebhookCopied] = useState(false)
  const [showUserForm, setShowUserForm] = useState(false)
  const [userForm, setUserForm] = useState({ environmentId: '', name: '', email: '', role: 'Operador' })
  const [pendingAction, setPendingAction] = useState(null)
  const [resetPassword, setResetPassword] = useState('')
  const [resetPasswordError, setResetPasswordError] = useState('')
  const [temporaryCredential, setTemporaryCredential] = useState(null)
  const [labEnvironmentId, setLabEnvironmentId] = useState('')
  const [notice, setNotice] = useState('')
  const [announcements, setAnnouncements] = useState([])
  const [environmentForm, setEnvironmentForm] = useState(emptyEnvironmentForm)
  const [environmentFormError, setEnvironmentFormError] = useState('')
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
  useEffect(() => () => window.clearTimeout(noticeTimer.current), [])

  async function reloadAdminData() {
    setLoadError('')
    try {
      const data = await fetchAdminData()
      setEnvironments(data.environments)
      setUsers(data.users)
      setAnnouncements(data.announcements)
      setUserForm((current) => ({
        ...current,
        environmentId: current.environmentId || data.environments[0]?.id || '',
      }))
    } catch (error) {
      setLoadError(error.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { reloadAdminData() }, [])

  function showMessage(message) {
    setNotice(message)
    window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setNotice(''), 3500)
  }

  function openEnvironmentForm(environment = null) {
    setEnvironmentFormError('')
    setEditingEnvironment(environment)
    setEnvironmentForm(environment ? {
      name: environment.name,
      owner: environment.owner,
      email: environment.email,
      plan: environment.plan,
      monthly: String(environment.monthly),
      features: { ...emptyEnvironmentForm.features, ...environment.features },
      gupshupAppId: environment.gupshupAppId || '',
      gupshupSource: environment.gupshupSource || '',
      gupshupAppName: environment.gupshupAppName || '',
      gupshupApiKey: '',
    } : { ...emptyEnvironmentForm, features: { ...emptyEnvironmentForm.features } })
    setShowEnvironmentForm(true)
  }

  async function saveEnvironmentForm(event) {
    event.preventDefault()
    setEnvironmentFormError('')
    const values = {
      name: environmentForm.name.trim(),
      owner: environmentForm.owner.trim(),
      email: environmentForm.email.trim(),
      plan: environmentForm.plan,
      monthly: Number(environmentForm.monthly),
      features: environmentForm.features,
      gupshupAppId: environmentForm.gupshupAppId.trim(),
      gupshupSource: environmentForm.gupshupSource.trim(),
      gupshupAppName: environmentForm.gupshupAppName.trim(),
      gupshupApiKey: environmentForm.gupshupApiKey,
    }
    try {
      const result = await saveEnvironment(values, editingEnvironment?.id)
      await reloadAdminData()
      if (result.temporaryPassword) {
        setTemporaryCredential({
          email: values.email,
          password: result.temporaryPassword,
          webhookUrl: `${window.location.origin}/webhooks/gupshup/${result.environment.webhookToken}`,
        })
      }
      showMessage(editingEnvironment ? 'Ambiente atualizado.' : 'Ambiente criado com isolamento de dados.')
      setShowEnvironmentForm(false)
      setEditingEnvironment(null)
    } catch (error) {
      setEnvironmentFormError(error.message)
    }
  }

  async function toggleEnvironmentBlock(environment) {
    try {
      await setEnvironmentBlocked(environment.id, !environment.blocked)
      await reloadAdminData()
      showMessage(`${environment.name} ${environment.blocked ? 'desbloqueado' : 'bloqueado'}.`)
    } catch (error) {
      showMessage(error.message)
    }
  }

  async function removeEnvironment(environment) {
    try {
      await deleteEnvironment(environment.id)
      setPendingAction(null)
      await reloadAdminData()
      showMessage(`Ambiente ${environment.name} e seus dados foram excluÃ­dos.`)
    } catch (error) {
      showMessage(error.message)
    }
  }

  async function saveUser(event) {
    event.preventDefault()
    try {
      const result = await createEnvironmentUser({
        ...userForm,
        role: userForm.role === 'Administradora' ? 'admin' : 'user',
      })
      await reloadAdminData()
      setShowUserForm(false)
      setUserForm((current) => ({ ...current, name: '', email: '' }))
      setTemporaryCredential({ email: userForm.email, password: result.temporaryPassword })
      showMessage('UsuÃ¡rio criado.')
    } catch (error) {
      showMessage(error.message)
    }
  }

  async function deleteUser(account) {
    try {
      await deleteEnvironmentUser(account)
      await reloadAdminData()
      setPendingAction(null)
      showMessage('UsuÃ¡rio excluÃ­do.')
    } catch (error) {
      showMessage(error.message)
    }
  }

  async function confirmPendingAction() {
    if (pendingAction?.type === 'delete-user') {
      await deleteUser(pendingAction.account)
      return
    }
    if (pendingAction?.type === 'reset') {
      if (Array.from(resetPassword).length < 6) {
        setResetPasswordError('A senha deve ter pelo menos 6 caracteres.')
        return
      }
      setResetPasswordError('')
      try {
        await resetEnvironmentUserPassword(pendingAction.account, resetPassword)
        await reloadAdminData()
        setResetPassword('')
        setPendingAction(null)
        showMessage('Senha redefinida e todas as sessÃµes do usuÃ¡rio foram encerradas.')
      } catch (error) {
        setResetPasswordError(error.message)
      }
      return
    }
    if (pendingAction?.type === 'impersonate') {
      try {
        await impersonateEnvironment(pendingAction.environment.id)
        await onOpenLab()
      } catch (error) {
        showMessage(error.message)
      } finally {
        setPendingAction(null)
      }
    }
  }

  async function openSelectedLab() {
    const environment = environments.find((item) => item.id === labEnvironmentId)
    if (!environment) {
      showMessage('Selecione um ambiente para abrir o Lab.')
      return
    }
    try {
      await impersonateEnvironment(environment.id)
      await onOpenLab()
    } catch (error) {
      showMessage(error.message)
    } finally {
      setShowLabConfirmation(false)
    }
  }

  async function publishAnnouncement(event) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    const title = String(form.get('announcement-title') || '').trim()
    const body = String(form.get('announcement-body') || '').trim()
    const environmentId = String(form.get('announcement-audience') || 'all')
    if (!title || !body) return
    try {
      const result = await publishAdminAnnouncement({ title, body, environmentId })
      await reloadAdminData()
      formElement.reset()
      showMessage(`Aviso enviado para ${result.recipients} ambiente(s).`)
    } catch (error) {
      showMessage(error.message)
    }
  }

  function renderEnvironmentRows(rows, { showActions = true } = {}) {
    if (!rows.length) return <div className="admin-empty">Nenhum ambiente encontrado.</div>
    return (
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead><tr><th>Ambiente</th><th>Plano</th><th>Mensalidade</th><th>Financeiro</th><th>Acesso</th>{showActions && <th>AÃ§Ãµes</th>}</tr></thead>
          <tbody>{rows.map((environment) => (
            <tr key={environment.id}>
              <td><span className="admin-tenant-cell"><span className="admin-tenant-avatar">{initials(environment.name)}</span><span><strong>{environment.name}</strong><small>{environment.owner}</small></span></span></td>
              <td>{environment.plan}</td>
              <td>{currency.format(environment.monthly)}</td>
              <td><StatusBadge>{environment.billing}</StatusBadge></td>
              <td><StatusBadge>{environment.blocked ? 'Bloqueado' : 'Ativo'}</StatusBadge></td>
              {showActions && <td><ActionMenu label={environment.name} options={[
                { label: 'Visualizar informaÃ§Ãµes', onClick: () => setViewingEnvironment(environment) },
                { label: 'Gerar Webhook', onClick: () => { setWebhookEnvironment(environment); setWebhookCopied(false) } },
                { label: 'Personificar', onClick: () => setPendingAction({ type: 'impersonate', environment }) },
                { label: environment.blocked ? 'Desbloquear' : 'Bloquear', onClick: () => toggleEnvironmentBlock(environment) },
                { label: 'Editar', onClick: () => openEnvironmentForm(environment) },
                { label: 'Excluir ambiente', danger: true, onClick: () => setPendingAction({ type: 'delete-environment', environment }) },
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
          <span>HaleChat<small>ADMINISTRAÃ‡ÃƒO</small></span>
        </a>
        <p className="admin-nav-label">PAINEL DO SISTEMA</p>
        <nav className="admin-navigation" aria-label="NavegaÃ§Ã£o administrativa">
          {navigation.map((item) => (
            <button type="button" key={item.id} title={item.label} aria-label={item.label} className={`${section === item.id ? 'selected' : ''} ${item.id === 'lab' ? 'admin-lab-item' : ''}`} onClick={() => item.id === 'lab' ? setShowLabConfirmation(true) : setSection(item.id)}>
              <Icon name={item.icon} size={18} /><span>{item.label}</span>
              {item.id === 'environments'}
            </button>
          ))}
        </nav>
        <div className="admin-sidebar-bottom">
          <div className="admin-account"><span>{initials(user.name) || 'SA'}</span><div><strong>{user.name}</strong><small>{user.email}</small></div></div>
          <button type="button" className="admin-logout" aria-label="Sair do painel" onClick={onLogout}><Icon name="login" size={17} />Sair do painel</button>
        </div>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <div className="admin-breadcrumb"><span>AdministraÃ§Ã£o</span><Icon name="chevron" size={14} /><strong>{activeSection.label}</strong></div>
          <div className="admin-topbar-actions">
            <span className="admin-preview-badge"><i /> Dados persistentes</span>
            <button type="button" className="admin-icon-button" aria-label={theme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'} onClick={onToggleTheme}><Icon name={theme === 'dark' ? 'sun' : 'moon'} size={18} /></button>
            <span className="admin-user-avatar">{initials(user.name) || 'SA'}</span>
          </div>
        </header>

        <div className="admin-content" key={section}>
          {loading && <div role="status" className="admin-empty">Carregando ambientes e usuÃ¡rios...</div>}
          {loadError && <div role="alert" className="admin-preview-notice"><Icon name="alert" size={17} /><span>{loadError}</span><button type="button" className="admin-text-button" onClick={reloadAdminData}>Tentar novamente</button></div>}

          <div className="admin-page-heading">
            <div><p className="admin-eyebrow">HaleChat</p><h1>{section === 'overview' ? 'VisÃ£o geral' : activeSection.label}</h1><p>{section === 'overview' ? 'Acompanhe os ambientes e a operaÃ§Ã£o da plataforma.' : `Gerencie ${activeSection.label.toLocaleLowerCase('pt-BR')} da plataforma.`}</p></div>
            {section === 'environments' && <button type="button" className="admin-primary-button" onClick={() => openEnvironmentForm()}><Icon name="plus" size={17} /> Criar ambiente</button>}
          </div>

          {notice && <div role="status" className="admin-toast">{notice}</div>}

            {section === 'overview' && (
            <>
              <div className="admin-metrics">
                <MetricCard label="Ambientes" value={environmentCount} note="Cadastrados" icon="building" tone="blue" />
                <MetricCard label="Receita recorrente mensal" value={currency.format(currentRevenue)} note="Ambientes nÃ£o bloqueados" icon="layers" tone="green" />
                <MetricCard label="Receita projetada anual" value={currency.format(currentRevenue * 12)} note="ProjeÃ§Ã£o baseada na mensalidade" icon="calendar" tone="violet" />
                <MetricCard label="Mensalidades pendentes" value={pendingCount} note="Requerem acompanhamento" icon="alert" tone="orange" />
              </div>
              <div className="admin-overview-grid">
                <section className="admin-card admin-revenue-card">
                  <div className="admin-card-heading"><div><h2>Faturamento</h2><p>Receita recorrente mensal estimada</p></div><span className="admin-period-select">Ãšltimos 6 meses <Icon name="down" size={14} /></span></div>
                  <div className="admin-chart-summary"><strong>{currency.format(currentRevenue)}</strong><span>MRR atual</span></div>
                  <div className="admin-empty">O histÃ³rico de faturamento serÃ¡ exibido quando houver cobranÃ§as registradas.</div>
                </section>
                <section className="admin-card admin-health-card">
                  <div className="admin-card-heading"><div><h2>SaÃºde dos ambientes</h2><p>Status financeiro dos ambientes</p></div><Icon name="more" size={20} /></div>
                  <div className="admin-health-total"><strong>{environmentCount}</strong><span>ambientes no total</span></div>
                  <div className="admin-health-line"><span><i className="dot-green" />Em dia</span><strong>{environments.filter((item) => item.billing === 'Em dia').length}</strong></div>
                  <div className="admin-health-line"><span><i className="dot-orange" />Pendentes</span><strong>{pendingCount}</strong></div>
                  <div className="admin-health-line"><span><i className="dot-red" />Bloqueados</span><strong>{environments.filter((item) => item.blocked).length}</strong></div>
                </section>
                <section className="admin-card admin-recent-card">
                  <div className="admin-card-heading"><div><h2>Ambientes recentes</h2><p>Acesso rÃ¡pido Ã  gestÃ£o</p></div><button type="button" className="admin-text-button" onClick={() => setSection('environments')}>Ver todos <Icon name="chevron" size={14} /></button></div>
                  {environments.slice(0, 4).map((environment) => (
                    <div className="admin-recent-row" key={environment.id}><span className="admin-tenant-avatar">{initials(environment.name)}</span><div><strong>{environment.name}</strong><small>{environment.plan} Â· {currency.format(environment.monthly)}/mÃªs</small></div><StatusBadge>{environment.billing}</StatusBadge></div>
                  ))}
                </section>
              </div>
            </>
            )}

            {section === 'environments' && (
            <section className="admin-card admin-directory-card">
              <div className="admin-card-heading"><div><h2>Todos os ambientes</h2><p>{environmentCount} ambientes cadastrados</p></div><label className="admin-search"><Icon name="search" size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar ambiente..." /></label></div>
              {renderEnvironmentRows(filteredEnvironments)}
            </section>
            )}

            {section === 'users' && (
            <section className="admin-card admin-directory-card">
              <div className="admin-card-heading">
                <div><h2>UsuÃ¡rios dos ambientes</h2><p>{users.length} usuÃ¡rios cadastrados</p></div>
                <div className="admin-directory-actions">
                  <label className="admin-search"><Icon name="search" size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar usuÃ¡rio ou ambiente..." /></label>
                  <button type="button" className="admin-primary-button" onClick={() => setShowUserForm(true)}><Icon name="plus" size={16} /> Criar usuÃ¡rio</button>
                </div>
              </div>
              <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>UsuÃ¡rio</th><th>Ambiente</th><th>Perfil</th><th>Acesso</th><th>AÃ§Ãµes</th></tr></thead><tbody>
                {users.filter((account) => `${account.name} ${account.email} ${account.environment}`.toLocaleLowerCase('pt-BR').includes(search.trim().toLocaleLowerCase('pt-BR'))).map((account) => {
                  return <tr key={account.id}><td><span className="admin-tenant-cell"><span className="admin-user-avatar admin-small-avatar">{initials(account.name)}</span><span><strong>{account.name}</strong><small>{account.email}</small></span></span></td><td>{account.environment}</td><td>{account.role}</td><td><StatusBadge>{account.blocked ? 'Bloqueado' : 'Ativo'}</StatusBadge></td><td><ActionMenu label={account.name} options={[
                    { label: 'Redefinir senha', onClick: () => { setResetPassword(''); setResetPasswordError(''); setPendingAction({ type: 'reset', account }) } },
                    { label: 'Excluir', danger: true, onClick: () => setPendingAction({ type: 'delete-user', account }) },
                  ]} /></td></tr>
                })}
              </tbody></table></div>
              {!users.filter((account) => `${account.name} ${account.email} ${account.environment}`.toLocaleLowerCase('pt-BR').includes(search.trim().toLocaleLowerCase('pt-BR'))).length && <div className="admin-empty">Nenhum usuÃ¡rio encontrado.</div>}
            </section>
            )}

            {section === 'finance' && (
            <>
              <div className="admin-metrics">
                <MetricCard label="Receita mensal estimada" value={currency.format(currentRevenue)} note="Ambientes ativos" icon="layers" tone="blue" />
                <MetricCard label="ProjeÃ§Ã£o anual" value={currency.format(currentRevenue * 12)} note="Com base no MRR atual" icon="calendar" tone="green" />
                <MetricCard label="Em dia" value={environments.filter((item) => item.billing === 'Em dia').length} note="Ambientes adimplentes" icon="check" tone="violet" />
                <MetricCard label="Pendentes" value={pendingCount} note="Mensalidades em aberto" icon="alert" tone="orange" />
              </div>
              <section className="admin-card admin-directory-card"><div className="admin-card-heading"><div><h2>Acompanhamento de mensalidades</h2><p>Status financeiro cadastrado para cada ambiente</p></div></div>{renderEnvironmentRows(environments.filter((item) => item.billing === 'Pendente'), { showActions: false })}</section>
            </>
            )}

            {section === 'announcements' && (
            <div className="admin-announcements-grid">
              <section className="admin-card admin-compose-card"><div className="admin-card-heading"><div><h2>Novo aviso</h2><p>Prepare uma comunicaÃ§Ã£o para os ambientes.</p></div></div>
                <form className="admin-form" onSubmit={publishAnnouncement}>
                  <label>TÃ­tulo<input name="announcement-title" required maxLength="100" placeholder="Ex.: Novidade na plataforma" /></label>
                  <label>Mensagem<textarea name="announcement-body" rows="5" required placeholder="Escreva os detalhes do aviso..." /></label>
                  <label>DestinatÃ¡rios<select name="announcement-audience"><option value="all">Todos os ambientes</option>{environments.map((environment) => <option key={environment.id} value={environment.id}>{environment.name}</option>)}</select></label>
                  <button type="submit" className="admin-primary-button"><Icon name="send" size={16} /> Preparar aviso</button>
                </form>
              </section>
              <section className="admin-card admin-announcement-list"><div className="admin-card-heading"><div><h2>Avisos recentes</h2><p>{announcements.length} itens na prÃ©via</p></div></div>
                {announcements.map((item, index) => <article className="admin-announcement-row" key={`${item.title}-${index}`}><span className="admin-announcement-icon"><Icon name="message" size={18} /></span><div><strong>{item.title}</strong><small>{item.audience} Â· {item.date}</small></div><StatusBadge>{item.status === 'Publicado' ? 'Ativo' : 'Rascunho'}</StatusBadge></article>)}
              </section>
            </div>
            )}
        </div>
      </main>

      {showEnvironmentForm && <div className="admin-modal-backdrop" role="presentation"><section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="environment-form-title">
        <button type="button" className="admin-modal-close" aria-label="Fechar" onClick={() => { setShowEnvironmentForm(false); setEditingEnvironment(null) }}>Ã—</button><span className="admin-modal-icon"><Icon name="building" size={20} /></span>
        <h2 id="environment-form-title">{editingEnvironment ? 'Editar ambiente' : 'Criar ambiente'}</h2><p>Configure os dados e mÃ³dulos disponÃ­veis neste ambiente.</p>
        <form className="admin-form" onSubmit={saveEnvironmentForm}>
          {environmentFormError && <p className="admin-form-error" role="alert">{environmentFormError}</p>}
          <label>Nome do ambiente<input required maxLength="100" value={environmentForm.name} onChange={(event) => setEnvironmentForm((current) => ({ ...current, name: event.target.value }))} placeholder="Ex.: Empresa Exemplo" /></label>
          <label>ResponsÃ¡vel<input required maxLength="100" value={environmentForm.owner} onChange={(event) => setEnvironmentForm((current) => ({ ...current, owner: event.target.value }))} placeholder="Nome do responsÃ¡vel" /></label>
          <label>E-mail de acesso<input required type="email" value={environmentForm.email} onChange={(event) => setEnvironmentForm((current) => ({ ...current, email: event.target.value }))} placeholder="nome@empresa.com.br" /></label>
          <div className="admin-form-row"><label>Plano<select value={environmentForm.plan} onChange={(event) => setEnvironmentForm((current) => ({ ...current, plan: event.target.value }))}><option>Essencial</option><option>Pro</option><option>Business</option></select></label><label>Mensalidade (R$)<input required type="number" min="0" step="0.01" value={environmentForm.monthly} onChange={(event) => setEnvironmentForm((current) => ({ ...current, monthly: event.target.value }))} /></label></div>
          <fieldset className="admin-module-fieldset"><legend>MÃ³dulos liberados</legend>{featureNames.map((feature) => <label key={feature}><input type="checkbox" checked={Boolean(environmentForm.features[feature])} onChange={(event) => setEnvironmentForm((current) => ({ ...current, features: { ...current.features, [feature]: event.target.checked } }))} />{feature}</label>)}</fieldset>
          <fieldset className="admin-module-fieldset"><legend>IntegraÃ§Ã£o Gupshup</legend>
            <label>GUPSHUP_SOURCE<input value={environmentForm.gupshupSource} onChange={(event) => setEnvironmentForm((current) => ({ ...current, gupshupSource: event.target.value }))} autoComplete="off" /></label>
            <label>GUPSHUP_APP_NAME<input value={environmentForm.gupshupAppName} onChange={(event) => setEnvironmentForm((current) => ({ ...current, gupshupAppName: event.target.value }))} autoComplete="off" /></label>
            <label>GUPSHUP_API_KEY<input type="password" value={environmentForm.gupshupApiKey} onChange={(event) => setEnvironmentForm((current) => ({ ...current, gupshupApiKey: event.target.value }))} autoComplete="new-password" placeholder={editingEnvironment?.hasGupshupApiKey ? 'JÃ¡ configurada; preencha para substituir' : ''} /></label>
            <label>GUPSHUP_APP_ID<input value={environmentForm.gupshupAppId} onChange={(event) => setEnvironmentForm((current) => ({ ...current, gupshupAppId: event.target.value }))} autoComplete="off" /></label>
          </fieldset>
          <div className="admin-modal-actions"><button type="button" className="admin-secondary-button" onClick={() => { setShowEnvironmentForm(false); setEditingEnvironment(null) }}>Cancelar</button><button type="submit" className="admin-primary-button">{editingEnvironment ? 'Salvar alteraÃ§Ãµes' : 'Criar ambiente'}</button></div>
        </form>
      </section></div>}

      {showLabConfirmation && <div className="admin-modal-backdrop" role="presentation"><section className="admin-modal admin-lab-modal" role="dialog" aria-modal="true" aria-labelledby="admin-lab-title">
        <button type="button" className="admin-modal-close" aria-label="Fechar" onClick={() => setShowLabConfirmation(false)}>Ã—</button>
        <span className="admin-modal-icon"><Icon name="flask" size={20} /></span>
        <h2 id="admin-lab-title">Acessar o Lab em produÃ§Ã£o?</h2>
        <p>VocÃª abrirÃ¡ a plataforma padrÃ£o com sua sessÃ£o de suporte. As alteraÃ§Ãµes realizadas lÃ¡ poderÃ£o afetar dados reais.</p>
        <div className="admin-production-warning"><Icon name="alert" size={17} /><span>O Lab nÃ£o Ã© um ambiente isolado de testes.</span></div>
        <div className="admin-modal-actions">
          <button type="button" className="admin-secondary-button" onClick={() => setShowLabConfirmation(false)}>Cancelar</button>
          <button type="button" className="admin-primary-button" onClick={() => { setShowLabConfirmation(false); onOpenLab() }}>Acessar Lab</button>
        </div>
      </section></div>}

      {viewingEnvironment && <div className="admin-modal-backdrop" role="presentation"><section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="environment-details-title">
        <button type="button" className="admin-modal-close" aria-label="Fechar" onClick={() => setViewingEnvironment(null)}>Ã—</button>
        <span className="admin-modal-icon"><Icon name="building" size={20} /></span>
        <h2 id="environment-details-title">InformaÃ§Ãµes do ambiente</h2>
        <p>{viewingEnvironment.name}</p>
        <dl className="admin-environment-details">
          <div><dt>ResponsÃ¡vel</dt><dd>{viewingEnvironment.owner}</dd></div>
          <div><dt>E-mail</dt><dd>{viewingEnvironment.email}</dd></div>
          <div><dt>Plano e mensalidade</dt><dd>{viewingEnvironment.plan} Â· {currency.format(viewingEnvironment.monthly)}/mÃªs</dd></div>
          <div><dt>Status</dt><dd>{viewingEnvironment.blocked ? 'Bloqueado' : 'Ativo'} Â· cobranÃ§a {viewingEnvironment.billing.toLowerCase()}</dd></div>
          <div><dt>UsuÃ¡rios</dt><dd>{viewingEnvironment.userCount}</dd></div>
          <div><dt>MÃ³dulos</dt><dd>{featureNames.filter((feature) => viewingEnvironment.features?.[feature]).join(', ') || 'Nenhum'}</dd></div>
          <div><dt>GUPSHUP_SOURCE</dt><dd>{viewingEnvironment.gupshupSource || 'NÃ£o configurado'}</dd></div>
          <div><dt>GUPSHUP_APP_NAME</dt><dd>{viewingEnvironment.gupshupAppName || 'NÃ£o configurado'}</dd></div>
          <div><dt>GUPSHUP_APP_ID</dt><dd>{viewingEnvironment.gupshupAppId || 'NÃ£o configurado'}</dd></div>
          <div><dt>GUPSHUP_API_KEY</dt><dd>{viewingEnvironment.hasGupshupApiKey ? 'Configurada' : 'NÃ£o configurada'}</dd></div>
          <div className="admin-details-wide"><dt>Webhook</dt><dd>{`${window.location.origin}/webhooks/gupshup/${viewingEnvironment.webhookToken}`}</dd></div>
        </dl>
        <div className="admin-modal-actions"><button type="button" className="admin-primary-button" onClick={() => setViewingEnvironment(null)}>Fechar</button></div>
      </section></div>}

      {webhookEnvironment && <div className="admin-modal-backdrop" role="presentation"><section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="environment-webhook-title">
        <button type="button" className="admin-modal-close" aria-label="Fechar" onClick={() => setWebhookEnvironment(null)}>Ã—</button>
        <span className="admin-modal-icon"><Icon name="file" size={20} /></span>
        <h2 id="environment-webhook-title">Webhook da Gupshup</h2>
        <p>Configure este endereÃ§o como webhook de mensagens recebidas no app Gupshup de <strong>{webhookEnvironment.name}</strong>.</p>
        <label className="admin-webhook-field">URL do webhook<input readOnly value={`${window.location.origin}/webhooks/gupshup/${webhookEnvironment.webhookToken}`} onFocus={(event) => event.currentTarget.select()} /></label>
        <div className="admin-modal-actions">
          <button type="button" className="admin-secondary-button" onClick={() => setWebhookEnvironment(null)}>Fechar</button>
          <button type="button" className="admin-primary-button" onClick={async () => {
            const url = `${window.location.origin}/webhooks/gupshup/${webhookEnvironment.webhookToken}`
            try {
              await navigator.clipboard.writeText(url)
              setWebhookCopied(true)
            } catch {
              showMessage('NÃ£o foi possÃ­vel copiar automaticamente. Selecione e copie o endereÃ§o acima.')
            }
          }}>{webhookCopied ? 'Copiado' : 'Copiar link'}</button>
        </div>
      </section></div>}

      {showUserForm && <div className="admin-modal-backdrop" role="presentation"><section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="create-user-title">
        <button type="button" className="admin-modal-close" aria-label="Fechar" onClick={() => setShowUserForm(false)}>Ã—</button><span className="admin-modal-icon"><Icon name="users" size={20} /></span>
        <h2 id="create-user-title">Criar usuÃ¡rio</h2><p>Adicione um usuÃ¡rio a um dos ambientes na prÃ©via.</p>
        <form className="admin-form" onSubmit={saveUser}>
          <label>Ambiente<select required value={userForm.environmentId} onChange={(event) => setUserForm((current) => ({ ...current, environmentId: event.target.value }))}>{environments.map((environment) => <option key={environment.id} value={environment.id}>{environment.name}</option>)}</select></label>
          <label>Nome<input required maxLength="100" value={userForm.name} onChange={(event) => setUserForm((current) => ({ ...current, name: event.target.value }))} placeholder="Nome completo" /></label>
          <label>E-mail<input required type="email" value={userForm.email} onChange={(event) => setUserForm((current) => ({ ...current, email: event.target.value }))} placeholder="nome@empresa.com.br" /></label>
          <label>Perfil<select value={userForm.role} onChange={(event) => setUserForm((current) => ({ ...current, role: event.target.value }))}><option>Operador</option><option>Administradora</option></select></label>
          <div className="admin-modal-actions"><button type="button" className="admin-secondary-button" onClick={() => setShowUserForm(false)}>Cancelar</button><button type="submit" className="admin-primary-button">Adicionar Ã  prÃ©via</button></div>
        </form>
      </section></div>}

      {pendingAction && <div className="admin-modal-backdrop" role="presentation"><section className="admin-modal admin-action-modal" role="dialog" aria-modal="true" aria-labelledby="admin-action-title">
        <button type="button" className="admin-modal-close" aria-label="Fechar" onClick={() => setPendingAction(null)}>×</button><span className="admin-modal-icon"><Icon name={pendingAction.type === 'reset' ? 'settings' : 'users'} size={20} /></span>
        <h2 id="admin-action-title">{pendingAction.type === 'reset' ? 'Redefinir senha' : pendingAction.type === 'delete-user' ? 'Excluir usuário' : pendingAction.type === 'delete-environment' ? 'Excluir ambiente' : 'Personificar ambiente'}</h2>
        <p>{pendingAction.type === 'reset' || pendingAction.type === 'delete-user' ? `Usuário: ${pendingAction.account.name} (${pendingAction.account.email}).` : `Ambiente: ${pendingAction.environment.name}.`}</p>
        {pendingAction.type === 'reset' ? <label className="admin-reset-password-field">Nova senha<input type="password" autoFocus required minLength={6} maxLength={72} autoComplete="new-password" value={resetPassword} onChange={(event) => { setResetPassword(event.target.value); setResetPasswordError('') }} placeholder="Mínimo de 6 caracteres" /></label> : <div className="admin-action-disclaimer">{pendingAction.type === 'delete-user' ? 'O usuário será removido deste ambiente e as sessões dele serão encerradas.' : pendingAction.type === 'delete-environment' ? 'Esta ação é permanente. O ambiente, todos os usuários, sessões e dados cadastrados nele serão removidos.' : 'Você abrirá o Lab com os dados e módulos deste ambiente. As alterações feitas no Lab serão aplicadas ao ambiente selecionado.'}</div>}
        {resetPasswordError && pendingAction.type === 'reset' && <p className="admin-form-error" role="alert">{resetPasswordError}</p>}
        <div className="admin-modal-actions"><button type="button" className="admin-secondary-button" onClick={() => setPendingAction(null)}>Cancelar</button>{pendingAction.type === 'delete-user' ? <button type="button" className="admin-primary-button admin-danger-button" onClick={() => deleteUser(pendingAction.account)}>Excluir usuário</button> : pendingAction.type === 'delete-environment' ? <button type="button" className="admin-primary-button admin-danger-button" onClick={() => removeEnvironment(pendingAction.environment)}>Excluir ambiente</button> : <button type="button" className="admin-primary-button" onClick={confirmPendingAction}>{pendingAction.type === 'reset' ? 'Redefinir senha' : 'Personificar ambiente'}</button>}</div>
      </section></div>}
    </div>
  )
}
