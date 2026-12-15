import Icon from './Icon.jsx'

export default function ConfirmDeleteQuickReplyModal({ quickReply, onCancel, onConfirm }) {
  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel() }}>
      <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="delete-quick-reply-title">
        <header className="modal-header">
          <div><span className="modal-icon"><Icon name="alert" size={19} /></span><div><h2 id="delete-quick-reply-title">Excluir mensagem rápida?</h2><p>{quickReply.title} ({quickReply.shortcut}) será removida.</p></div></div>
          <button type="button" className="icon-button close-modal" onClick={onCancel} aria-label="Fechar">×</button>
        </header>
        <footer className="modal-footer">
          <button type="button" className="secondary-button" onClick={onCancel}>Cancelar</button>
          <button type="button" className="danger-button" onClick={onConfirm}>Excluir mensagem</button>
        </footer>
      </section>
    </div>
  )
}
