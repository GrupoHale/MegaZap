import { useState } from 'react'
import Icon from './Icon.jsx'
import ChatPanelHeader from './ChatPanelHeader.jsx'
import { getLocalDateInputValue } from '../utils/date.js'

export default function ConversationHistoryModal({ contact, onClose, onLoadInChat, side = false }) {
  const today = getLocalDateInputValue()
  const [startDate, setStartDate] = useState(today)
  const [endDate, setEndDate] = useState(today)

  function handleSubmit(event) {
    event.preventDefault()
    onLoadInChat?.(startDate, endDate)
    onClose()
  }

  return (
    <div className={`modal-backdrop ${side ? 'chat-side-backdrop' : ''}`} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className={`modal-card history-modal ${side ? 'chat-side-panel chat-panel-form' : ''}`} role="dialog" aria-modal={!side} aria-labelledby="history-title">
        {side ? (
          <ChatPanelHeader icon="clock" title="Histórico de conversa" titleId="history-title" description={`Selecione um período e carregue as mensagens de ${contact.name}.`} onClose={onClose} />
        ) : (
          <header className="modal-header">
            <div>
              <span className="modal-icon"><Icon name="clock" size={19} /></span>
              <div>
                <h2 id="history-title">Histórico de conversa</h2>
                <p>Selecione um período e carregue as mensagens de {contact.name}.</p>
              </div>
            </div>
            <button className="icon-button close-modal" onClick={onClose} aria-label="Fechar">×</button>
          </header>
        )}
        <form id="history-form" className="modal-fields" onSubmit={handleSubmit}>
          <div className="history-period-fields">
            <label className="form-field">
              <span>Data inicial</span>
              <input type="date" value={startDate} max={today} onChange={(event) => setStartDate(event.target.value)} />
            </label>
            <label className="form-field">
              <span>Data final</span>
              <input type="date" value={endDate} min={startDate || undefined} max={today} onChange={(event) => setEndDate(event.target.value)} />
            </label>
          </div>
        </form>
        <footer className="modal-footer">
          <button type="button" className="secondary-button" onClick={onClose}>Cancelar</button>
          <button type="submit" form="history-form" className="primary-button"><Icon name="send" size={16} /> Carregar no chat</button>
        </footer>
      </section>
    </div>
  )
}
