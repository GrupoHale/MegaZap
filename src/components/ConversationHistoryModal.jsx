import { useState } from 'react'
import Icon from './Icon.jsx'
import { getLocalDateInputValue } from '../utils/date.js'

export default function ConversationHistoryModal({ contact, onClose, onLoadInChat }) {
  const today = getLocalDateInputValue()
  const [startDate, setStartDate] = useState(today)
  const [endDate, setEndDate] = useState(today)

  return (
    <div className="history-panel-content" role="dialog" aria-modal="true" aria-labelledby="history-title">
      <header className="history-panel-heading">
        <div>
          <span className="modal-icon"><Icon name="clock" size={18} /></span>
          <div>
            <h2 id="history-title">Histórico de conversa</h2>
            <p>Selecione um período e carregue as mensagens de {contact.name}.</p>
          </div>
        </div>
        <button className="icon-button" onClick={onClose} aria-label="Fechar">×</button>
      </header>
      <form className="history-period" onSubmit={(event) => { event.preventDefault(); onLoadInChat?.(startDate, endDate); onClose() }}>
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
        <div className="history-panel-actions">
          <button type="submit" className="primary-button"><Icon name="send" size={15} />Carregar no chat</button>
          <button type="button" className="secondary-button" onClick={onClose}>Cancelar</button>
        </div>
      </form>
    </div>
  )
}
