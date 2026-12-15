import { useState } from 'react'
import Icon from './Icon.jsx'
import ChatPanelHeader from './ChatPanelHeader.jsx'

const todayId = () => {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export default function ScheduleNextContactModal({ contactName, phone = '', onCancel, onSubmit, side = false }) {
  const [form, setForm] = useState({
    date: todayId(),
    time: '09:00',
    notes: '',
  })

  function submit(event) {
    event.preventDefault()
    onSubmit({ ...form, contactName, phone })
  }

  return (
    <div className={`routine-modal-backdrop ${side ? 'chat-side-backdrop' : ''}`} onMouseDown={(event) => {
      if (event.target === event.currentTarget) onCancel()
    }}>
      <form className={`routine-modal ${side ? 'chat-side-panel chat-panel-form' : ''}`} onSubmit={submit} role="dialog" aria-modal={!side} aria-labelledby="next-contact-title">
        {side ? (
          <ChatPanelHeader icon="calendar" title="Agendar próximo contato" titleId="next-contact-title" description="Cadastre esta ligação na rotina da equipe." onClose={onCancel} />
        ) : (
          <>
            <button type="button" className="routine-modal-close" onClick={onCancel} aria-label="Fechar">×</button>
            <span className="routine-modal-icon"><Icon name="calendar" size={20} /></span>
            <h2 id="next-contact-title">Agendar próximo contato</h2>
            <p>Cadastre esta ligação na rotina da equipe.</p>
          </>
        )}
        <label>
          Contato
          <input value={contactName} readOnly />
        </label>
        <div className="agenda-form-row">
          <label>
            Data
            <input required type="date" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} />
          </label>
          <label>
            Horário
            <input required type="time" value={form.time} onChange={(event) => setForm({ ...form, time: event.target.value })} />
          </label>
        </div>
        <label>
          Observações
          <textarea
            rows="3"
            placeholder="Ex.: confirmar proposta enviada"
            value={form.notes}
            onChange={(event) => setForm({ ...form, notes: event.target.value })}
          />
        </label>
        <footer>
          <button type="button" onClick={onCancel}>Cancelar</button>
          <button type="submit">Agendar na rotina</button>
        </footer>
      </form>
    </div>
  )
}
