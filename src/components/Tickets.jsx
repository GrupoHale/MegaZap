import { useMemo, useState } from 'react'
import Avatar from './Avatar.jsx'
import Icon from './Icon.jsx'

const statuses = ['Aberto', 'Em andamento', 'Aguardando cliente', 'Resolvido']
const priorities = ['Urgente', 'Alta', 'Média', 'Baixa']
const assignees = ['João Vitor', 'Ana Carolina', 'Fernanda Lima', 'Gustavo Rocha']
const tabs = [
  { id: 'Todos', label: 'Todos os tickets' },
  { id: 'Aberto', label: 'Abertos' },
  { id: 'Em andamento', label: 'Em andamento' },
  { id: 'Aguardando cliente', label: 'Aguardando' },
  { id: 'Resolvido', label: 'Resolvidos' },
]
const assigneeInitials = { 'João Vitor': 'JV', 'Ana Carolina': 'AC', 'Fernanda Lima': 'FL', 'Gustavo Rocha': 'GR' }
const createEmptyForm = () => ({ subject: '', customer: '', email: '', description: '', priority: 'Média', channel: 'WhatsApp' })

export default function Tickets({ tickets, onTicketsChange }) {
  const [activeTab, setActiveTab] = useState('Todos')
  const [search, setSearch] = useState('')
  const [priorityFilter, setPriorityFilter] = useState('Todas as prioridades')
  const [myTicketsOnly, setMyTicketsOnly] = useState(false)
  const [selectedId, setSelectedId] = useState(null)
  const [showForm, setShowForm] = useState(false)
  const [reply, setReply] = useState('')
  const [form, setForm] = useState(createEmptyForm)

  const selectedTicket = tickets.find((ticket) => ticket.id === selectedId)
  const visibleTickets = useMemo(() => tickets.filter((ticket) => {
    const matchesTab = activeTab === 'Todos' || ticket.status === activeTab
    const matchesSearch = `${ticket.id} ${ticket.subject} ${ticket.customer} ${ticket.phone || ticket.email || ''} ${ticket.assignee}`.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR'))
    const matchesPriority = priorityFilter === 'Todas as prioridades' || ticket.priority === priorityFilter
    const matchesAssignee = !myTicketsOnly || ticket.assignee === 'João Vitor'
    return matchesTab && matchesSearch && matchesPriority && matchesAssignee
  }), [activeTab, myTicketsOnly, priorityFilter, search, tickets])

  const openCount = tickets.filter((ticket) => ticket.status !== 'Resolvido').length
  const waitingCount = tickets.filter((ticket) => ticket.status === 'Aguardando cliente').length
  const inProgressCount = tickets.filter((ticket) => ticket.status === 'Em andamento').length
  const resolvedCount = tickets.filter((ticket) => ticket.status === 'Resolvido').length

  function createTicket(event) {
    event.preventDefault()
    const subject = form.subject.trim()
    const customer = form.customer.trim()
    const description = form.description.trim()
    if (!subject || !customer || !description) return

    const nextNumber = Math.max(...tickets.map((ticket) => Number(ticket.id.slice(3))), 4820) + 1
    const initials = customer.split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase()
    onTicketsChange((current) => [{
      id: `TK-${nextNumber}`,
      subject,
      customer,
      email: form.email.trim(),
      initials,
      color: 'blue',
      channel: form.channel,
      category: 'Geral',
      priority: form.priority,
      status: 'Aberto',
      assignee: 'João Vitor',
      assigneeInitials: 'JV',
      updated: 'agora',
      description,
      messages: [],
    }, ...current])
    setForm(createEmptyForm())
    setActiveTab('Todos')
    setSearch('')
    setPriorityFilter('Todas as prioridades')
    setMyTicketsOnly(false)
    setShowForm(false)
  }

  function openTicketForm() {
    setForm(createEmptyForm())
    setShowForm(true)
  }

  function closeTicketForm() {
    setForm(createEmptyForm())
    setShowForm(false)
  }

  function updateTicket(ticketId, updates) {
    onTicketsChange((current) => current.map((ticket) => ticket.id === ticketId
      ? { ...ticket, ...updates }
      : ticket))
  }

  function sendReply(event) {
    event.preventDefault()
    const message = reply.trim()
    if (!selectedTicket || !message) return
    updateTicket(selectedTicket.id, {
      status: 'Em andamento',
      updated: 'agora',
      messages: [...selectedTicket.messages, { text: message, time: 'agora' }],
    })
    setReply('')
  }

  return (
    <div className="tickets-page">
      <header className="tickets-heading">
        <div>
          <div className="tickets-eyebrow">SUPORTE <span>/</span> TICKET</div>
          <h1>Central de tickets</h1>
          <p>Acompanhe solicitações e mantenha cada atendimento em movimento.</p>
        </div>
        <button className="tickets-primary" onClick={openTicketForm}><Icon name="plus" size={17} /> Novo ticket</button>
      </header>

      <main className="tickets-content">
        <section className="tickets-stats" aria-label="Resumo dos tickets">
          <article>
            <span className="tickets-stat-icon blue"><Icon name="inbox" size={17} /></span>
            <div><small>Tickets em aberto</small><strong>{openCount}</strong><em>Precisam de acompanhamento</em></div>
          </article>
          <article>
            <span className="tickets-stat-icon amber"><Icon name="clock" size={17} /></span>
            <div><small>Aguardando cliente</small><strong>{waitingCount}</strong><em>Retorno pendente</em></div>
          </article>
          <article>
            <span className="tickets-stat-icon violet"><Icon name="users" size={17} /></span>
            <div><small>Em andamento</small><strong>{inProgressCount}</strong><em>Com a equipe de suporte</em></div>
          </article>
          <article>
            <span className="tickets-stat-icon green"><Icon name="check" size={17} /></span>
            <div><small>Resolvidos</small><strong>{resolvedCount}</strong><em>Tickets concluídos</em></div>
          </article>
        </section>

        <section className="tickets-workspace">
          <div className="tickets-panel-heading">
            <div><h2>Fila de atendimento</h2><p>Visualize e gerencie as solicitações da equipe.</p></div>
            <span className="tickets-live"><i /> Atualizada agora</span>
          </div>
          <nav className="tickets-tabs" aria-label="Filtrar tickets por status">
            {tabs.map((tab) => {
              const count = tab.id === 'Todos' ? tickets.length : tickets.filter((ticket) => ticket.status === tab.id).length
              return <button key={tab.id} className={activeTab === tab.id ? 'active' : ''} onClick={() => setActiveTab(tab.id)}>
                {tab.label}<span>{count}</span>
              </button>
            })}
          </nav>
          <div className="tickets-toolbar">
            <label className="tickets-search"><Icon name="search" size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar ticket, cliente ou responsável..." /></label>
            <select aria-label="Filtrar por prioridade" value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value)}>
              <option>Todas as prioridades</option>{priorities.map((priority) => <option key={priority}>{priority}</option>)}
            </select>
            <button className={`tickets-mine ${myTicketsOnly ? 'active' : ''}`} onClick={() => setMyTicketsOnly((current) => !current)}><Icon name="users" size={15} /> Meus tickets</button>
            <span className="tickets-result-count">{visibleTickets.length} {visibleTickets.length === 1 ? 'ticket' : 'tickets'}</span>
          </div>

          <div className="tickets-list-scroll">
            <div className="tickets-list">
              <div className="tickets-list-head"><span>TICKET</span><span>CLIENTE</span><span>PRIORIDADE</span><span>STATUS</span><span>RESPONSÁVEL</span><span>ATUALIZADO</span></div>
              {visibleTickets.map((ticket) => <button className="tickets-row" key={ticket.id} onClick={() => setSelectedId(ticket.id)} aria-label={`Abrir ${ticket.id}: ${ticket.subject}`}>
                <span className="tickets-subject"><span className="tickets-id">{ticket.id}</span><strong>{ticket.subject}</strong><small>{ticket.category} <i /> {ticket.channel}</small></span>
                <span className="tickets-person"><Avatar initials={ticket.initials} color={ticket.color} size="small" /><span><strong>{ticket.customer}</strong><small>{ticket.phone || ticket.email || 'Cliente'}</small></span></span>
                <span><i className={`tickets-priority-dot priority-${ticket.priority.toLowerCase()}`} /><span className={`tickets-priority priority-${ticket.priority.toLowerCase()}`}>{ticket.priority}</span></span>
                <span><span className={`tickets-status status-${ticket.status === 'Aguardando cliente' ? 'waiting' : ticket.status.toLowerCase().replace(' ', '-')}`}>{ticket.status}</span></span>
                <span className="tickets-assignee"><Avatar initials={ticket.assigneeInitials} color="lilac" size="small" />{ticket.assignee}</span>
                <span className="tickets-updated">{ticket.updated}<Icon name="chevron" size={14} /></span>
              </button>)}
              {visibleTickets.length === 0 && <div className="tickets-empty"><span><Icon name="search" size={21} /></span><strong>Nenhum ticket encontrado</strong><p>Ajuste os filtros ou tente outra busca.</p><button onClick={() => { setSearch(''); setPriorityFilter('Todas as prioridades'); setActiveTab('Todos'); setMyTicketsOnly(false) }}>Limpar filtros</button></div>}
            </div>
          </div>
        </section>
      </main>

      {showForm && <div className="tickets-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closeTicketForm() }}>
        <form className="tickets-modal" onSubmit={createTicket}>
          <button type="button" className="tickets-modal-close" aria-label="Fechar" onClick={closeTicketForm}>×</button>
          <span className="tickets-modal-icon"><Icon name="ticket" size={19} /></span>
          <h2>Novo ticket</h2>
          <p>Registre uma solicitação para acompanhar com sua equipe.</p>
          <label>Assunto<input required autoFocus maxLength="120" placeholder="Ex.: Dificuldade para acessar a conta" value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })} /></label>
          <div className="tickets-form-row">
            <label>Nome do cliente<input required placeholder="Nome completo" value={form.customer} onChange={(event) => setForm({ ...form, customer: event.target.value })} /></label>
            <label>E-mail<input type="email" placeholder="cliente@email.com" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
          </div>
          <div className="tickets-form-row">
            <label>Prioridade<select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })}>{priorities.map((priority) => <option key={priority}>{priority}</option>)}</select></label>
            <label>Canal de entrada<select value={form.channel} onChange={(event) => setForm({ ...form, channel: event.target.value })}>{['WhatsApp', 'E-mail', 'Chat', 'Telefone'].map((channel) => <option key={channel}>{channel}</option>)}</select></label>
          </div>
          <label>Descrição<textarea required rows="4" placeholder="Conte o que aconteceu e como podemos ajudar." value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
          <footer><button type="button" onClick={closeTicketForm}>Cancelar</button><button type="submit"><Icon name="plus" size={15} /> Criar ticket</button></footer>
        </form>
      </div>}

      {selectedTicket && <div className="tickets-detail-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedId(null) }}>
        <aside className="tickets-detail" role="dialog" aria-modal="true" aria-labelledby="ticket-detail-title">
          <header className="tickets-detail-heading">
            <div><span className="tickets-id">{selectedTicket.id}</span><span className={`tickets-status status-${selectedTicket.status === 'Aguardando cliente' ? 'waiting' : selectedTicket.status.toLowerCase().replace(' ', '-')}`}>{selectedTicket.status}</span></div>
            <button type="button" className="tickets-modal-close" aria-label="Fechar detalhes" onClick={() => setSelectedId(null)}>×</button>
          </header>
          <div className="tickets-detail-scroll">
            <h2 id="ticket-detail-title">{selectedTicket.subject}</h2>
            <p className="tickets-detail-category">{selectedTicket.category} <i /> Criado pelo canal {selectedTicket.channel}</p>
            <section className="tickets-detail-customer"><Avatar initials={selectedTicket.initials} color={selectedTicket.color} /><span><strong>{selectedTicket.customer}</strong><small>{selectedTicket.phone || selectedTicket.email || 'Cliente'}</small></span><button aria-label={`Ver detalhes de ${selectedTicket.customer}`}><Icon name="more" size={18} /></button></section>
            <div className="tickets-detail-fields">
              <label>Status<select value={selectedTicket.status} onChange={(event) => updateTicket(selectedTicket.id, { status: event.target.value })}>{statuses.map((status) => <option key={status}>{status}</option>)}</select></label>
              <label>Prioridade<select value={selectedTicket.priority} onChange={(event) => updateTicket(selectedTicket.id, { priority: event.target.value })}>{priorities.map((priority) => <option key={priority}>{priority}</option>)}</select></label>
              <label>Responsável<select value={selectedTicket.assignee} onChange={(event) => updateTicket(selectedTicket.id, { assignee: event.target.value, assigneeInitials: assigneeInitials[event.target.value] })}>{assignees.map((assignee) => <option key={assignee}>{assignee}</option>)}</select></label>
            </div>
            <section className="tickets-conversation">
              <div className="tickets-conversation-label"><span>CONVERSA</span><span>{selectedTicket.messages.length + 1} mensagens</span></div>
              <article className="tickets-message customer-message"><header><Avatar initials={selectedTicket.initials} color={selectedTicket.color} size="small" /><strong>{selectedTicket.customer}</strong><time>Solicitação inicial</time></header><p>{selectedTicket.description}</p></article>
              {selectedTicket.messages.map((message, index) => <article className="tickets-message agent-message" key={`${message.time}-${index}`}><header><Avatar initials="JV" color="lilac" size="small" /><strong>João Vitor</strong><time>{message.time}</time></header><p>{message.text}</p></article>)}
            </section>
          </div>
          <form className="tickets-reply" onSubmit={sendReply}>
            <label htmlFor="ticket-reply">Responder ao cliente</label>
            <textarea id="ticket-reply" rows="3" placeholder="Escreva uma resposta..." value={reply} onChange={(event) => setReply(event.target.value)} />
            <footer><span><Icon name="message" size={14} /> Resposta pública</span><button type="submit" disabled={!reply.trim()}><Icon name="send" size={14} /> Enviar resposta</button></footer>
          </form>
        </aside>
      </div>}
    </div>
  )
}
