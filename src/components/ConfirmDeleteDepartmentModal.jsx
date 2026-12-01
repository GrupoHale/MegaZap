import Icon from './Icon.jsx'

export default function ConfirmDeleteDepartmentModal({ department, onCancel, onConfirm }) {
  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel() }}>
      <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="delete-department-title">
        <header className="modal-header">
          <div><span className="modal-icon"><Icon name="alert" size={19} /></span><div><h2 id="delete-department-title">Excluir setor?</h2><p>{department.name} será removido da lista de setores.</p></div></div>
          <button className="icon-button close-modal" onClick={onCancel} aria-label="Fechar">×</button>
        </header>
        <p className="modal-footnote">Os operadores serão desassociados. As conversas existentes serão mantidas sem setor associado.</p>
        <footer className="modal-footer">
          <button type="button" className="secondary-button" onClick={onCancel}>Cancelar</button>
          <button type="button" className="danger-button" onClick={onConfirm}>Excluir setor</button>
        </footer>
      </section>
    </div>
  )
}
