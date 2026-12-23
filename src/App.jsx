import { useEffect, useRef, useState } from 'react'
import Sidebar from './components/Sidebar.jsx'
import PageHeader from './components/PageHeader.jsx'
import Inbox from './components/Inbox.jsx'
import ManagementPage from './components/ManagementPage.jsx'
import Modal from './components/Modal.jsx'
import StartChatModal from './components/StartChatModal.jsx'
import ConfirmDeleteContactModal from './components/ConfirmDeleteContactModal.jsx'
import ConfirmDeleteDepartmentModal from './components/ConfirmDeleteDepartmentModal.jsx'
import ConfirmDeleteOperatorModal from './components/ConfirmDeleteOperatorModal.jsx'
import ConfirmDeleteQuickReplyModal from './components/ConfirmDeleteQuickReplyModal.jsx'
import OperatorPasswordResetModal from './components/OperatorPasswordResetModal.jsx'
import UserProfileModal from './components/UserProfileModal.jsx'
import EnvironmentSettingsPage from './components/EnvironmentSettingsPage.jsx'
import AdminPanel from './components/AdminPanel.jsx'
import ConversationHistoryModal from './components/ConversationHistoryModal.jsx'
import Login from './components/Login.jsx'
import CRM from './components/CRM.jsx'
import Agenda from './components/Agenda.jsx'
import Routine from './components/Routine.jsx'
import Tickets from './components/Tickets.jsx'
import Home from './components/Home.jsx'
import { initialData } from './data/initialData.js'
import { initialDeals } from './data/deals.js'
import { fetchGupshupTemplates, fetchTestInbox } from './services/gupshupTest.js'
import { createUser, getSession, logout } from './services/auth.js'
import { stopImpersonatingEnvironment } from './services/admin.js'
import { setTenantStorageScope } from './services/tenantStorageScope.js'
import { readPersistentData, writePersistentData } from './services/persistentStore.js'
import { createDefaultEnvironmentSettings, normalizeEnvironmentSettings } from './utils/environmentSettings.js'

import './App.css'
import './clean-theme.css'
import './crm.css'
import './agenda.css'
import './routine.css'
import './tickets.css'
import './chat-side-panel.css'

const pageConfig = {
  home: { title: 'Início', subtitle: 'Acompanhe sua operação e acesse seus módulos.' },
  contacts: { title: 'Contatos', subtitle: 'Gerencie os contatos da sua operação.', addLabel: 'Adicionar contato' },
  companies: { title: 'Empresas', subtitle: 'Cadastre empresas e associe os contatos da sua operação.', addLabel: 'Adicionar empresa' },
  queues: { title: 'Filas de atendimento', subtitle: 'Organize as conversas por fluxo de atendimento.', addLabel: 'Criar fila' },
  departments: { title: 'Setores', subtitle: 'Estruture sua equipe por áreas de atuação.', addLabel: 'Criar setor' },
  operators: { title: 'Operadores', subtitle: 'Gerencie quem faz parte da sua equipe.', addLabel: 'Adicionar operador' },
  quickReplies: { title: 'Mensagens rápidas', subtitle: 'Responda mais rápido com mensagens prontas.', addLabel: 'Nova mensagem' },
  templates: { title: 'Templates', subtitle: 'Cadastre modelos aprovados na Gupshup para iniciar conversas pelo WhatsApp.', addLabel: 'Novo template' },
}

const platformPaths = {
  home: '/app/home',
  inbox: '/app/halechat',
  contacts: '/app/halechat/contatos',
  companies: '/app/halechat/empresas',
  departments: '/app/halechat/setores',
  operators: '/app/halechat/operadores',
  queues: '/app/halechat/filas',
  quickReplies: '/app/halechat/mensagens',
  templates: '/app/halechat/templates',
  settings: '/app/halechat/configuracoes',
  crm: '/app/halecrm',
  agenda: '/app/haleagenda',
  routine: '/app/halerotina',
  ticket: '/app/haletickets',
}

function getPlatformRoute(pathname) {
  const normalizedPath = pathname.replace(/\/+$/, '') || '/'
  const legacyPaths = {
    '/atendimentos': platformPaths.inbox,
    '/crm': platformPaths.crm,
    '/agenda': platformPaths.agenda,
    '/rotina': platformPaths.routine,
    '/tickets': platformPaths.ticket,
  }
  const path = legacyPaths[normalizedPath] || normalizedPath
  const exact = Object.entries(platformPaths).find(([, routePath]) => routePath === path)
  if (exact) {
    const [activePage] = exact
    const workspace = activePage === 'home' ? 'home'
      : activePage === 'inbox' ? 'service'
        : ['contacts', 'companies', 'departments', 'operators', 'queues', 'quickReplies', 'templates', 'settings'].includes(activePage) ? 'service'
          : activePage
    return { activePage, workspace, canonicalPath: path, valid: true }
  }
  const crmSections = { 'visao-geral': 'Visão geral', negocios: 'Negócios', contatos: 'Contatos', empresas: 'Empresas', atividades: 'Atividades' }
  if (path.startsWith(`${platformPaths.crm}/`)) {
    const section = crmSections[path.slice(platformPaths.crm.length + 1)]
    if (section) return { activePage: 'crm', workspace: 'crm', section, canonicalPath: `${platformPaths.crm}/${Object.keys(crmSections).find((key) => crmSections[key] === section)}`, valid: true }
  }
  const agendaSections = { calendario: 'Calendário', servicos: 'Serviços', equipe: 'Equipe' }
  if (path.startsWith(`${platformPaths.agenda}/`)) {
    const section = agendaSections[path.slice(platformPaths.agenda.length + 1)]
    if (section) return { activePage: 'agenda', workspace: 'agenda', section, canonicalPath: `${platformPaths.agenda}/${Object.keys(agendaSections).find((key) => agendaSections[key] === section)}`, valid: true }
  }
  const servicePages = {
    contatos: 'contacts', empresas: 'companies', setores: 'departments', operadores: 'operators', filas: 'queues', mensagens: 'quickReplies', templates: 'templates', configuracoes: 'settings',
  }
  if (path.startsWith(`${platformPaths.inbox}/`)) {
    const activePage = servicePages[path.slice(platformPaths.inbox.length + 1)]
    if (activePage) return { activePage, workspace: 'service', canonicalPath: `${platformPaths.inbox}/${Object.keys(servicePages).find((key) => servicePages[key] === activePage)}`, valid: true }
  }
  if (normalizedPath === '/') return { activePage: 'home', workspace: 'home', canonicalPath: platformPaths.home, valid: true }
  return { activePage: 'home', workspace: 'home', canonicalPath: platformPaths.home, valid: false }
}

function isSuperAdmin(user) {
  return user?.role === 'admin'
    && user.email?.trim().toLowerCase() === 'suporte@grupohale.com.br'
}

function App() {
  const [theme, setTheme] = useState(() => {
    try {
      return window.localStorage.getItem('megazap-theme') === 'dark' ? 'dark' : 'light'
    } catch {
      return 'light'
    }
  })
  const [authUser, setAuthUser] = useState(null)
  setTenantStorageScope(authUser?.tenantId || (authUser ? `user-${authUser.id}` : 'anonymous'))
  const [authLoaded, setAuthLoaded] = useState(false)
  const [authError, setAuthError] = useState('')
  const [setupRequired, setSetupRequired] = useState(false)
  const [adminRoute, setAdminRoute] = useState(false)
  const [adminLabMode, setAdminLabMode] = useState(false)
  const [activePage, setActivePage] = useState(() => getPlatformRoute(window.location.pathname).activePage)
  const [profileOpen, setProfileOpen] = useState(false)
  const sessionExpiryHandled = useRef(false)

  function handleLogin(user) {
    setAuthUser(user)
    setAuthError('')
    const destination = isSuperAdmin(user) ? '/admin' : platformPaths.home
    window.history.replaceState(null, '', destination)
    setAdminRoute(isSuperAdmin(user))
    setAdminLabMode(false)
  }

  async function handleLogout() {
    try {
      await logout()
      setAuthUser(null)
      setProfileOpen(false)
      setWorkspaceLoaded(false)
      setEnvironmentSettingsLoaded(false)
      setActivePage('inbox')
      setWorkspace('service')
      setAdminRoute(false)
      setAdminLabMode(false)
      window.history.replaceState(null, '', platformPaths.home)
    } catch (error) {
      setStoreError(`Não foi possível encerrar a sessão: ${error.message}`)
    }
  }

  async function openAdminLab() {
    if (!isSuperAdmin(authUser)) return
    try {
      const session = await getSession()
      if (session.user) setAuthUser(session.user)
    } catch (error) {
      setStoreError(`Não foi possível carregar o ambiente personificado: ${error.message}`)
      return
    }
    window.history.pushState(null, '', platformPaths.home)
    setAdminRoute(false)
    setAdminLabMode(true)
    setActivePage('home')
    setWorkspace('home')
  }

  async function returnToAdminPanel() {
    if (!isSuperAdmin(authUser)) return
    try {
      if (authUser.impersonating) await stopImpersonatingEnvironment()
      const session = await getSession()
      if (session.user) setAuthUser(session.user)
    } catch (error) {
      setStoreError(`Não foi possível encerrar a personificação: ${error.message}`)
      return
    }
    window.history.replaceState(null, '', '/admin')
    setAdminLabMode(false)
    setAdminRoute(true)
  }
  const [workspace, setWorkspace] = useState(() => getPlatformRoute(window.location.pathname).workspace)
  const [crmSection, setCrmSection] = useState('Visão geral')
  const [agendaSection, setAgendaSection] = useState('Calendário')
  const [data, setData] = useState(initialData)
  const [deals, setDeals] = useState(initialDeals)
  const [tickets, setTickets] = useState([])
  const [activities, setActivities] = useState([])
  const [workspaceLoaded, setWorkspaceLoaded] = useState(false)
  const [workspaceLoadedScope, setWorkspaceLoadedScope] = useState('')
  const [storeError, setStoreError] = useState('')
  const [environmentSettings, setEnvironmentSettings] = useState(createDefaultEnvironmentSettings)
  const [environmentSettingsLoaded, setEnvironmentSettingsLoaded] = useState(false)
  const [environmentSettingsError, setEnvironmentSettingsError] = useState('')
  const [recordSaving, setRecordSaving] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [chatContact, setChatContact] = useState(null)
  const [inboxContact, setInboxContact] = useState(null)
  const [editingContact, setEditingContact] = useState(null)
  const [editingOperator, setEditingOperator] = useState(null)
  const [resettingOperator, setResettingOperator] = useState(null)
  const [editingCompany, setEditingCompany] = useState(null)
  const [editingDepartment, setEditingDepartment] = useState(null)
  const [editingTemplate, setEditingTemplate] = useState(null)
  const [editingQuickReply, setEditingQuickReply] = useState(null)
  const [deletingContact, setDeletingContact] = useState(null)
  const [deletingOperator, setDeletingOperator] = useState(null)
  const [deletingDepartment, setDeletingDepartment] = useState(null)
  const [deletingQuickReply, setDeletingQuickReply] = useState(null)
  const [historyContact, setHistoryContact] = useState(null)
  const [historyMessages, setHistoryMessages] = useState([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const [templatesLoadError, setTemplatesLoadError] = useState('')
  const config = pageConfig[activePage]
  const authenticatedEmail = authUser?.email?.trim().toLocaleLowerCase()
  const authenticatedName = authUser?.name?.trim().toLocaleLowerCase()
  const currentOperator = data.operators.find((operator) => (
    authenticatedEmail && operator.email?.trim().toLocaleLowerCase() === authenticatedEmail
  )) || data.operators.find((operator) => (
    authenticatedName && operator.name?.trim().toLocaleLowerCase() === authenticatedName
  )) || (authUser ? {
    ...authUser,
    role: authUser.role === 'admin' ? 'Administrador' : 'Operador',
  } : null)

  useEffect(() => {
    let active = true
    getSession()
      .then((result) => {
        if (!active) return
        setAuthUser(result.user)
        setSetupRequired(result.setupRequired)
        const path = window.location.pathname.replace(/\/+$/, '') || '/'
        const isPlatformSupport = Boolean(result.user && isSuperAdmin(result.user))
        setAdminLabMode(isPlatformSupport && !/^\/admin(?:\/|$)/.test(path))
        if (isPlatformSupport && path === '/' && !result.user.impersonating) {
          window.history.replaceState(null, '', '/admin')
        }
      })
      .catch((error) => {
        if (active) setAuthError(error.message)
      })
      .finally(() => {
        if (active) setAuthLoaded(true)
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    const expiresAt = Number(authUser?.expiresAt)
    if (!expiresAt) return undefined
    sessionExpiryHandled.current = false

    function endExpiredSession() {
      if (Date.now() < expiresAt || sessionExpiryHandled.current) return
      sessionExpiryHandled.current = true
      logout().catch(() => { }).finally(() => {
        setAuthUser(null)
        setProfileOpen(false)
        setWorkspaceLoaded(false)
        setWorkspaceLoadedScope('')
        setEnvironmentSettingsLoaded(false)
        setActivePage('inbox')
        setWorkspace('service')
        setAdminRoute(false)
        setAdminLabMode(false)
        window.history.replaceState(null, '', platformPaths.home)
      })
    }

    const timer = window.setTimeout(endExpiredSession, Math.max(0, expiresAt - Date.now()))
    window.addEventListener('focus', endExpiredSession)
    document.addEventListener('visibilitychange', endExpiredSession)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', endExpiredSession)
      document.removeEventListener('visibilitychange', endExpiredSession)
    }
  }, [authUser])

  useEffect(() => {
    function syncPlatformRoute() {
      const path = window.location.pathname.replace(/\/+$/, '') || '/'
      if (path === '/admin' || path.startsWith('/admin/')) {
        setAdminLabMode(false)
        if (authUser && !isSuperAdmin(authUser)) {
          window.history.replaceState(null, '', platformPaths.home)
          setAdminRoute(false)
          return
        }
        const adminPaths = ['/admin', '/admin/visao-geral', '/admin/ambientes', '/admin/usuarios', '/admin/financeiro', '/admin/avisos', '/admin/configuracoes']
        if (!adminPaths.includes(path)) window.history.replaceState(null, '', '/admin/visao-geral')
        setAdminRoute(Boolean(authUser && isSuperAdmin(authUser)))
        return
      }

      setAdminRoute(false)
      const route = getPlatformRoute(window.location.pathname)
      const featureByWorkspace = { service: 'Atendimento', routine: 'Rotina', crm: 'CRM', agenda: 'Agenda', ticket: 'Tickets' }
      const requiredFeature = featureByWorkspace[route.workspace]
      if (authUser?.features && requiredFeature && authUser.features[requiredFeature] !== true) {
        const fallback = ['service', 'crm', 'agenda', 'routine', 'ticket'].find((workspaceName) => (
          authUser.features[featureByWorkspace[workspaceName]] === true
        ))
        const fallbackPath = platformPaths[fallback === 'service' ? 'inbox' : fallback]
        window.history.replaceState(null, '', fallbackPath || platformPaths.home)
        const fallbackRoute = getPlatformRoute(fallbackPath || platformPaths.home)
        setActivePage(fallbackRoute.activePage)
        setWorkspace(fallbackRoute.workspace)
        return
      }
      setActivePage(route.activePage)
      setWorkspace(route.workspace)
      if (route.section && route.workspace === 'crm') setCrmSection(route.section)
      if (route.section && route.workspace === 'agenda') setAgendaSection(route.section)
      if (!route.valid) {
        window.history.replaceState(null, '', platformPaths.home)
      } else if (route.canonicalPath !== path) {
        window.history.replaceState(null, '', route.canonicalPath)
      }
    }

    window.addEventListener('popstate', syncPlatformRoute)
    syncPlatformRoute()
    return () => window.removeEventListener('popstate', syncPlatformRoute)
  }, [authUser])

  useEffect(() => {
    if (!authUser) return undefined
    let active = true
    const tenantScope = authUser.tenantId || `user-${authUser.id}`
    setWorkspaceLoaded(false)
    setWorkspaceLoadedScope('')
    setData(initialData)
    setDeals(initialDeals)
    setActivities([])
    readPersistentData('workspace')
      .then((saved) => {
        if (!active) return
        if (saved) {
          setData({ ...initialData, ...(saved.data || {}) })
          setDeals(Array.isArray(saved.deals) ? saved.deals : initialDeals)
          setActivities(Array.isArray(saved.activities) ? saved.activities : [])
        }
        setWorkspaceLoadedScope(tenantScope)
        setWorkspaceLoaded(true)
      })
      .catch((error) => {
        if (active) setStoreError(`Não foi possível carregar os dados do D1: ${error.message}`)
      })
    return () => { active = false }
  }, [authUser])

  useEffect(() => {
    if (!authUser) return undefined
    let active = true
    setEnvironmentSettingsLoaded(false)
    setEnvironmentSettings(createDefaultEnvironmentSettings())
    setEnvironmentSettingsError('')
    readPersistentData('environment-settings')
      .then((saved) => {
        if (!active) return
        setEnvironmentSettingsError('')
        setEnvironmentSettings(normalizeEnvironmentSettings(saved))
        setEnvironmentSettingsLoaded(true)
      })
      .catch((error) => {
        if (!active) return
        setEnvironmentSettingsError(`Não foi possível carregar as configurações do ambiente: ${error.message}`)
        setEnvironmentSettingsLoaded(true)
      })
    return () => { active = false }
  }, [authUser])

  async function saveEnvironmentSettings(settings) {
    await writePersistentData('environment-settings', settings)
    setEnvironmentSettings(normalizeEnvironmentSettings(settings))
    setEnvironmentSettingsError('')
  }

  async function reloadEnvironmentSettings() {
    setEnvironmentSettingsLoaded(false)
    setEnvironmentSettingsError('')
    try {
      const saved = await readPersistentData('environment-settings')
      setEnvironmentSettings(normalizeEnvironmentSettings(saved))
    } catch (error) {
      setEnvironmentSettingsError(`Não foi possível carregar as configurações do ambiente: ${error.message}`)
    } finally {
      setEnvironmentSettingsLoaded(true)
    }
  }

  useEffect(() => {
    if (!authUser || !workspaceLoaded) return
    const tenantScope = authUser.tenantId || `user-${authUser.id}`
    if (workspaceLoadedScope !== tenantScope) return
    writePersistentData('workspace', { data, deals, activities })
      .then(() => setStoreError(''))
      .catch((error) => setStoreError(`Não foi possível salvar os dados no D1: ${error.message}`))
  }, [activities, authUser, data, deals, workspaceLoaded, workspaceLoadedScope])

  useEffect(() => {
    if (!authUser) return undefined
    let active = true
    fetchGupshupTemplates()
      .then((result) => {
        if (!Array.isArray(result.templates)) {
          throw new Error('A resposta da Gupshup não contém uma lista de templates.')
        }
        if (!active) return
        if (result.templates.length === 0) {
          setTemplatesLoadError('A Gupshup não retornou templates para o app configurado. Confira GUPSHUP_APP_ID e GUPSHUP_API_KEY.')
          return
        }
        setTemplatesLoadError('')
        setData((current) => ({
          ...current,
          templates: result.templates,
        }))
      })
      .catch((error) => {
        if (active) setTemplatesLoadError(error.message)
      })
    return () => { active = false }
  }, [authUser])

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    try { window.localStorage.setItem('megazap-theme', next) } catch { /* Theme still changes for this session. */ }
  }

  function navigateToPage(page) {
    if (page === 'settings' && authUser.role !== 'admin') return

    if (page.startsWith('crm:')) {
      setWorkspace('crm')
      setCrmSection(page.slice(4))
      setActivePage('crm')
    } else if (page.startsWith('agenda:')) {
      setWorkspace('agenda')
      setAgendaSection(page.slice(7))
      setActivePage('agenda')
    } else {
      setWorkspace(page === 'home' ? 'home' : page === 'routine' ? 'routine' : page === 'ticket' ? 'ticket' : 'service')
      setActivePage(page)
    }

    const routeSlug = (value) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-')
    const routePath = platformPaths[page]
      || (page.startsWith('crm:') ? `${platformPaths.crm}/${routeSlug(page.slice(4))}` : null)
      || (page.startsWith('agenda:') ? `${platformPaths.agenda}/${routeSlug(page.slice(7))}` : null)
    if (routePath && window.location.pathname !== routePath) {
      window.history.pushState(null, '', routePath)
    }
  }

  function changeWorkspace(nextWorkspace) {
    const featureByWorkspace = { service: 'Atendimento', routine: 'Rotina', crm: 'CRM', agenda: 'Agenda', ticket: 'Tickets' }
    const requiredFeature = featureByWorkspace[nextWorkspace]
    if (authUser.features && requiredFeature && authUser.features[requiredFeature] !== true) return
    setWorkspace(nextWorkspace)
    if (nextWorkspace === 'home') {
      setActivePage('home')
    } else if (nextWorkspace === 'crm') {
      setActivePage('crm')
    } else if (nextWorkspace === 'agenda') {
      setActivePage('agenda')
      setAgendaSection('Calendário')
    } else if (nextWorkspace === 'routine') {
      setActivePage('routine')
    } else if (nextWorkspace === 'ticket') {
      setActivePage('ticket')
    } else if (nextWorkspace === 'service') {
      setActivePage('inbox')
    } else if (activePage === 'crm' || activePage === 'agenda' || activePage === 'routine' || activePage === 'ticket' || activePage === 'settings') {
      setActivePage('inbox')
    }

    const routePath = nextWorkspace === 'home'
      ? platformPaths.home
      : nextWorkspace === 'service'
        ? platformPaths.inbox
        : platformPaths[nextWorkspace === 'ticket' ? 'ticket' : nextWorkspace]
    if (routePath && window.location.pathname !== routePath) {
      window.history.pushState(null, '', routePath)
    }
  }

  async function saveRecord(record) {
    if (activePage === 'operators') {
      if (!workspaceLoaded) {
        setStoreError('Aguarde o carregamento dos dados do D1 antes de salvar o operador.')
        return
      }
      const { password, ...operatorValues } = record
      const currentData = data
      const operator = editingOperator
        ? { ...editingOperator, ...operatorValues, id: editingOperator.id }
        : { ...operatorValues, id: Date.now() }
      const nextData = {
        ...currentData,
        operators: editingOperator
          ? currentData.operators.map((item) => item.id === editingOperator.id ? operator : item)
          : [operator, ...currentData.operators],
      }
      setRecordSaving(true)
      try {
        if (!editingOperator) {
          try {
            await createUser({
              name: operatorValues.name,
              email: operatorValues.email,
              password,
              role: operatorValues.role === 'Administrador' ? 'admin' : 'user',
            })
          } catch (error) {
            setStoreError(`Não foi possível criar o acesso do operador: ${error.message}`)
            return
          }
        }
        await writePersistentData('workspace', { data: nextData, deals, activities })
        setData(nextData)
        setStoreError('')
        setEditingOperator(null)
        setModalOpen(false)
      } catch (error) {
        setStoreError(`Não foi possível salvar o operador no D1: ${error.message}`)
      } finally {
        setRecordSaving(false)
      }
      return
    }
    if (activePage === 'contacts') {
      if (!workspaceLoaded) {
        setStoreError('Aguarde o carregamento dos dados do D1 antes de salvar o contato.')
        return
      }
      const currentData = data
      const contact = editingContact
        ? { ...editingContact, ...record, id: editingContact.id }
        : { ...record, id: Date.now() }
      const nextData = {
        ...currentData,
        contacts: editingContact
          ? currentData.contacts.map((item) => item.id === editingContact.id ? contact : item)
          : [contact, ...currentData.contacts],
      }
      setRecordSaving(true)
      try {
        await writePersistentData('workspace', {
          data: nextData,
          deals,
          activities,
        })
        setData(nextData)
        setStoreError('')
        setEditingContact(null)
        setModalOpen(false)
      } catch (error) {
        setStoreError(`Não foi possível salvar o contato no D1: ${error.message}`)
      } finally {
        setRecordSaving(false)
      }
      return
    }
    if (activePage === 'departments') {
      const department = { ...record, id: editingDepartment?.id || Date.now(), queueName: record.queueName || record.name }
      const operatorIds = (record.operatorIds || []).map(String)
      setData((current) => ({
        ...current,
        departments: editingDepartment
          ? current.departments.map((item) => item.id === editingDepartment.id ? department : item)
          : [department, ...current.departments],
        operators: current.operators.map((operator) => {
          const departmentIds = (operator.departmentIds || current.departments.filter((item) => item.operatorIds?.includes(String(operator.id))).map((item) => String(item.id)))
            .filter((id) => String(id) !== String(department.id))
          if (operatorIds.includes(String(operator.id))) departmentIds.push(String(department.id))
          return { ...operator, departmentIds, department: current.departments.find((item) => departmentIds.includes(String(item.id)))?.name || (operatorIds.includes(String(operator.id)) ? department.name : '') }
        }),
      }))
      setEditingDepartment(null)
      setModalOpen(false)
      return
    }
    if (activePage === 'templates' && editingTemplate) {
      setData((current) => ({
        ...current,
        templates: current.templates.map((item) => item.id === editingTemplate.id ? { ...item, ...record, id: item.id } : item),
      }))
      setEditingTemplate(null)
      setModalOpen(false)
      return
    }
    if (activePage === 'quickReplies') {
      const quickReply = { ...record, id: editingQuickReply?.id || Date.now() }
      setData((current) => ({
        ...current,
        quickReplies: editingQuickReply
          ? current.quickReplies.map((item) => item.id === editingQuickReply.id ? quickReply : item)
          : [quickReply, ...current.quickReplies],
      }))
      setEditingQuickReply(null)
      setModalOpen(false)
      return
    }
    if (activePage === 'companies') {
      const company = { ...record, id: editingCompany?.id || Date.now() }
      const contactIds = (record.contactIds || []).map(String)
      setData((current) => ({
        ...current,
        companies: editingCompany
          ? current.companies.map((item) => item.id === editingCompany.id ? company : item)
          : [company, ...current.companies],
        contacts: current.contacts.map((contact) => {
          const wasInCompany = String(contact.companyId) === String(company.id)
          const shouldBeInCompany = contactIds.includes(String(contact.id))
          return shouldBeInCompany
            ? { ...contact, companyId: company.id }
            : wasInCompany ? { ...contact, companyId: null } : contact
        }),
      }))
      setEditingCompany(null)
      setModalOpen(false)
      return
    }
    if (editingContact) {
      setData((current) => ({
        ...current,
        contacts: current.contacts.map((contact) => (
          contact.id === editingContact.id ? { ...contact, ...record, id: contact.id } : contact
        )),
      }))
      setEditingContact(null)
      setModalOpen(false)
      return
    }
    setData((current) => ({ ...current, [activePage]: [{ ...record, id: Date.now() }, ...current[activePage]] }))
    setModalOpen(false)
  }

  function editContact(contact) {
    setEditingContact(contact)
    setModalOpen(true)
  }

  function updateContactFromChat(updatedContact) {
    setData((current) => {
      const phone = String(updatedContact.phone || '').replace(/\D/g, '')
      let existingIndex = phone
        ? current.contacts.findIndex((contact) => String(contact.phone || '').replace(/\D/g, '') === phone)
        : -1
      if (existingIndex === -1 && updatedContact.id != null) {
        existingIndex = current.contacts.findIndex((contact) => String(contact.id) === String(updatedContact.id))
      }

      const existingContact = existingIndex === -1 ? null : current.contacts[existingIndex]
      const savedContact = {
        ...existingContact,
        ...updatedContact,
        id: existingContact?.id ?? updatedContact.id ?? Date.now(),
      }
      const contacts = existingIndex === -1
        ? [savedContact, ...current.contacts]
        : current.contacts.map((contact, index) => index === existingIndex ? savedContact : contact)

      return { ...current, contacts }
    })
  }

  function deleteContact() {
    if (!deletingContact) return
    setData((current) => ({
      ...current,
      contacts: current.contacts.filter((contact) => contact.id !== deletingContact.id),
    }))
    setDeletingContact(null)
  }

  function deleteQuickReply() {
    if (!deletingQuickReply) return
    setData((current) => ({
      ...current,
      quickReplies: current.quickReplies.filter((item) => item.id !== deletingQuickReply.id),
    }))
    setDeletingQuickReply(null)
  }

  async function deleteOperator() {
    if (!deletingOperator) return
    if (!workspaceLoaded) {
      setStoreError('Aguarde o carregamento dos dados do D1 antes de excluir o operador.')
      return
    }
    const operatorId = String(deletingOperator.id)
    const nextData = {
      ...data,
      operators: data.operators.filter((operator) => String(operator.id) !== operatorId),
      departments: data.departments.map((department) => ({
        ...department,
        operatorIds: (department.operatorIds || []).filter((id) => String(id) !== operatorId),
      })),
    }
    setRecordSaving(true)
    try {
      await writePersistentData('workspace', { data: nextData, deals, activities })
      setData(nextData)
      setStoreError('')
      setDeletingOperator(null)
    } catch (error) {
      setStoreError(`Não foi possível excluir o operador do D1: ${error.message}`)
    } finally {
      setRecordSaving(false)
    }
  }

  function deleteDepartment() {
    if (!deletingDepartment) return
    setData((current) => {
      const remainingDepartments = current.departments.filter((department) => department.id !== deletingDepartment.id)
      return {
        ...current,
        departments: remainingDepartments,
        operators: current.operators.map((operator) => {
          const departmentIds = (operator.departmentIds || current.departments
            .filter((department) => department.operatorIds?.map(String).includes(String(operator.id)))
            .map((department) => String(department.id)))
            .filter((id) => String(id) !== String(deletingDepartment.id))
          return { ...operator, departmentIds, department: remainingDepartments.find((department) => departmentIds.includes(String(department.id)))?.name || '' }
        }),
        conversations: current.conversations.map((conversation) => (
          String(conversation.departmentId) === String(deletingDepartment.id)
            ? { ...conversation, departmentId: null, departmentName: '' }
            : conversation
        )),
      }
    })
    setDeletingDepartment(null)
  }

  async function openContactHistory(contact) {
    setHistoryContact(contact)
    setHistoryMessages([])
    setHistoryError('')
    setHistoryLoading(true)
    try {
      const snapshot = await fetchTestInbox()
      const phone = String(contact.phone || '').replace(/\D/g, '')
      setHistoryMessages(snapshot.messagesByPhone?.[phone] || [])
    } catch (error) {
      setHistoryError(`Não foi possível carregar o histórico: ${error.message}`)
    } finally {
      setHistoryLoading(false)
    }
  }

  async function startContactChat(contact) {
    setChatContact(null)
    setInboxContact(contact)
    setActivePage('inbox')
  }

  function createTicketFromChat(ticketData) {
    const nextNumber = Math.max(...tickets.map((ticket) => Number(ticket.id.slice(3))), 4820) + 1
    const initials = ticketData.customer.split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase()
    const ticket = {
      ...ticketData,
      id: `TK-${nextNumber}`,
      initials,
      color: 'blue',
      category: 'Geral',
      status: 'Aberto',
      assignee: 'João Vitor',
      assigneeInitials: 'JV',
      updated: 'agora',
      messages: [],
    }
    setTickets((current) => [ticket, ...current])
    return ticket
  }

  function createDealFromChat(dealData) {
    const deal = {
      ...dealData,
      id: Date.now(),
      value: dealData.stage === 'Novos leads' ? null : Number(dealData.value),
      owner: currentOperator?.name || 'João Vitor',
      initials: currentOperator?.initials || 'JV',
      color: currentOperator?.color || 'lilac',
      date: 'Hoje',
    }
    setDeals((current) => [deal, ...current])
    setCrmSection('Negócios')
    return deal
  }

  function recordCrmActivity(activity) {
    setActivities((current) => [{ ...activity, id: crypto.randomUUID(), createdAt: Date.now() }, ...current])
  }

  function transferConversation({ conversationId, department, operator }) {
    setData((current) => ({
      ...current,
      conversations: current.conversations.map((conversation) => (
        conversation.id === conversationId
          ? {
            ...conversation,
            queue: department.queueName || department.name,
            departmentId: String(department.id),
            departmentName: department.name,
            assignedOperator: operator?.name || null,
            status: operator ? 'Em atendimento' : 'Aguardando',
          }
          : conversation
      )),
    }))
  }

  function endConversation(conversationId) {
    setData((current) => ({
      ...current,
      conversations: current.conversations.map((conversation) => (
        conversation.id === conversationId ? { ...conversation, status: 'Resolvido' } : conversation
      )),
    }))
  }

  function startConversation(conversationId, operator = currentOperator) {
    setData((current) => ({
      ...current,
      conversations: current.conversations.map((conversation) => (
        conversation.id === conversationId
          ? { ...conversation, status: 'Em atendimento', assignedOperator: operator?.name || null }
          : conversation
      )),
    }))
  }

  if (!authLoaded) return null

  return (
    <div className="app-shell" data-theme={theme}>
      {!authUser ? (
        <Login
          key={authError || 'login'}
          onLogin={handleLogin}
          initialError={authError}
          setupRequired={setupRequired}
        />
      ) : adminRoute && isSuperAdmin(authUser) ? (
        <AdminPanel
          user={authUser}
          theme={theme}
          onToggleTheme={toggleTheme}
          onLogout={handleLogout}
          onOpenLab={openAdminLab}
        />
      ) : (
        <>
          <Sidebar user={authUser} activePage={activePage === 'crm' ? crmSection : activePage === 'agenda' ? agendaSection : activePage} workspace={workspace} onNavigate={navigateToPage} />
          <PageHeader theme={theme} onToggleTheme={toggleTheme} workspace={workspace} user={authUser} profileOpen={profileOpen} onOpenProfile={() => setProfileOpen(true)} onWorkspaceChange={changeWorkspace} adminLabMode={adminLabMode} onReturnToAdmin={returnToAdminPanel} />
          {storeError && <div role="alert" className="app-store-error">{storeError}</div>}
          <main className="main-area">
            <div className="page-transition" key={`${activePage}:${authUser.tenantId || authUser.id}`}>
              {activePage === 'settings' ? (
                authUser.role !== 'admin' ? null : environmentSettingsError
                  ? <section className="environment-settings-load-error" role="alert"><p>{environmentSettingsError}</p><button type="button" className="secondary-button" onClick={reloadEnvironmentSettings}>Tentar novamente</button></section>
                  : environmentSettingsLoaded
                    ? <EnvironmentSettingsPage settings={environmentSettings} onSave={saveEnvironmentSettings} />
                    : <p className="environment-settings-loading">Carregando configurações do ambiente...</p>
              ) : activePage === 'home' ? <Home user={authUser} features={authUser.features || {}} onNavigate={navigateToPage} /> : activePage === 'crm' ? <CRM section={crmSection} onSectionChange={setCrmSection} contacts={data.contacts} companies={data.companies} deals={deals} onDealsChange={setDeals} activities={activities} onActivity={recordCrmActivity} operator={currentOperator} dataLoaded={workspaceLoaded} /> : activePage === 'agenda' ? <Agenda section={agendaSection} onSectionChange={setAgendaSection} /> : activePage === 'routine' ? <Routine /> : activePage === 'ticket' ? <Tickets tickets={tickets} onTicketsChange={setTickets} /> : activePage === 'inbox' ? (
                <Inbox
                  contacts={data.contacts}
                  companies={data.companies}
                  conversations={data.conversations}
                  departments={data.departments}
                  isSaving={activePage === 'contacts' && recordSaving}
                  operators={data.operators}
                  currentOperator={currentOperator}
                  quickReplies={data.quickReplies}
                  templates={data.templates}
                  environmentSettings={environmentSettings}
                  initialContact={inboxContact}
                  onInitialContactHandled={() => setInboxContact(null)}
                  onNavigate={navigateToPage}
                  onTransfer={transferConversation}
                  onEndConversation={endConversation}
                  onStartConversation={startConversation}
                  onCreateTicket={createTicketFromChat}
                  onCreateDeal={createDealFromChat}
                  onContactUpdate={updateContactFromChat}
                />
              ) : (
                <ManagementPage
                  page={activePage}
                  config={config}
                  records={data[activePage]}
                  companies={data.companies}
                  contacts={data.contacts}
                  onAdd={() => { setEditingContact(null); setEditingOperator(null); setEditingCompany(null); setEditingDepartment(null); setEditingTemplate(null); setEditingQuickReply(null); setModalOpen(true) }}
                  onStartChat={activePage === 'contacts' ? startContactChat : undefined}
                  onEditContact={editContact}
                  onDeleteContact={setDeletingContact}
                  onContactHistory={openContactHistory}
                  onEditOperator={(operator) => { setEditingOperator(operator); setModalOpen(true) }}
                  onDeleteOperator={setDeletingOperator}
                  onResetOperatorPassword={setResettingOperator}
                  onEditCompany={(company) => { setEditingCompany({ ...company, contactIds: data.contacts.filter((contact) => String(contact.companyId) === String(company.id)).map((contact) => contact.id) }); setModalOpen(true) }}
                  onEditDepartment={(department) => { setEditingDepartment({ ...department, operatorIds: department.operatorIds || data.operators.filter((operator) => operator.department === department.name).map((operator) => operator.id) }); setModalOpen(true) }}
                  onDeleteDepartment={setDeletingDepartment}
                  onEditTemplate={(template) => { setEditingTemplate(template); setModalOpen(true) }}
                  onEditQuickReply={(quickReply) => { setEditingQuickReply(quickReply); setModalOpen(true) }}
                  onDeleteQuickReply={setDeletingQuickReply}
                />
              )}
            </div>
          </main>
          {modalOpen && config && (
            <Modal
              key={`record-modal-${activePage}-${editingContact?.id || editingOperator?.id || editingCompany?.id || editingDepartment?.id || editingTemplate?.id || editingQuickReply?.id || 'new'}`}
              page={activePage}
              title={editingContact || editingOperator || editingCompany || editingDepartment || editingTemplate || editingQuickReply ? `Editar ${activePage === 'companies' ? 'empresa' : activePage === 'departments' ? 'setor' : activePage === 'templates' ? 'template' : activePage === 'quickReplies' ? 'mensagem rápida' : activePage === 'operators' ? 'operador' : 'contato'}` : config.addLabel}
              initialValues={editingContact || editingOperator || editingCompany || editingDepartment || editingTemplate || editingQuickReply || {}}
              contacts={data.contacts}
              operators={data.operators}
              departments={data.departments}
              isSaving={recordSaving}
              onClose={() => { setModalOpen(false); setEditingContact(null); setEditingOperator(null); setEditingCompany(null); setEditingDepartment(null); setEditingTemplate(null); setEditingQuickReply(null) }}
              onSubmit={saveRecord}
            />
          )}
          {deletingContact && <ConfirmDeleteContactModal contact={deletingContact} onCancel={() => setDeletingContact(null)} onConfirm={deleteContact} />}
          {deletingOperator && <ConfirmDeleteOperatorModal operator={deletingOperator} isSaving={recordSaving} onCancel={() => setDeletingOperator(null)} onConfirm={deleteOperator} />}
          {resettingOperator && <OperatorPasswordResetModal operator={resettingOperator} onClose={() => setResettingOperator(null)} />}
          {profileOpen && <UserProfileModal user={authUser} onClose={() => setProfileOpen(false)} onLogout={handleLogout} />}
          {deletingDepartment && <ConfirmDeleteDepartmentModal department={deletingDepartment} onCancel={() => setDeletingDepartment(null)} onConfirm={deleteDepartment} />}
          {deletingQuickReply && <ConfirmDeleteQuickReplyModal quickReply={deletingQuickReply} onCancel={() => setDeletingQuickReply(null)} onConfirm={deleteQuickReply} />}
          {historyContact && <ConversationHistoryModal
            contact={historyContact}
            messages={historyMessages}
            loading={historyLoading}
            loadError={historyError}
            onClose={() => setHistoryContact(null)}
          />}
          {chatContact && (
            <StartChatModal
              contact={chatContact}
              templates={data.templates}
              templatesLoadError={templatesLoadError}
              departments={data.departments}
              operatorName={currentOperator?.name}
              onClose={() => setChatContact(null)}
              onManageTemplates={() => { setChatContact(null); setActivePage('templates') }}
              onSent={() => { setChatContact(null); setActivePage('inbox') }}
            />
          )}
        </>
      )}
    </div>
  )
}

export default App
