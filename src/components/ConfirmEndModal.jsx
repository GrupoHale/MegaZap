import Icon from './Icon.jsx'
import ChatPanelHeader from './ChatPanelHeader.jsx'

export default function ConfirmEndModal({ contactName, onCancel, onConfirm, side = false }) {
  return (
    <div className={`modal-backdrop ${side ? 'chat-side-backdrop' : ''}`} onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel() }}>
      <section className={`modal-card confirm-end-modal ${side ? 'chat-side-panel chat-panel-form' : ''}`} role="dialog" aria-modal={!side} aria-labelledby="confirm-end-title">
        {side ? (
          <ChatPanelHeader icon="alert" title="Encerrar atendimento?" titleId="confirm-end-title" description="Confirme o encerramento desta conversa." onClose={onCancel} />
        ) : (
          <header className="modal-header">
            <div>
              <span className="confirm-end-icon"><Icon name="alert" size={20} /></span>
              <div><h2 id="confirm-end-title">Encerrar atendimento?</h2><p>Confirme o encerramento desta conversa.</p></div>
            </div>
            <button className="icon-button close-modal" onClick={onCancel} aria-label="Fechar">×</button>
          </header>
        )}
        <div className="confirm-end-content">
          <p>O atendimento de <strong>{contactName}</strong> será marcado como resolvido e removido das filas em andamento e de espera.</p>
        </div>
        <footer className="modal-footer">
          <button type="button" className="secondary-button" onClick={onCancel}>Continuar atendimento</button>
          <button type="button" className="danger-button" onClick={onConfirm}><Icon name="check" size={16} /> Encerrar atendimento</button>
        </footer>
      </section>
    </div>
  )
}
