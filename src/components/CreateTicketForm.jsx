import { useState } from 'react'
import Icon from './Icon.jsx'

const priorities = ['Urgente', 'Alta', 'Média', 'Baixa']

export default function CreateTicketForm({ initialSubject, initialCustomer, initialPhone, initialDescription, onCancel, onSubmit }) {
  const [form, setForm] = useState({
    subject: initialSubject || '',
    customer: initialCustomer || '',
    phone: initialPhone || '',
    description: initialDescription || '',
    priority: 'Média',
  })

  function submit(event) {
    event.preventDefault()
    const subject = form.subject.trim()
    const customer = form.customer.trim()
    const description = form.description.trim()
    if (!subject || !customer || !description) return
    onSubmit({ ...form, subject, customer, phone: form.phone.trim(), description, channel: 'WhatsApp' })
  }

  return (
    <div className="tickets-modal-backdrop tickets-side-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel() }}>
      <form className="tickets-modal tickets-side-panel" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="chat-ticket-title">
        <button type="button" className="tickets-modal-close" aria-label="Fechar" onClick={onCancel}>×</button>
        <span className="tickets-modal-icon"><Icon name="ticket" size={19} /></span>
        <h2 id="chat-ticket-title">Criar ticket</h2>
        <p>Registre a solicitação de {initialCustomer} sem sair do atendimento.</p>
        <label>Assunto<input required autoFocus maxLength="120" placeholder="Resumo da solicitação" value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })} /></label>
        <div className="tickets-form-row">
          <label>Cliente<input required value={form.customer} onChange={(event) => setForm({ ...form, customer: event.target.value })} /></label>
          <label>Prioridade<select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })}>{priorities.map((priority) => <option key={priority}>{priority}</option>)}</select></label>
        </div>
        <label>Número de telefone<input type="tel" inputMode="tel" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></label>
        <label>Descrição<textarea required rows="5" placeholder="Descreva a solicitação do cliente." value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
        <footer><button type="button" onClick={onCancel}>Cancelar</button><button type="submit"><Icon name="ticket" size={15} /> Criar ticket e avisar cliente</button></footer>
      </form>
    </div>
  )
}
