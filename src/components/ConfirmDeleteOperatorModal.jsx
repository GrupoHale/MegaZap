import Icon from './Icon.jsx'

export default function ConfirmDeleteOperatorModal({ operator, isSaving = false, onCancel, onConfirm }) {
  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (!isSaving && event.target === event.currentTarget) onCancel() }}>
      <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="delete-operator-title">
        <header className="modal-header">
          <div><span className="modal-icon"><Icon name="alert" size={19} /></span><div><h2 id="delete-operator-title">Excluir operador?</h2><p>{operator.name} será removido da lista de operadores.</p></div></div>
          <button className="icon-button close-modal" onClick={onCancel} aria-label="Fechar" disabled={isSaving}>×</button>
        </header>
        <footer className="modal-footer">
          <button type="button" className="secondary-button" onClick={onCancel} disabled={isSaving}>Cancelar</button>
          <button type="button" className="danger-button" onClick={onConfirm} disabled={isSaving}>{isSaving ? 'Excluindo...' : 'Excluir operador'}</button>
        </footer>
      </section>
    </div>
  )
}
