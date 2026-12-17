import { useState } from 'react'
import Icon from './Icon.jsx'
import { login } from '../services/auth.js'
import '../login.css'

export default function Login({ onLogin, initialError = '', setupRequired = false }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [rememberMe, setRememberMe] = useState(false)
  const [error, setError] = useState(initialError)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      const result = await login({ email, password, rememberMe })
      onLogin(result.user)
    } catch (loginError) {
      setError(loginError.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="login-page">
      <aside className="login-showcase">
        <img className="login-showcase-photo" src="/login-hero.jpg" alt="Mulher usando um laptop durante o trabalho." />
        <a className="login-brand" href="/" aria-label="HaleChat">
          <img src="/favicon.png" alt="" />
          <span>HaleChat</span>
        </a>
        <div className="login-showcase-copy">
          <span className="login-showcase-eyebrow">ATENDIMENTO CONECTADO</span>
          <h2>Conversas bem cuidadas aproximam pessoas.</h2>
          <p>Reúna sua equipe, organize os atendimentos e acompanhe cada oportunidade em um só lugar.</p>
        </div>
        <p className="login-group-credit">By Group Hale</p>
      </aside>
      <section className="login-content" aria-labelledby="login-title">
        <form className="login-form-card" onSubmit={handleSubmit}>
          <header className="login-form-heading">
            <span>Bem-vindo de volta</span>
            <h1 id="login-title">Entrar</h1>
            <p>Acesse sua conta HaleChat para continuar.</p>
          </header>
          <div className="login-form-fields">
            <label className="login-input-field">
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
            <label className="login-input-field">
              <span>Senha</span>
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Digite sua senha"
                disabled={loading}
              />
            </label>
            <label className="login-remember">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(event) => setRememberMe(event.target.checked)}
                disabled={loading}
              />
              <span>Lembrar de mim</span>
            </label>
            {error && <p className="login-error" role="alert">{error}</p>}
            {!error && setupRequired && <p className="login-setup-notice">Nenhum usuário inicial foi criado. Use <code>npm run admin:create</code> localmente ou <code>npm run admin:create -- --remote</code> para cadastrar o primeiro administrador.</p>}
            <button type="submit" className="login-submit" disabled={loading}>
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
          </div>
        </form>
      </section>
    </main>
  )
}