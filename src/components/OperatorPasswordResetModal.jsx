import { useState } from 'react'
import Icon from './Icon.jsx'
import { resetUserPassword } from '../services/auth.js'

export default function OperatorPasswordResetModal({ operator, onClose }) {
  const [password, setPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setError('')
    setSaving(true)
    try {
      await resetUserPassword({ email: operator.email, password })
      setPassword('')
      setSuccess(true)
    } catch (resetError) {
      setError(resetError.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (!saving && event.target === event.currentTarget) onClose() }}>
      <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="password-reset-title">
        <header className="modal-header">
          <div><span className="modal-icon"><Icon name="users" size={19} /></span><div><h2 id="password-reset-title">Redefinir senha</h2><p>Defina uma nova senha para {operator.name}.</p></div></div>
          <button type="button" className="icon-button close-modal" onClick={onClose} aria-label="Fechar" disabled={saving}>×</button>
        </header>
        {success ? (
          <div className="modal-fields">
            <p className="user-management-success" role="status">Senha redefinida com sucesso.</p>
            <footer className="modal-footer"><button type="button" className="primary-button" onClick={onClose}>Concluir</button></footer>
          </div>
        ) : (
          <form onSubmit={submit}>
            <div className="modal-fields">
              <label className="form-field">
                <span>Nova senha (mínimo 12 caracteres)</span>
                <input required type="password" minLength={12} maxLength={72} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
              </label>
              {error && <p className="login-error" role="alert">{error}</p>}
            </div>
            <footer className="modal-footer">
              <button type="button" className="secondary-button" onClick={onClose} disabled={saving}>Cancelar</button>
              <button type="submit" className="primary-button" disabled={saving}>{saving ? 'Salvando...' : 'Redefinir senha'}</button>
            </footer>
          </form>
        )}
      </section>
    </div>
  )
}
