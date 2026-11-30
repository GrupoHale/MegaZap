import { useState } from 'react'
import Sidebar from './components/Sidebar.jsx'
import Inbox from './components/Inbox.jsx'
import ManagementPage from './components/ManagementPage.jsx'
import Modal from './components/Modal.jsx'
import StartChatModal from './components/StartChatModal.jsx'
import ConfirmDeleteContactModal from './components/ConfirmDeleteContactModal.jsx'
import ConversationHistoryModal from './components/ConversationHistoryModal.jsx'
import { initialData } from './data/initialData.js'
import { fetchTestInbox } from './services/gupshupTest.js'
import './App.css'
import './clean-theme.css'

const pageConfig = {
  contacts: { title: 'Contatos', subtitle: 'Gerencie os contatos da sua operação.', addLabel: 'Adicionar contato' },
  companies: { title: 'Empresas', subtitle: 'Cadastre empresas e associe os contatos da sua operação.', addLabel: 'Adicionar empresa' },
  queues: { title: 'Filas de atendimento', subtitle: 'Organize as conversas por fluxo de atendimento.', addLabel: 'Criar fila' },
  departments: { title: 'Setores', subtitle: 'Estruture sua equipe por áreas de atuação.', addLabel: 'Criar setor' },
  operators: { title: 'Operadores', subtitle: 'Gerencie quem faz parte da sua equipe.', addLabel: 'Adicionar operador' },
  quickReplies: { title: 'Mensagens rápidas', subtitle: 'Responda mais rápido com mensagens prontas.', addLabel: 'Nova mensagem' },
  templates: { title: 'Templates', subtitle: 'Cadastre modelos aprovados na Gupshup para iniciar conversas pelo WhatsApp.', addLabel: 'Novo template' },
}

function App() {
  const [theme, setTheme] = useState(() => {
    try {
      return window.localStorage.getItem('megazap-theme') === 'dark' ? 'dark' : 'light'
    } catch {
      return 'light'
    }
  })
  const [activePage, setActivePage] = useState('inbox')
  const [data, setData] = useState(initialData)
  const [modalOpen, setModalOpen] = useState(false)
  const [chatContact, setChatContact] = useState(null)
  const [editingContact, setEditingContact] = useState(null)
  const [editingCompany, setEditingCompany] = useState(null)
  const [deletingContact, setDeletingContact] = useState(null)
  const [historyContact, setHistoryContact] = useState(null)
  const [historyMessages, setHistoryMessages] = useState([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState('')

  const config = pageConfig[activePage]

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    try { window.localStorage.setItem('megazap-theme', next) } catch { /* Theme still changes for this session. */ }
  }

  function saveRecord(record) {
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

  function deleteContact() {
    if (!deletingContact) return
    setData((current) => ({
      ...current,
      contacts: current.contacts.filter((contact) => contact.id !== deletingContact.id),
    }))
    setDeletingContact(null)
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

  function transferConversation({ conversationId, department, operator }) {
    setData((current) => ({
      ...current,
      conversations: current.conversations.map((conversation) => (
        conversation.id === conversationId
          ? {
            ...conversation,
            queue: department,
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

  function startConversation(conversationId) {
    setData((current) => ({
      ...current,
      conversations: current.conversations.map((conversation) => (
        conversation.id === conversationId
          ? { ...conversation, status: 'Em atendimento', assignedOperator: 'Ana Carolina' }
          : conversation
      )),
    }))
  }

  return (
    <div className="app-shell" data-theme={theme}>
      <Sidebar activePage={activePage} onNavigate={setActivePage} />
      <main className="main-area">
        <div className="page-transition" key={activePage}>
          {activePage === 'inbox' ? (
            <Inbox
              contacts={data.contacts}
              companies={data.companies}
              conversations={data.conversations}
              departments={data.departments}
              operators={data.operators}
              templates={data.templates}
              theme={theme}
              onToggleTheme={toggleTheme}
              onNavigate={setActivePage}
              onTransfer={transferConversation}
              onEndConversation={endConversation}
              onStartConversation={startConversation}
            />
          ) : (
            <ManagementPage
              page={activePage}
              config={config}
              records={data[activePage]}
              companies={data.companies}
              contacts={data.contacts}
              theme={theme}
              onToggleTheme={toggleTheme}
              onAdd={() => { setEditingContact(null); setEditingCompany(null); setModalOpen(true) }}
              onStartChat={activePage === 'contacts' ? setChatContact : undefined}
              onEditContact={editContact}
              onDeleteContact={setDeletingContact}
              onContactHistory={openContactHistory}
              onEditCompany={(company) => { setEditingCompany({ ...company, contactIds: data.contacts.filter((contact) => String(contact.companyId) === String(company.id)).map((contact) => contact.id) }); setModalOpen(true) }}
            />
          )}
        </div>
      </main>
      {modalOpen && config && (
        <Modal
          key={`record-modal-${activePage}-${editingContact?.id || editingCompany?.id || 'new'}`}
          page={activePage}
          title={editingContact || editingCompany ? `Editar ${activePage === 'companies' ? 'empresa' : 'contato'}` : config.addLabel}
          initialValues={editingContact || editingCompany || {}}
          contacts={data.contacts}
          onClose={() => { setModalOpen(false); setEditingContact(null); setEditingCompany(null) }}
          onSubmit={saveRecord}
        />
      )}
      {deletingContact && <ConfirmDeleteContactModal contact={deletingContact} onCancel={() => setDeletingContact(null)} onConfirm={deleteContact} />}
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
          onClose={() => setChatContact(null)}
          onManageTemplates={() => { setChatContact(null); setActivePage('templates') }}
          onSent={() => { setChatContact(null); setActivePage('inbox') }}
        />
      )}
    </div>
  )
}

export default App
