import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Icon from './Icon.jsx'
import UserProfileModal from './UserProfileModal.jsx'
import {
  createEnvironmentUser,
  deleteAdminAnnouncement,
  deleteEnvironment,
  deleteEnvironmentUser,
  fetchAdminData,
  impersonateEnvironment,
  publishAdminAnnouncement,
  rotateEnvironmentWebhook,
  resetEnvironmentUserPassword,
  saveEnvironment,
  setAdminAnnouncementActive,
  setEnvironmentBlocked,
} from '../services/admin.js'
import './AdminPanel.css'

const navigation = [
  { id: 'overview', label: 'Visão geral', icon: 'grid' },
  { id: 'environments', label: 'Ambientes', icon: 'building' },
  { id: 'users', label: 'Usuários', icon: 'users' },
  { id: 'finance', label: 'Financeiro', icon: 'layers' },
  { id: 'announcements', label: 'Avisos e novidades', icon: 'message' },
  { id: 'lab', label: 'Lab', icon: 'flask' },
  { id: 'settings', label: 'Configurações', icon: 'settings' },
]
const adminSectionPaths = {
  overview: '/admin/visao-geral',
  environments: '/admin/ambientes',
  users: '/admin/usuarios',
  finance: '/admin/financeiro',
  announcements: '/admin/avisos',
  settings: '/admin/configuracoes',
}
const adminPathSections = Object.fromEntries(Object.entries(adminSectionPaths).map(([section, path]) => [path, section]))
const adminHomeOptions = navigation.filter((item) => adminSectionPaths[item.id])

function getSavedAdminHome() {
  try {
    const saved = window.localStorage.getItem('megazap-admin-home')
    return adminSectionPaths[saved] ? saved : 'overview'
  } catch {
    return 'overview'
  }
}

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const featureNames = ['Atendimento', 'CRM', 'Agenda', 'Rotina', 'Tickets']
const featureDetails = {
  Atendimento: { icon: 'inbox', description: 'Conversas, filas e atendimento via WhatsApp.' },
  CRM: { icon: 'layers', description: 'Contatos, empresas e oportunidades.' },
  Agenda: { icon: 'calendar', description: 'Agendamentos, serviços e equipe.' },
  Rotina: { icon: 'grid', description: 'Tarefas e atividades organizadas.' },
  Tickets: { icon: 'ticket', description: 'Solicitações e acompanhamento de suporte.' },
}
const emptyEnvironmentForm = {
  name: '',
  owner: '',
  email: '',
  personType: 'PF',
  documentNumber: '',
  plan: 'Essencial',
  monthly: '399',
  features: { Atendimento: true, CRM: false, Agenda: false, Rotina: false, Tickets: false },
  addresses: [],
  contacts: [],
  gupshupAppId: '',
  gupshupSource: '',
  gupshupAppName: '',
  gupshupApiKey: '',
}

function initials(name = '') {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
}

function formatDocument(value, personType) {
  const digits = String(value || '').replace(/\D/g, '').slice(0, personType === 'PJ' ? 14 : 11)
  if (personType === 'PJ') return [digits.slice(0, 2), digits.slice(2, 5), digits.slice(5, 8)].filter(Boolean).join('.') + (digits.length > 8 ? `/${digits.slice(8, 12)}` : '') + (digits.length > 12 ? `-${digits.slice(12, 14)}` : '')
  return [digits.slice(0, 3), digits.slice(3, 6), digits.slice(6, 9)].filter(Boolean).join('.') + (digits.length > 9 ? `-${digits.slice(9, 11)}` : '')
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

function AnnouncementEditorModal({ open, value, onChange, onClose, theme }) {
  const editorRef = useRef(null)

  useEffect(() => {
    if (open && editorRef.current) editorRef.current.innerHTML = value || ''
  }, [open])

  if (!open) return null

  function command(name, value = null) {
    const editor = editorRef.current
    if (!editor) return
    editor.focus()
    if (name === 'createLink' || name === 'insertImage') {
      const promptText = name === 'createLink' ? 'Cole o endereço do link:' : 'Cole o endereço HTTPS da imagem:'
      const url = window.prompt(promptText)
      if (!url) return
      document.execCommand(name, false, url.trim())
    } else if (name === 'insertTable') {
      document.execCommand('insertHTML', false, '<table><tbody><tr><td>Coluna 1</td><td>Coluna 2</td></tr><tr><td>Conteúdo</td><td>Conteúdo</td></tr></tbody></table>')
    } else if (name === 'insertSpecialCharacter') {
      const character = window.prompt('Digite o caractere especial que deseja inserir:')
      if (character) document.execCommand('insertText', false, character)
    } else {
      document.execCommand(name, false, value)
    }
    onChange(editor.innerHTML)
  }

  const toolbarButton = (label, text, name, value = null) => (
    <button type="button" aria-label={label} title={label} onMouseDown={(event) => event.preventDefault()} onClick={() => command(name, value)}>{text}</button>
  )

  return createPortal(<div className="admin-editor-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className="admin-editor-modal" data-theme={theme} role="dialog" aria-modal="true" aria-labelledby="announcement-editor-title">
      <header><h2 id="announcement-editor-title">Conteúdo do comunicado</h2><button type="button" aria-label="Fechar editor" onClick={onClose}>×</button></header>
      <div className="admin-editor-toolbar" role="toolbar" aria-label="Ferramentas de formatação">
        <select aria-label="Estilo do parágrafo" defaultValue="h1" onChange={(event) => command('formatBlock', event.target.value)}>
          <option value="h1">Título 1</option><option value="h2">Título 2</option><option value="h3">Título 3</option><option value="p">Parágrafo</option>
        </select>
        <span className="admin-editor-separator" />
        {toolbarButton('Negrito', <strong>B</strong>, 'bold')}
        {toolbarButton('Itálico', <em>I</em>, 'italic')}
        {toolbarButton('Inserir link', '↗', 'createLink')}
        {toolbarButton('Lista com marcadores', '☷', 'insertUnorderedList')}
        {toolbarButton('Lista numerada', '1.', 'insertOrderedList')}
        <span className="admin-editor-separator" />
        {toolbarButton('Caractere especial', 'Ω', 'insertSpecialCharacter')}
        {toolbarButton('Linha horizontal', '—', 'insertHorizontalRule')}
        {toolbarButton('Riscado', 'S̶', 'strikeThrough')}
        {toolbarButton('Sublinhado', <u>U</u>, 'underline')}
        {toolbarButton('Limpar formatação', 'Tx', 'removeFormat')}
        <span className="admin-editor-separator" />
        {toolbarButton('Alinhar à esquerda', '≡', 'justifyLeft')}
        {toolbarButton('Centralizar', '☰', 'justifyCenter')}
        {toolbarButton('Alinhar à direita', '≡', 'justifyRight')}
        {toolbarButton('Diminuir recuo', '⇤', 'outdent')}
        {toolbarButton('Aumentar recuo', '⇥', 'indent')}
        <span className="admin-editor-separator" />
        {toolbarButton('Inserir imagem', '▧', 'insertImage')}
        {toolbarButton('Citação', '❝', 'formatBlock', 'blockquote')}
        {toolbarButton('Inserir tabela', '▦', 'insertTable')}
        <span className="admin-editor-separator" />
        {toolbarButton('Desfazer', '↶', 'undo')}
        {toolbarButton('Refazer', '↷', 'redo')}
      </div>
      <div className="admin-editor-content" ref={editorRef} contentEditable role="textbox" aria-multiline="true" aria-label="Conteúdo do comunicado" data-placeholder="Escreva o conteúdo do comunicado..." onInput={(event) => onChange(event.currentTarget.innerHTML)} />
    </section>
  </div>, document.body)
}

function ActionMenu({ label, options, theme }) {
  const [open, setOpen] = useState(false)
  const [menuPosition, setMenuPosition] = useState(null)
  const menuRef = useRef(null)
  const popoverRef = useRef(null)

  useEffect(() => {
    function closeOnOutsideClick(event) {
      if (!menuRef.current?.contains(event.target) && !popoverRef.current?.contains(event.target)) setOpen(false)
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
        const viewportWidth = document.documentElement.clientWidth
        const viewportHeight = document.documentElement.clientHeight
        const menuWidth = 190
        const menuHeight = options.length * 36 + 12
        const left = Math.max(8, Math.min(bounds.right - menuWidth, viewportWidth - menuWidth - 8))
        const roomBelow = viewportHeight - bounds.bottom - 8
        const top = roomBelow >= menuHeight
          ? bounds.bottom + 4
          : Math.max(8, bounds.top - menuHeight - 4)
        setMenuPosition({ top, left, width: menuWidth })
        setOpen(true)
      }}>
        <Icon name="settings" size={17} />
      </button>
      {open && createPortal(<div className="admin-action-popover" data-theme={theme} ref={popoverRef} style={menuPosition} role="menu" aria-label={`Opções de ${label}`}>
        {options.map((option) => (
          <button type="button" role="menuitem" key={option.label} className={option.danger ? 'danger' : ''} onClick={() => { setOpen(false); option.onClick() }}>
            {option.label}
          </button>
        ))}
      </div>, document.body)}
    </div>
  )
}

export default function AdminPanel({ user, theme, onToggleTheme, onLogout, onOpenLab }) {
  const [section, setSection] = useState(() => {
    const path = window.location.pathname.replace(/\/+$/, '')
    return adminPathSections[path] || (path === '/admin' ? getSavedAdminHome() : 'overview')
  })
  const [adminHomeSection, setAdminHomeSection] = useState(getSavedAdminHome)
  const [environments, setEnvironments] = useState([])
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [search, setSearch] = useState('')
  const [profileOpen, setProfileOpen] = useState(false)
  const [showEnvironmentForm, setShowEnvironmentForm] = useState(false)
  const [showLabConfirmation, setShowLabConfirmation] = useState(false)
  const [editingEnvironment, setEditingEnvironment] = useState(null)
  const [environmentFormTab, setEnvironmentFormTab] = useState('client')
  const [viewingEnvironment, setViewingEnvironment] = useState(null)
  const [viewingEnvironmentTab, setViewingEnvironmentTab] = useState('client')
  const [webhookEnvironment, setWebhookEnvironment] = useState(null)
  const [webhookCopied, setWebhookCopied] = useState(false)
  const [confirmWebhookUpdate, setConfirmWebhookUpdate] = useState(false)
  const [webhookUpdating, setWebhookUpdating] = useState(false)
  const [webhookUpdateError, setWebhookUpdateError] = useState('')
  const [showUserForm, setShowUserForm] = useState(false)
  const [userForm, setUserForm] = useState({ environmentId: '', name: '', email: '', role: 'Operador' })
  const [pendingAction, setPendingAction] = useState(null)
  const [resetPassword, setResetPassword] = useState('')
  const [resetPasswordError, setResetPasswordError] = useState('')
  const [temporaryCredential, setTemporaryCredential] = useState(null)
  const [labEnvironmentId, setLabEnvironmentId] = useState('')
  const [notice, setNotice] = useState('')
  const [announcements, setAnnouncements] = useState([])
  const [announcementBody, setAnnouncementBody] = useState('')
  const [announcementTitle, setAnnouncementTitle] = useState('')
  const [announcementEnvironmentId, setAnnouncementEnvironmentId] = useState('all')
  const [editingAnnouncement, setEditingAnnouncement] = useState(null)
  const [showAnnouncementEditor, setShowAnnouncementEditor] = useState(false)
  const [announcementError, setAnnouncementError] = useState('')
  const [environmentForm, setEnvironmentForm] = useState(emptyEnvironmentForm)
  const [environmentFormError, setEnvironmentFormError] = useState('')
  const noticeTimer = useRef(null)

  const activeSection = navigation.find((item) => item.id === section) || navigation[0]

  function navigateAdminSection(nextSection) {
    const path = adminSectionPaths[nextSection]
    if (!path || nextSection === section) return
    window.history.pushState(null, '', path)
    setSection(nextSection)
  }

  useEffect(() => {
    const currentPath = window.location.pathname.replace(/\/+$/, '')
    if (currentPath === '/admin' || !adminPathSections[currentPath]) {
      window.history.replaceState(null, '', adminSectionPaths[section])
    } else {
      setSection(adminPathSections[currentPath])
    }
    function syncAdminSection() {
      const path = window.location.pathname.replace(/\/+$/, '')
      const nextSection = adminPathSections[path]
      if (nextSection) setSection(nextSection)
    }
    window.addEventListener('popstate', syncAdminSection)
    return () => window.removeEventListener('popstate', syncAdminSection)
  }, [])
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

  function clearMessage() {
    setNotice('')
    window.clearTimeout(noticeTimer.current)
  }

  function openEnvironmentForm(environment = null) {
    setEnvironmentFormError('')
    setEditingEnvironment(environment)
    setEnvironmentFormTab('client')
    setEnvironmentForm(environment ? {
      name: environment.name,
      owner: environment.owner,
      email: environment.email,
      personType: environment.personType || 'PF',
      documentNumber: environment.documentNumber || '',
      plan: environment.plan,
      monthly: String(environment.monthly),
      features: { ...emptyEnvironmentForm.features, ...environment.features },
      addresses: Array.isArray(environment.addresses) ? environment.addresses : [],
      contacts: Array.isArray(environment.contacts) ? environment.contacts.map((contact) => ({ ...contact, phones: Array.isArray(contact.phones) ? contact.phones : contact.phone ? [contact.phone] : [] })) : [],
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
      personType: environmentForm.personType,
      documentNumber: environmentForm.documentNumber,
      plan: environmentForm.plan,
      monthly: Number(environmentForm.monthly),
      features: environmentForm.features,
      addresses: environmentForm.addresses,
      contacts: environmentForm.contacts,
      gupshupAppId: environmentForm.gupshupAppId.trim(),
      gupshupSource: environmentForm.gupshupSource.trim(),
      gupshupAppName: environmentForm.gupshupAppName.trim(),
      gupshupApiKey: environmentForm.gupshupApiKey,
    }
    try {
      const result = await saveEnvironment(values, editingEnvironment?.id)
      await reloadAdminData()
      if (editingEnvironment) clearMessage()
      if (result.temporaryPassword) {
        setTemporaryCredential({
          email: values.email,
          password: result.temporaryPassword,
          webhookUrl: `${window.location.origin}/webhooks/gupshup/${result.environment.webhookToken}`,
        })
      }
      if (!editingEnvironment) showMessage('Ambiente criado com isolamento de dados.')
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
      clearMessage()
    } catch (error) {
      showMessage(error.message)
    }
  }

  async function updateEnvironmentWebhook() {
    if (!webhookEnvironment || webhookUpdating) return
    setWebhookUpdating(true)
    setWebhookUpdateError('')
    try {
      const result = await rotateEnvironmentWebhook(webhookEnvironment.id)
      setWebhookEnvironment((current) => current ? { ...current, webhookToken: result.webhookToken } : current)
      setWebhookCopied(false)
      setConfirmWebhookUpdate(false)
      await reloadAdminData()
    } catch (error) {
      setWebhookUpdateError(error.message)
    } finally {
      setWebhookUpdating(false)
    }
  }

  async function removeEnvironment(environment) {
    try {
      await deleteEnvironment(environment.id)
      setPendingAction(null)
      await reloadAdminData()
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
      showMessage('Usuário criado.')
    } catch (error) {
      showMessage(error.message)
    }
  }

  async function deleteUser(account) {
    try {
      await deleteEnvironmentUser(account)
      await reloadAdminData()
      clearMessage()
      setPendingAction(null)
      showMessage('Usuário excluído.')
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
        showMessage('Senha redefinida e todas as sessões do usuário foram encerradas.')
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
    setAnnouncementError('')
    const formElement = event.currentTarget
    const title = announcementTitle.trim()
    const body = announcementBody.trim()
    const environmentId = announcementEnvironmentId
    const hasContent = Boolean(body.replace(/<[^>]*>/g, '').trim() || body.includes('<img'))
    if (!title || !hasContent) {
      setAnnouncementError('Informe o título e o conteúdo do aviso.')
      return
    }
    try {
      const result = await publishAdminAnnouncement({ title, body, environmentId }, editingAnnouncement?.id)
      await reloadAdminData()
      formElement.reset()
      setAnnouncementTitle('')
      setAnnouncementEnvironmentId('all')
      setAnnouncementBody('')
      setEditingAnnouncement(null)
      showMessage(editingAnnouncement ? 'Aviso atualizado.' : `Aviso enviado para ${result.recipients} ambiente(s).`)
    } catch (error) {
      setAnnouncementError(error.message)
    }
  }

  function editAnnouncement(announcement) {
    setEditingAnnouncement(announcement)
    setAnnouncementTitle(announcement.title)
    setAnnouncementBody(announcement.body)
    setAnnouncementEnvironmentId(announcement.environmentId || 'all')
    setAnnouncementError('')
    navigateAdminSection('announcements')
  }

  async function toggleAnnouncement(announcement) {
    try {
      await setAdminAnnouncementActive(announcement.id, !announcement.active)
      await reloadAdminData()
    } catch (error) {
      showMessage(error.message)
    }
  }

  async function removeAnnouncement(announcement) {
    if (!window.confirm(`Excluir o aviso "${announcement.title}" de todos os ambientes destinatários?`)) return
    try {
      await deleteAdminAnnouncement(announcement.id)
      await reloadAdminData()
    } catch (error) {
      showMessage(error.message)
    }
  }

  function cancelAnnouncementEdit() {
    setEditingAnnouncement(null)
    setAnnouncementTitle('')
    setAnnouncementBody('')
    setAnnouncementEnvironmentId('all')
    setAnnouncementError('')
  }

  function renderEnvironmentRows(rows, { showActions = true } = {}) {
    if (!rows.length) return <div className="admin-empty">Nenhum ambiente encontrado.</div>
    return (
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead><tr><th>Ambiente</th><th>Plano</th><th>Mensalidade</th><th>Financeiro</th><th>Acesso</th>{showActions && <th>Ações</th>}</tr></thead>
          <tbody>{rows.map((environment) => (
            <tr key={environment.id}>
              <td><span className="admin-tenant-cell admin-tenant-cell-plain"><span><strong>{environment.name}</strong><small>{environment.owner}</small></span></span></td>
              <td>{environment.plan}</td>
              <td>{currency.format(environment.monthly)}</td>
              <td><StatusBadge>{environment.billing}</StatusBadge></td>
              <td><StatusBadge>{environment.blocked ? 'Bloqueado' : 'Ativo'}</StatusBadge></td>
              {showActions && <td><div className="admin-environment-actions"><button type="button" className="admin-impersonate-button" aria-label={`Personificar ${environment.name}`} title="Personificar ambiente" onClick={() => setPendingAction({ type: 'impersonate', environment })}><Icon name="login" size={17} /></button><ActionMenu theme={theme} label={environment.name} options={[
                { label: 'Visualizar informações', onClick: () => { setViewingEnvironmentTab('client'); setViewingEnvironment(environment) } },
                { label: 'Atualizar webhook', onClick: () => { setWebhookEnvironment(environment); setWebhookCopied(false); setConfirmWebhookUpdate(false); setWebhookUpdateError('') } },
                { label: environment.blocked ? 'Desbloquear' : 'Bloquear', onClick: () => toggleEnvironmentBlock(environment) },
                { label: 'Editar', onClick: () => openEnvironmentForm(environment) },
                { label: 'Excluir ambiente', danger: true, onClick: () => setPendingAction({ type: 'delete-environment', environment }) },
              ]} /></div></td>}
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
          <span>HaleApp<small>ADMINISTRAÇÃO</small></span>
        </a>
        <p className="admin-nav-label">PAINEL DO SISTEMA</p>
        <nav className="admin-navigation" aria-label="Navegação administrativa">
          {navigation.filter((item) => item.id !== 'settings').map((item) => (
            <button type="button" key={item.id} title={item.label} aria-label={item.label} className={`${section === item.id ? 'selected' : ''} ${item.id === 'lab' ? 'admin-lab-item' : ''} ${item.id === 'settings' ? 'admin-settings-item' : ''}`} onClick={() => item.id === 'lab' ? setShowLabConfirmation(true) : navigateAdminSection(item.id)}>
              <Icon name={item.icon} size={18} /><span>{item.label}</span>
              {item.id === 'environments'}
            </button>
          ))}
        </nav>
        <div className="admin-sidebar-bottom">
          <button type="button" className={`admin-settings-bottom-button ${section === 'settings' ? 'selected' : ''}`} aria-label="Configurações do painel" title="Configurações" onClick={() => navigateAdminSection('settings')}><Icon name="settings" size={18} /></button>
        </div>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <div className="admin-breadcrumb"><span>Administração</span><Icon name="chevron" size={14} /><strong>{activeSection.label}</strong></div>
          <div className="admin-topbar-actions">
            <button type="button" className="admin-icon-button" aria-label={theme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'} onClick={onToggleTheme}><Icon name={theme === 'dark' ? 'sun' : 'moon'} size={18} /></button>
            <button type="button" className="admin-user-avatar admin-profile-trigger" aria-label={`Abrir perfil de ${user.name || 'usuário'}`} aria-haspopup="dialog" aria-expanded={profileOpen} title="Meu perfil" onClick={() => setProfileOpen(true)}>{initials(user.name) || 'SA'}</button>
          </div>
        </header>

        <div className="admin-content" key={section}>
          {loading && <div role="status" className="admin-empty">Carregando ambientes e usuários...</div>}
          {loadError && <div role="alert" className="admin-preview-notice"><Icon name="alert" size={17} /><span>{loadError}</span><button type="button" className="admin-text-button" onClick={reloadAdminData}>Tentar novamente</button></div>}

          <div className="admin-page-heading">
            <div><p className="admin-eyebrow"></p><h1>{section === 'overview' ? 'Visão geral' : activeSection.label}</h1><p>{section === 'overview' ? 'Acompanhe os ambientes e a operação da plataforma.' : `Gerencie ${activeSection.label.toLocaleLowerCase('pt-BR')} da plataforma.`}</p></div>
            {section === 'environments' && <button type="button" className="admin-primary-button" onClick={() => openEnvironmentForm()}><Icon name="plus" size={17} /> Criar ambiente</button>}
          </div>

          {notice && <div role="status" className="admin-toast">{notice}</div>}

          {section === 'overview' && (
            <>
              <div className="admin-metrics">
                <MetricCard label="Ambientes" value={environmentCount} note="Cadastrados" icon="building" tone="blue" />
                <MetricCard label="Receita recorrente mensal" value={currency.format(currentRevenue)} note="Ambientes não bloqueados" icon="layers" tone="green" />
                <MetricCard label="Receita projetada anual" value={currency.format(currentRevenue * 12)} note="Projeção baseada na mensalidade" icon="calendar" tone="violet" />
                <MetricCard label="Mensalidades pendentes" value={pendingCount} note="Requerem acompanhamento" icon="alert" tone="orange" />
              </div>
              <div className="admin-overview-grid">
                <section className="admin-card admin-revenue-card">
                  <div className="admin-card-heading"><div><h2>Faturamento</h2><p>Receita recorrente mensal estimada</p></div><span className="admin-period-select">Últimos 6 meses <Icon name="down" size={14} /></span></div>
                  <div className="admin-chart-summary"><strong>{currency.format(currentRevenue)}</strong><span>MRR atual</span></div>
                  <div className="admin-empty">O histórico de faturamento será exibido quando houver cobranças registradas.</div>
                </section>
                <section className="admin-card admin-health-card">
                  <div className="admin-card-heading"><div><h2>Saúde dos ambientes</h2><p>Status financeiro dos ambientes</p></div><Icon name="more" size={20} /></div>
                  <div className="admin-health-total"><strong>{environmentCount}</strong><span>ambientes no total</span></div>
                  <div className="admin-health-line"><span><i className="dot-green" />Em dia</span><strong>{environments.filter((item) => item.billing === 'Em dia').length}</strong></div>
                  <div className="admin-health-line"><span><i className="dot-orange" />Pendentes</span><strong>{pendingCount}</strong></div>
                  <div className="admin-health-line"><span><i className="dot-red" />Bloqueados</span><strong>{environments.filter((item) => item.blocked).length}</strong></div>
                </section>
                <section className="admin-card admin-recent-card">
                  <div className="admin-card-heading"><div><h2>Ambientes recentes</h2><p>Acesso rápido à gestão</p></div><button type="button" className="admin-text-button" onClick={() => navigateAdminSection('environments')}>Ver todos <Icon name="chevron" size={14} /></button></div>
                  {environments.slice(0, 4).map((environment) => (
                    <div className="admin-recent-row" key={environment.id}><span className="admin-tenant-avatar">{initials(environment.name)}</span><div><strong>{environment.name}</strong><small>{environment.plan} Â· {currency.format(environment.monthly)}/mês</small></div><StatusBadge>{environment.billing}</StatusBadge></div>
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
                <div><h2>Usuários dos ambientes</h2><p>{users.length} usuários cadastrados</p></div>
                <div className="admin-directory-actions">
                  <label className="admin-search"><Icon name="search" size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar usuário ou ambiente..." /></label>
                  <button type="button" className="admin-primary-button" onClick={() => setShowUserForm(true)}><Icon name="plus" size={16} /> Criar usuário</button>
                </div>
              </div>
              <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Usuário</th><th>Ambiente</th><th>Perfil</th><th>Acesso</th><th>Ações</th></tr></thead><tbody>
                {users.filter((account) => `${account.name} ${account.email} ${account.environment}`.toLocaleLowerCase('pt-BR').includes(search.trim().toLocaleLowerCase('pt-BR'))).map((account) => {
                  return <tr key={account.id}><td><span className="admin-tenant-cell"><span className="admin-user-avatar admin-small-avatar">{initials(account.name)}</span><span><strong>{account.name}</strong><small>{account.email}</small></span></span></td><td>{account.environment}</td><td>{account.role}</td><td><StatusBadge>{account.blocked ? 'Bloqueado' : 'Ativo'}</StatusBadge></td><td><ActionMenu theme={theme} label={account.name} options={[
                    { label: 'Redefinir senha', onClick: () => { setResetPassword(''); setResetPasswordError(''); setPendingAction({ type: 'reset', account }) } },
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
              <section className="admin-card admin-directory-card"><div className="admin-card-heading"><div><h2>Acompanhamento de mensalidades</h2><p>Status financeiro cadastrado para cada ambiente</p></div></div>{renderEnvironmentRows(environments.filter((item) => item.billing === 'Pendente'), { showActions: false })}</section>
            </>
          )}

          {section === 'announcements' && (
            <div className="admin-announcements-grid">
              <section className="admin-card admin-compose-card"><div className="admin-card-heading"><div><h2>{editingAnnouncement ? 'Editar aviso' : 'Novo aviso'}</h2><p>Prepare uma comunicação para os ambientes.</p></div></div>
                <form className="admin-form" onSubmit={publishAnnouncement}>
                  {announcementError && <p className="admin-form-error" role="alert">{announcementError}</p>}
                  <label>Título<input name="announcement-title" required maxLength="100" value={announcementTitle} onChange={(event) => setAnnouncementTitle(event.target.value)} placeholder="Ex.: Novidade na plataforma" /></label>
                  <div className="admin-rich-summary"><span>{announcementBody.replace(/<[^>]*>/g, '').trim() ? 'Conteúdo formatado adicionado.' : 'Nenhum conteúdo adicionado.'}</span><button type="button" className="admin-secondary-button" onClick={() => setShowAnnouncementEditor(true)}>Editar conteúdo</button></div>
                  <label>Destinatários<select name="announcement-audience" value={announcementEnvironmentId} disabled={Boolean(editingAnnouncement)} onChange={(event) => setAnnouncementEnvironmentId(event.target.value)}><option value="all">Todos os ambientes</option>{environments.map((environment) => <option key={environment.id} value={environment.id}>{environment.name}</option>)}</select></label>
                  <div className="admin-announcement-form-actions">{editingAnnouncement && <button type="button" className="admin-secondary-button" onClick={cancelAnnouncementEdit}>Cancelar edição</button>}<button type="submit" className="admin-primary-button"><Icon name="send" size={16} /> {editingAnnouncement ? 'Salvar alterações' : 'Preparar aviso'}</button></div>
                </form>
              </section>
              <section className="admin-card admin-announcement-list"><div className="admin-card-heading"><div><h2>Avisos recentes</h2><p>{announcements.length} itens na prévia</p></div></div>
                {announcements.map((item) => <article className="admin-announcement-row" key={item.id}><span className="admin-announcement-icon"><Icon name="message" size={18} /></span><div><strong>{item.title}</strong><small>{item.audience} · {item.date}</small></div><StatusBadge>{item.active ? 'Ativo' : 'Inativo'}</StatusBadge><ActionMenu theme={theme} label={item.title} options={[
                  { label: item.active ? 'Desativar' : 'Ativar', onClick: () => toggleAnnouncement(item) },
                  { label: 'Editar', onClick: () => editAnnouncement(item) },
                  { label: 'Excluir', danger: true, onClick: () => removeAnnouncement(item) },
                ]} /></article>)}
              </section>
            </div>
          )}

          {section === 'settings' && (
            <div className="admin-settings-grid">
              <section className="admin-card admin-settings-card">
                <div className="admin-card-heading"><div><h2>Aparência</h2><p>Escolha o tema do painel administrativo.</p></div><Icon name="sun" size={19} /></div>
                <div className="admin-settings-choice-row" role="group" aria-label="Tema do painel">
                  <button type="button" className={`admin-settings-choice ${theme === 'light' ? 'selected' : ''}`} aria-pressed={theme === 'light'} onClick={() => { if (theme !== 'light') onToggleTheme() }}>Claro</button>
                  <button type="button" className={`admin-settings-choice ${theme === 'dark' ? 'selected' : ''}`} aria-pressed={theme === 'dark'} onClick={() => { if (theme !== 'dark') onToggleTheme() }}>Escuro</button>
                </div>
              </section>
              <section className="admin-card admin-settings-card">
                <div className="admin-card-heading"><div><h2>Página inicial</h2><p>Defina a página exibida ao abrir o painel admin.</p></div><Icon name="grid" size={19} /></div>
                <label className="admin-settings-field">Abrir o painel em<select value={adminHomeSection} onChange={(event) => {
                  const next = event.target.value
                  setAdminHomeSection(next)
                  try { window.localStorage.setItem('megazap-admin-home', next) } catch { showMessage('Não foi possível salvar a preferência neste navegador.') }
                }}>{adminHomeOptions.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
                <small className="admin-settings-help">A preferência será usada na próxima vez que você entrar no painel.</small>
              </section>
              <section className="admin-card admin-settings-card">
                <div className="admin-card-heading"><div><h2>Segurança da sessão</h2><p>Prazo de validade do acesso administrativo.</p></div><Icon name="clock" size={19} /></div>
                <div className="admin-settings-value"><strong>12 horas</strong><span>As sessões são encerradas automaticamente ao final desse período.</span></div>
              </section>
              <section className="admin-card admin-settings-card">
                <div className="admin-card-heading"><div><h2>Perfil de suporte</h2><p>Dados da conta que está acessando o painel.</p></div><Icon name="users" size={19} /></div>
                <div className="admin-settings-value"><strong>{user.name}</strong><span>{user.email}</span></div>
                <button type="button" className="admin-secondary-button admin-settings-profile-button" onClick={() => setProfileOpen(true)}>Gerenciar perfil</button>
              </section>
            </div>
          )}
        </div>
      </main>

      {showEnvironmentForm && <div className="admin-modal-backdrop admin-environment-backdrop" role="presentation"><section className="admin-modal admin-environment-modal" role="dialog" aria-modal="true" aria-labelledby="environment-form-title">
        <button type="button" className="admin-modal-close" aria-label="Fechar" onClick={() => { setShowEnvironmentForm(false); setEditingEnvironment(null) }}>×</button>
        <div className="admin-environment-modal-heading"><span className="admin-modal-icon"><Icon name="building" size={20} /></span><h2 id="environment-form-title">{editingEnvironment ? 'Editar ambiente' : 'Criar ambiente'}</h2><p>Cadastre os dados do cliente, módulos e informações complementares.</p></div>
        <div className="admin-environment-tabs" role="tablist" aria-label="Seções do cadastro do ambiente">
          {[['client', 'Cliente'], ['address', 'Endereço'], ['contacts', 'Contatos'], ['integration', 'Integração']].map(([tab, label]) => <button key={tab} type="button" role="tab" aria-selected={environmentFormTab === tab} className={environmentFormTab === tab ? 'selected' : ''} onClick={() => setEnvironmentFormTab(tab)}>{label}</button>)}
        </div>
        <form className="admin-form admin-environment-form" onSubmit={saveEnvironmentForm}>
          {environmentFormError && <p className="admin-form-error" role="alert">{environmentFormError}</p>}
          <div className="admin-environment-form-body" role="tabpanel">
            {environmentFormTab === 'client' && <div className="admin-environment-tab-content">
              <div className="admin-form-row"><label>Nome do ambiente<input required maxLength="100" value={environmentForm.name} onChange={(event) => setEnvironmentForm((current) => ({ ...current, name: event.target.value }))} placeholder="Ex.: Empresa Exemplo" /></label><label>Responsável<input required maxLength="100" value={environmentForm.owner} onChange={(event) => setEnvironmentForm((current) => ({ ...current, owner: event.target.value }))} placeholder="Nome do responsável" /></label></div>
              <div className="admin-form-row"><label>E-mail de acesso<input required type="email" value={environmentForm.email} onChange={(event) => setEnvironmentForm((current) => ({ ...current, email: event.target.value }))} placeholder="nome@empresa.com.br" /></label><label>Tipo de pessoa<select value={environmentForm.personType} onChange={(event) => setEnvironmentForm((current) => ({ ...current, personType: event.target.value, documentNumber: '' }))}><option value="PF">Pessoa Física</option><option value="PJ">Pessoa Jurídica</option></select></label></div>
              <div className="admin-form-row"><label>{environmentForm.personType === 'PJ' ? 'CNPJ' : 'CPF'}<input inputMode="numeric" autoComplete="off" value={formatDocument(environmentForm.documentNumber, environmentForm.personType)} onChange={(event) => setEnvironmentForm((current) => ({ ...current, documentNumber: event.target.value.replace(/\D/g, '').slice(0, current.personType === 'PJ' ? 14 : 11) }))} placeholder={environmentForm.personType === 'PJ' ? '00.000.000/0000-00' : '000.000.000-00'} /></label><div className="admin-form-row"><label>Plano<select value={environmentForm.plan} onChange={(event) => setEnvironmentForm((current) => ({ ...current, plan: event.target.value }))}><option>Essencial</option><option>Pro</option><option>Business</option></select></label><label>Mensalidade (R$)<input required type="number" min="0" step="0.01" value={environmentForm.monthly} onChange={(event) => setEnvironmentForm((current) => ({ ...current, monthly: event.target.value }))} /></label></div></div>
              <fieldset className="admin-product-activation"><legend>Ativação de módulos</legend><p>Selecione os módulos liberados para este ambiente.</p><div className="admin-product-grid">{featureNames.map((feature) => <label key={feature} className={`admin-product-option ${environmentForm.features[feature] ? 'selected' : ''}`}><input type="checkbox" checked={Boolean(environmentForm.features[feature])} onChange={(event) => setEnvironmentForm((current) => ({ ...current, features: { ...current.features, [feature]: event.target.checked } }))} /><span className="admin-product-checkbox"><Icon name="check" size={15} /></span><span className="admin-product-copy"><strong>{feature}</strong><small>{featureDetails[feature].description}</small></span><Icon name={featureDetails[feature].icon} size={19} className="admin-product-icon" /></label>)}</div></fieldset>
            </div>}
            {environmentFormTab === 'address' && <div className="admin-environment-tab-content">
              <div className="admin-repeater-heading"><div><h3>Endereços do cliente</h3><p>Cadastre a matriz, filiais ou outros locais vinculados.</p></div><button type="button" className="admin-secondary-button" onClick={() => setEnvironmentForm((current) => ({ ...current, addresses: [...current.addresses, { label: '', postalCode: '', street: '', number: '', complement: '', neighborhood: '', city: '', state: '' }] }))}><Icon name="plus" size={15} /> Adicionar endereço</button></div>
              {!environmentForm.addresses.length && <div className="admin-repeater-empty">Nenhum endereço cadastrado. Use “Adicionar endereço” para incluir um local.</div>}
              {environmentForm.addresses.map((address, index) => <section className="admin-repeater-card" key={`address-${index}`}><header><strong>Endereço {index + 1}</strong><button type="button" className="admin-repeater-remove" onClick={() => setEnvironmentForm((current) => ({ ...current, addresses: current.addresses.filter((_, itemIndex) => itemIndex !== index) }))}>Remover</button></header><div className="admin-address-grid">
                <label>Identificação<input value={address.label || ''} onChange={(event) => setEnvironmentForm((current) => ({ ...current, addresses: current.addresses.map((item, itemIndex) => itemIndex === index ? { ...item, label: event.target.value } : item) }))} placeholder="Matriz, filial..." /></label>
                <label>CEP<input inputMode="numeric" maxLength="9" value={address.postalCode || ''} onChange={(event) => setEnvironmentForm((current) => ({ ...current, addresses: current.addresses.map((item, itemIndex) => itemIndex === index ? { ...item, postalCode: event.target.value } : item) }))} placeholder="00000-000" /></label>
                <label className="wide">Logradouro<input value={address.street || ''} onChange={(event) => setEnvironmentForm((current) => ({ ...current, addresses: current.addresses.map((item, itemIndex) => itemIndex === index ? { ...item, street: event.target.value } : item) }))} /></label>
                <label>Número<input value={address.number || ''} onChange={(event) => setEnvironmentForm((current) => ({ ...current, addresses: current.addresses.map((item, itemIndex) => itemIndex === index ? { ...item, number: event.target.value } : item) }))} /></label>
                <label>Complemento<input value={address.complement || ''} onChange={(event) => setEnvironmentForm((current) => ({ ...current, addresses: current.addresses.map((item, itemIndex) => itemIndex === index ? { ...item, complement: event.target.value } : item) }))} /></label>
                <label>Bairro<input value={address.neighborhood || ''} onChange={(event) => setEnvironmentForm((current) => ({ ...current, addresses: current.addresses.map((item, itemIndex) => itemIndex === index ? { ...item, neighborhood: event.target.value } : item) }))} /></label>
                <label>Cidade<input value={address.city || ''} onChange={(event) => setEnvironmentForm((current) => ({ ...current, addresses: current.addresses.map((item, itemIndex) => itemIndex === index ? { ...item, city: event.target.value } : item) }))} /></label>
                <label>Estado<input value={address.state || ''} onChange={(event) => setEnvironmentForm((current) => ({ ...current, addresses: current.addresses.map((item, itemIndex) => itemIndex === index ? { ...item, state: event.target.value } : item) }))} /></label>
              </div></section>)}
            </div>}
            {environmentFormTab === 'contacts' && <div className="admin-environment-tab-content">
              <div className="admin-repeater-heading"><div><h3>Contatos do cliente</h3><p>Inclua pessoas de contato e seus telefones.</p></div><button type="button" className="admin-secondary-button" onClick={() => setEnvironmentForm((current) => ({ ...current, contacts: [...current.contacts, { name: '', email: '', phones: [''] }] }))}><Icon name="plus" size={15} /> Adicionar contato</button></div>
              {!environmentForm.contacts.length && <div className="admin-repeater-empty">Nenhum contato cadastrado. Use “Adicionar contato” para incluir uma pessoa.</div>}
              {environmentForm.contacts.map((contact, index) => <section className="admin-repeater-card" key={`contact-${index}`}><header><strong>Contato {index + 1}</strong><button type="button" className="admin-repeater-remove" onClick={() => setEnvironmentForm((current) => ({ ...current, contacts: current.contacts.filter((_, itemIndex) => itemIndex !== index) }))}>Remover</button></header>
                <div className="admin-form-row"><label>Nome<input value={contact.name || ''} onChange={(event) => setEnvironmentForm((current) => ({ ...current, contacts: current.contacts.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item) }))} /></label><label>E-mail<input type="email" value={contact.email || ''} onChange={(event) => setEnvironmentForm((current) => ({ ...current, contacts: current.contacts.map((item, itemIndex) => itemIndex === index ? { ...item, email: event.target.value } : item) }))} /></label></div>
                <div className="admin-contact-phones"><div className="admin-contact-phones-heading"><strong>Telefones</strong><button type="button" className="admin-text-button" onClick={() => setEnvironmentForm((current) => ({ ...current, contacts: current.contacts.map((item, itemIndex) => itemIndex === index ? { ...item, phones: [...(item.phones || []), ''] } : item) }))}><Icon name="plus" size={14} /> Adicionar telefone</button></div>
                  {(contact.phones || []).map((phone, phoneIndex) => <div className="admin-phone-row" key={`phone-${phoneIndex}`}><input type="tel" value={phone} onChange={(event) => setEnvironmentForm((current) => ({ ...current, contacts: current.contacts.map((item, itemIndex) => itemIndex === index ? { ...item, phones: item.phones.map((currentPhone, currentPhoneIndex) => currentPhoneIndex === phoneIndex ? event.target.value : currentPhone) } : item) }))} placeholder="(00) 00000-0000" /><button type="button" className="admin-repeater-remove" onClick={() => setEnvironmentForm((current) => ({ ...current, contacts: current.contacts.map((item, itemIndex) => itemIndex === index ? { ...item, phones: item.phones.filter((_, currentPhoneIndex) => currentPhoneIndex !== phoneIndex) } : item) }))}>Remover</button></div>)}
                </div>
              </section>)}
            </div>}
            {environmentFormTab === 'integration' && <div className="admin-environment-tab-content">
              <div className="admin-repeater-heading"><div><h3>Integração Gupshup</h3><p>Configure as credenciais da conta WhatsApp vinculada a este ambiente.</p></div><span className="admin-integration-status"><i />{editingEnvironment?.hasGupshupApiKey ? 'API key configurada' : 'Aguardando configuração'}</span></div>
              <div className="admin-integration-form-grid">
                <label>GUPSHUP_SOURCE<input value={environmentForm.gupshupSource} onChange={(event) => setEnvironmentForm((current) => ({ ...current, gupshupSource: event.target.value }))} autoComplete="off" placeholder="Número de origem do WhatsApp" /></label>
                <label>GUPSHUP_APP_NAME<input value={environmentForm.gupshupAppName} onChange={(event) => setEnvironmentForm((current) => ({ ...current, gupshupAppName: event.target.value }))} autoComplete="off" placeholder="Nome da aplicação Gupshup" /></label>
                <label>GUPSHUP_APP_ID<input value={environmentForm.gupshupAppId} onChange={(event) => setEnvironmentForm((current) => ({ ...current, gupshupAppId: event.target.value }))} autoComplete="off" placeholder="ID da aplicação para consultar templates" /></label>
                <label>GUPSHUP_API_KEY<input type="password" value={environmentForm.gupshupApiKey} onChange={(event) => setEnvironmentForm((current) => ({ ...current, gupshupApiKey: event.target.value }))} autoComplete="new-password" placeholder={editingEnvironment?.hasGupshupApiKey ? 'Já configurada; preencha para substituir' : 'Chave de API da aplicação'} /></label>
              </div>
              <div className="admin-integration-note"><Icon name="alert" size={17} /><span>A API key é armazenada criptografada. Ao editar o ambiente, deixe o campo vazio para manter a chave atual.</span></div>
            </div>}
          </div>
          <div className="admin-modal-actions admin-environment-form-actions"><button type="button" className="admin-secondary-button" onClick={() => { setShowEnvironmentForm(false); setEditingEnvironment(null) }}>Cancelar</button><button type="submit" className="admin-primary-button">{editingEnvironment ? 'Salvar alterações' : 'Criar ambiente'}</button></div>
        </form>
      </section></div>}

      {showLabConfirmation && <div className="admin-modal-backdrop" role="presentation"><section className="admin-modal admin-lab-modal" role="dialog" aria-modal="true" aria-labelledby="admin-lab-title">
        <button type="button" className="admin-modal-close" aria-label="Fechar" onClick={() => { setShowLabConfirmation(false) }}>×</button>
        <span className="admin-modal-icon"><Icon name="flask" size={20} /></span>
        <h2 id="admin-lab-title">Acessar o Lab em produção?</h2>
        <p>Você abrirá a plataforma padrão com sua sessão de suporte. As alterações realizadas lá poderão afetar dados reais.</p>
        <div className="admin-production-warning"><Icon name="alert" size={17} /><span>O Lab não é um ambiente isolado de testes.</span></div>
        <div className="admin-modal-actions">
          <button type="button" className="admin-secondary-button" onClick={() => setShowLabConfirmation(false)}>Cancelar</button>
          <button type="button" className="admin-primary-button" onClick={() => { setShowLabConfirmation(false); onOpenLab() }}>Acessar Lab</button>
        </div>
      </section></div>}

      {viewingEnvironment && <div className="admin-modal-backdrop admin-environment-backdrop" role="presentation"><section className="admin-modal admin-environment-modal admin-environment-details-modal" role="dialog" aria-modal="true" aria-labelledby="environment-details-title">
        <button type="button" className="admin-modal-close" aria-label="Fechar" onClick={() => { setViewingEnvironment(null) }}>×</button>
        <div className="admin-environment-modal-heading"><span className="admin-modal-icon"><Icon name="building" size={20} /></span><h2 id="environment-details-title">Informações do ambiente</h2><p>{viewingEnvironment.name}</p></div>
        <div className="admin-environment-tabs" role="tablist" aria-label="Informações do ambiente">
          {[['client', 'Cliente'], ['address', 'Endereço'], ['contacts', 'Contatos'], ['integration', 'Integração']].map(([tab, label]) => <button key={tab} type="button" role="tab" aria-selected={viewingEnvironmentTab === tab} className={viewingEnvironmentTab === tab ? 'selected' : ''} onClick={() => setViewingEnvironmentTab(tab)}>{label}</button>)}
        </div>
        <div className="admin-environment-form-body" role="tabpanel">
          {viewingEnvironmentTab === 'client' && <div className="admin-environment-tab-content">
            <dl className="admin-environment-details"><div><dt>Responsável</dt><dd>{viewingEnvironment.owner}</dd></div><div><dt>E-mail de acesso</dt><dd>{viewingEnvironment.email}</dd></div><div><dt>Tipo de pessoa</dt><dd>{viewingEnvironment.personType === 'PJ' ? 'Pessoa Jurídica' : 'Pessoa Física'}</dd></div><div><dt>{viewingEnvironment.personType === 'PJ' ? 'CNPJ' : 'CPF'}</dt><dd>{viewingEnvironment.documentNumber ? formatDocument(viewingEnvironment.documentNumber, viewingEnvironment.personType || 'PF') : 'Não informado'}</dd></div><div><dt>Plano e mensalidade</dt><dd>{viewingEnvironment.plan} Â· {currency.format(viewingEnvironment.monthly)}/mês</dd></div><div><dt>Status</dt><dd>{viewingEnvironment.blocked ? 'Bloqueado' : 'Ativo'} Â· cobrança {viewingEnvironment.billing.toLowerCase()}</dd></div><div><dt>Usuários</dt><dd>{viewingEnvironment.userCount}</dd></div></dl>
            <section className="admin-details-section"><h3>Módulos liberados</h3><div className="admin-details-module-list">{featureNames.filter((feature) => viewingEnvironment.features?.[feature]).map((feature) => <span key={feature}><Icon name={featureDetails[feature].icon} size={15} />{feature}</span>)}{!featureNames.some((feature) => viewingEnvironment.features?.[feature]) && <small>Nenhum módulo liberado.</small>}</div></section>
          </div>}
          {viewingEnvironmentTab === 'address' && <div className="admin-environment-tab-content"><div className="admin-repeater-heading"><div><h3>Endereços cadastrados</h3><p>{(viewingEnvironment.addresses || []).length} endereços vinculados ao ambiente.</p></div></div>{viewingEnvironment.addresses?.length ? viewingEnvironment.addresses.map((address, index) => <section className="admin-repeater-card admin-readonly-card" key={`view-address-${index}`}><header><strong>{address.label || `Endereço ${index + 1}`}</strong></header><dl className="admin-environment-details"><div className="wide"><dt>Logradouro</dt><dd>{[address.street, address.number].filter(Boolean).join(', ') || 'Não informado'}</dd></div><div><dt>Complemento</dt><dd>{address.complement || '—'}</dd></div><div><dt>Bairro</dt><dd>{address.neighborhood || '—'}</dd></div><div><dt>Cidade / Estado</dt><dd>{[address.city, address.state].filter(Boolean).join(' / ') || '—'}</dd></div><div><dt>CEP</dt><dd>{address.postalCode || '—'}</dd></div></dl></section>) : <div className="admin-repeater-empty">Nenhum endereço cadastrado para este ambiente.</div>}</div>}
          {viewingEnvironmentTab === 'contacts' && <div className="admin-environment-tab-content"><div className="admin-repeater-heading"><div><h3>Contatos cadastrados</h3><p>{(viewingEnvironment.contacts || []).length} contatos vinculados ao ambiente.</p></div></div>{viewingEnvironment.contacts?.length ? viewingEnvironment.contacts.map((contact, index) => <section className="admin-repeater-card admin-readonly-card" key={`view-contact-${index}`}><header><strong>{contact.name || `Contato ${index + 1}`}</strong></header><dl className="admin-environment-details"><div><dt>E-mail</dt><dd>{contact.email || '—'}</dd></div><div><dt>Telefones</dt><dd>{contact.phones?.length ? contact.phones.join(' · ') : '—'}</dd></div></dl></section>) : <div className="admin-repeater-empty">Nenhum contato cadastrado para este ambiente.</div>}</div>}
          {viewingEnvironmentTab === 'integration' && <div className="admin-environment-tab-content"><div className="admin-repeater-heading"><div><h3>Integração Gupshup</h3><p>Credenciais e webhook configurados para este ambiente.</p></div></div><dl className="admin-environment-details"><div><dt>GUPSHUP_SOURCE</dt><dd>{viewingEnvironment.gupshupSource || 'Não configurado'}</dd></div><div><dt>GUPSHUP_APP_NAME</dt><dd>{viewingEnvironment.gupshupAppName || 'Não configurado'}</dd></div><div><dt>GUPSHUP_APP_ID</dt><dd>{viewingEnvironment.gupshupAppId || 'Não configurado'}</dd></div><div><dt>GUPSHUP_API_KEY</dt><dd>{viewingEnvironment.hasGupshupApiKey ? 'Configurada' : 'Não configurada'}</dd></div><div className="admin-details-wide"><dt>Webhook</dt><dd className="admin-details-webhook">{`${window.location.origin}/webhooks/gupshup/${viewingEnvironment.webhookToken}`}</dd></div></dl></div>}
        </div>
      </section></div>}

      {webhookEnvironment && !confirmWebhookUpdate && <div className="admin-modal-backdrop" role="presentation"><section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="environment-webhook-title">
        <button type="button" className="admin-modal-close" aria-label="Fechar" onClick={() => { setWebhookEnvironment(null) }}>×</button>
        <span className="admin-modal-icon"><Icon name="file" size={20} /></span>
        <h2 id="environment-webhook-title">Webhook da Gupshup</h2>
        <p>Configure este endereço como webhook de mensagens recebidas no app Gupshup de <strong>{webhookEnvironment.name}</strong>.</p>
        <label className="admin-webhook-field">URL do webhook<input readOnly value={`${window.location.origin}/webhooks/gupshup/${webhookEnvironment.webhookToken}`} onFocus={(event) => event.currentTarget.select()} /></label>
        <div className="admin-modal-actions admin-webhook-actions">
          <button type="button" className="admin-primary-button admin-danger-button" onClick={() => setConfirmWebhookUpdate(true)}>Atualizar</button>
          <button type="button" className="admin-primary-button" onClick={async () => {
            const url = `${window.location.origin}/webhooks/gupshup/${webhookEnvironment.webhookToken}`
            try {
              await navigator.clipboard.writeText(url)
              setWebhookCopied(true)
            } catch {
              showMessage('Não foi possível copiar automaticamente. Selecione e copie o endereço acima.')
            }
          }}>{webhookCopied ? 'Copiado' : 'Copiar link'}</button>
        </div>
      </section></div>}

      {webhookEnvironment && confirmWebhookUpdate && <div className="admin-modal-backdrop" role="presentation"><section className="admin-modal admin-action-modal" role="dialog" aria-modal="true" aria-labelledby="confirm-webhook-update-title">
        <button type="button" className="admin-modal-close" aria-label="Fechar" onClick={() => { if (!webhookUpdating) { setConfirmWebhookUpdate(false); setWebhookUpdateError('') } }}>×</button>
        <h2 id="confirm-webhook-update-title">Atualizar webhook?</h2>
        <p>Ambiente: {webhookEnvironment.name}.</p>
        <div className="admin-action-disclaimer">O link atual será invalidado. Isso irá desconfigurar o webhook na conta Gupshup deste ambiente até você cadastrar o novo link. Confirme que deseja gerar um link substituto.</div>
        {webhookUpdateError && <p className="admin-form-error" role="alert">{webhookUpdateError}</p>}
        <div className="admin-modal-actions">
          <button type="button" className="admin-secondary-button" disabled={webhookUpdating} onClick={() => { setConfirmWebhookUpdate(false); setWebhookUpdateError('') }}>Cancelar</button>
          <button type="button" className="admin-primary-button" disabled={webhookUpdating} onClick={updateEnvironmentWebhook}>{webhookUpdating ? 'Atualizando...' : 'Confirmar atualização'}</button>
        </div>
      </section></div>}

      {showUserForm && <div className="admin-modal-backdrop" role="presentation"><section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="create-user-title">
        <button type="button" className="admin-modal-close" aria-label="Fechar" onClick={() => { setShowUserForm(false) }}>×</button>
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
        <button type="button" className="admin-modal-close" aria-label="Fechar" onClick={() => { setPendingAction(null) }}>×</button>
        <h2 id="admin-action-title">{pendingAction.type === 'reset' ? 'Redefinir senha' : pendingAction.type === 'delete-user' ? 'Excluir usuário' : pendingAction.type === 'delete-environment' ? 'Excluir ambiente' : 'Personificar ambiente'}</h2>
        <p>{pendingAction.type === 'reset' || pendingAction.type === 'delete-user' ? `Usuário: ${pendingAction.account.name} (${pendingAction.account.email}).` : `Ambiente: ${pendingAction.environment.name}.`}</p>
        {pendingAction.type === 'reset' ? <label className="admin-reset-password-field">Nova senha<input type="password" autoFocus required minLength={6} maxLength={72} autoComplete="new-password" value={resetPassword} onChange={(event) => { setResetPassword(event.target.value); setResetPasswordError('') }} placeholder="Mínimo de 6 caracteres" /></label> : <div className="admin-action-disclaimer">{pendingAction.type === 'delete-user' ? 'O usuário será removido deste ambiente e as sessões dele serão encerradas.' : pendingAction.type === 'delete-environment' ? 'Esta ação é permanente. O ambiente, todos os usuários, sessões e dados cadastrados nele serão removidos.' : 'Você abrirá o Lab com os dados e módulos deste ambiente. As alterações feitas no Lab serão aplicadas ao ambiente selecionado.'}</div>}
        {resetPasswordError && pendingAction.type === 'reset' && <p className="admin-form-error" role="alert">{resetPasswordError}</p>}
        <div className="admin-modal-actions"><button type="button" className="admin-secondary-button" onClick={() => setPendingAction(null)}>Cancelar</button>{pendingAction.type === 'delete-user' ? <button type="button" className="admin-primary-button admin-danger-button" onClick={() => deleteUser(pendingAction.account)}>Excluir usuário</button> : pendingAction.type === 'delete-environment' ? <button type="button" className="admin-primary-button admin-danger-button" onClick={() => removeEnvironment(pendingAction.environment)}>Excluir ambiente</button> : <button type="button" className="admin-primary-button" onClick={confirmPendingAction}>{pendingAction.type === 'reset' ? 'Redefinir senha' : 'Personificar ambiente'}</button>}</div>
      </section></div>}
      {profileOpen && <UserProfileModal user={user} onClose={() => setProfileOpen(false)} onLogout={onLogout} />}
      <AnnouncementEditorModal theme={theme} open={showAnnouncementEditor} value={announcementBody} onChange={setAnnouncementBody} onClose={() => setShowAnnouncementEditor(false)} />
    </div>
  )
}
