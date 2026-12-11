import { useState } from 'react'
import Icon from './Icon.jsx'

export default function Login({ onLogin }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')

    if (!email.trim()) {
      setError('Digite o e-mail.')
      return
    }
    if (!password) {
      setError('Digite a senha.')
      return
    }

    setLoading(true)
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Erro no login')
      
      localStorage.setItem('megazap-token', data.token)
      onLogin(data.user.email, password)
    } catch (err) {
      setError(err.message || 'Erro ao fazer login')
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