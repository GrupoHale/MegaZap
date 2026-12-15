import { useState } from 'react'
import Avatar from './Avatar.jsx'
import Icon from './Icon.jsx'
import { changeOwnPassword } from '../services/auth.js'

export default function UserProfileModal({ user, onClose, onLogout }) {
  const [changingPassword, setChangingPassword] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const initials = String(user?.name || '').split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase()

  function openPasswordForm() {
    setError('')
    setSuccess(false)
    setChangingPassword(true)
  }

  function closePasswordForm() {
    setError('')
    setSuccess(false)
    setCurrentPassword('')
    setNewPassword('')
    setConfirmPassword('')
    setChangingPassword(false)
  }

  async function submitPasswordChange(event) {
    event.preventDefault()
    setError('')
    if (newPassword !== confirmPassword) {
      setError('A confirmação da nova senha não corresponde.')
      return
    }

    setSaving(true)
    try {
      await changeOwnPassword({ currentPassword, newPassword })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setSuccess(true)
    } catch (changeError) {
      setError(changeError.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-backdrop user-profile-backdrop" onMouseDown={(event) => { if (!saving && event.target === event.currentTarget) onClose() }}>
      <section className="modal-card user-profile-modal" role="dialog" aria-modal="true" aria-labelledby="user-profile-title">
        <header className="modal-header">
          <div>
            <span className="modal-icon"><Icon name="users" size={19} /></span>
            <div>
              <h2 id="user-profile-title">{changingPassword ? 'Redefinir senha' : 'Meu perfil'}</h2>
              <p>{changingPassword ? 'Atualize a senha da sua conta.' : 'Dados da sua conta MegaZap.'}</p>
            </div>
          </div>
          <button type="button" className="icon-button close-modal" onClick={onClose} aria-label="Fechar" disabled={saving}>×</button>
        </header>

        {!changingPassword ? (
          <>
            <div className="modal-fields user-profile-details">
              <Avatar initials={initials || 'U'} color="lilac" />
              <div><span>Nome</span><strong>{user?.name || 'Usuário'}</strong></div>
              <div><span>E-mail</span><strong>{user?.email || '—'}</strong></div>
            </div>
            <footer className="modal-footer">
              <button type="button" className="secondary-button" onClick={openPasswordForm}>Redefinir senha</button>
              <button type="button" className="primary-button" onClick={onLogout}><Icon name="login" size={16} /> Sair</button>
            </footer>
          </>
        ) : success ? (
          <div className="modal-fields">
            <p className="user-management-success" role="status">Senha atualizada com sucesso.</p>
            <footer className="modal-footer">
              <button type="button" className="primary-button" onClick={onClose}>Concluir</button>
            </footer>
          </div>
        ) : (
          <form onSubmit={submitPasswordChange}>
            <div className="modal-fields">
              <label className="form-field">
                <span>Senha atual</span>
                <input required type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
              </label>
              <label className="form-field">
                <span>Nova senha (mínimo 6 caracteres)</span>
                <input required type="password" minLength={6} maxLength={72} autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
              </label>
              <label className="form-field">
                <span>Confirmar nova senha</span>
                <input required type="password" minLength={6} maxLength={72} autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
              </label>
              {error && <p className="login-error" role="alert">{error}</p>}
            </div>
            <footer className="modal-footer">
              <button type="button" className="secondary-button" onClick={closePasswordForm} disabled={saving}>Voltar</button>
              <button type="submit" className="primary-button" disabled={saving}>{saving ? 'Salvando...' : 'Salvar nova senha'}</button>
            </footer>
          </form>
        )}
      </section>
    </div>
  )
}
