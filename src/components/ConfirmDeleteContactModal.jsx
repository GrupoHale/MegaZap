import Icon from './Icon.jsx'

export default function ConfirmDeleteContactModal({ contact, onCancel, onConfirm }) {
  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel() }}>
      <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="delete-contact-title">
        <header className="modal-header">
          <div><span className="modal-icon"><Icon name="alert" size={19} /></span><div><h2 id="delete-contact-title">Excluir contato?</h2><p>{contact.name} será removido da lista de contatos.</p></div></div>
          <button className="icon-button close-modal" onClick={onCancel} aria-label="Fechar">×</button>
        </header>
        <p className="modal-footnote">As conversas e mensagens existentes serão mantidas na caixa de entrada.</p>
        <footer className="modal-footer">
          <button type="button" className="secondary-button" onClick={onCancel}>Cancelar</button>
          <button type="button" className="danger-button" onClick={onConfirm}>Excluir contato</button>
        </footer>
      </section>
    </div>
  )
}
