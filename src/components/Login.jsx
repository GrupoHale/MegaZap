import { useState } from 'react'
import Icon from './Icon.jsx'
import { login } from '../services/auth.js'

export default function Login({ onLogin, initialError = '', setupRequired = false }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(initialError)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      const result = await login({ email, password })
      onLogin(result.user)
    } catch (loginError) {
      setError(loginError.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="login-backdrop">
      <section className="login-card" role="dialog" aria-modal="true" aria-labelledby="login-title">
        <header className="login-header">
          <div className="login-icon"><Icon name="message" size={28} /></div>
          <h2 id="login-title">MegaZap</h2>
          <p>Entre para acessar sua caixa de entrada</p>
        </header>
        <form onSubmit={handleSubmit}>
          <div className="login-fields">
            <label className="form-field">
              <span>E-mail</span>
              <input
                type="email"
                autoComplete="email"
                autoFocus
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="seu@email.com"
                disabled={loading}
              />
            </label>
            <label className="form-field">
              <span>Senha</span>
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="••••••••"
                disabled={loading}
              />
            </label>
            {error && <p className="login-error" role="alert">{error}</p>}
            {!error && setupRequired && <p className="login-setup-notice">Nenhum usuário inicial foi criado. Use <code>npm run admin:create</code> localmente ou <code>npm run admin:create -- --remote</code> para cadastrar o primeiro administrador.</p>}
          </div>
          <footer className="login-footer">
            <button
              type="submit"
              className="primary-button"
              disabled={loading}
            >
              {loading ? (
                <>
                  <span className="spinner" aria-hidden="true" />
                  Entrando...
                </>
              ) : (
                <>
                  <Icon name="login" size={16} /> Entrar
                </>
              )}
            </button>
          </footer>
        </form>
      </section>
    </div>
  )
}