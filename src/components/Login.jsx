import { useState } from 'react'
import { login } from '../services/auth.js'
import '../login.css'

function FieldIcon({ name }) {
  const paths = {
    email: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>,
    lock: <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></>,
    eye: <><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" /><circle cx="12" cy="12" r="2.5" /></>,
    globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" /></>,
    shield: <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></>,
    check: <><circle cx="12" cy="12" r="9" /><path d="m8 12 2.5 2.5L16 9" /></>,
    sparkle: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z" /><path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z" /></>,
    whatsapp: <><path d="M20 11.5a8.3 8.3 0 0 1-12.2 7.3L3 20l1.2-4.5A8.3 8.3 0 1 1 20 11.5Z" /><path d="M8 8.5c.6 2.6 2.3 4.3 5.1 5.2l1.1-1 2 .9-.3 1.7c-.2.5-.8.8-1.4.7-3.7-.7-6.5-3.4-7.3-7.1-.1-.7.3-1.3.8-1.4l1.7-.3.8 2-1 1.1" /></>,
  }

  return (
    <svg className={`login-form-icon login-form-icon-${name}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  )
}

export default function Login({ onLogin, initialError = '', setupRequired = false }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [rememberMe, setRememberMe] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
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
        <img className="login-showcase-photo" src="/login-showcase.png" alt="" />
        <a className="login-brand" href="/" aria-label="HaleChat">
          <img src="/favicon.png" alt="" />
          <span>HaleChat</span>
        </a>

        <div className="login-chat-preview" aria-hidden="true">
          <div className="login-chat-heading"><FieldIcon name="whatsapp" /> WhatsApp</div>
          <div className="login-chat-contact">
            <span className="login-chat-avatar">MS</span>
            <span><strong>Mariana Silva</strong><small><i /> Online</small></span>
          </div>
          <div className="login-chat-message">
            <span className="login-chat-avatar login-chat-avatar-small">M</span>
            <span className="login-chat-bubble"><i /><i /><i /></span>
          </div>
          <div className="login-chat-ai"><FieldIcon name="sparkle" /> IA: Resposta gerada</div>
          <div className="login-chat-message login-chat-last">
            <span className="login-chat-avatar login-chat-avatar-small">M</span>
            <span className="login-chat-bubble login-chat-reply">Tempo de resposta: &lt; 1 min</span>
          </div>
        </div>

        <div className="login-showcase-copy">
          <h2>Atendimento inteligente que escala suas vendas.</h2>
          <ul className="login-benefits">
            <li><FieldIcon name="check" /> Caixa de entrada unificada e multicanal</li>
            <li><FieldIcon name="check" /> Automação e respostas com IA em segundos</li>
            <li><FieldIcon name="check" /> CRM e métricas da equipe em tempo real</li>
          </ul>
        </div>
        <p className="login-group-credit"><span aria-hidden="true">⌁</span> By Group Hale</p>
      </aside>

      <section className="login-content" aria-labelledby="login-title">
        <nav className="login-utility-nav" aria-label="Preferências e suporte">
          <span className="login-language"><FieldIcon name="globe" /> PT-BR <span aria-hidden="true">⌄</span></span>
          <span className="login-support">Suporte</span>
        </nav>

        <form className="login-form-card" onSubmit={handleSubmit}>
          <header className="login-form-heading">
            <span>Bem-vindo ao HaleChat</span>
            <h1 id="login-title">Acesse sua conta</h1>
          </header>

          <div className="login-form-fields">
            <button type="button" className="login-google-button" disabled title="Login com Google ainda não está configurado">
              <span className="login-google-mark" aria-hidden="true">G</span>
              Continuar com Google
            </button>

            <div className="login-divider"><span>ou entre com e-mail</span></div>

            <label className="login-input-field">
              <span>E-mail</span>
              <span className="login-input-wrap">
                <FieldIcon name="email" />
                <input
                  type="email"
                  autoComplete="email"
                  autoFocus
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="nome@empresa.com.br"
                  disabled={loading}
                />
              </span>
            </label>

            <label className="login-input-field">
              <span>Senha</span>
              <span className="login-input-wrap">
                <FieldIcon name="lock" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="••••••••"
                  disabled={loading}
                />
                <button
                  type="button"
                  className="login-password-toggle"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  disabled={loading}
                >
                  <FieldIcon name="eye" />
                </button>
              </span>
            </label>

            <div className="login-form-options">
              <label className="login-remember">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(event) => setRememberMe(event.target.checked)}
                  disabled={loading}
                />
                <span>Lembrar dispositivo</span>
              </label>
              <span className="login-text-link">Esqueceu a senha?</span>
            </div>

            {error && <p className="login-form-error" role="alert">{error}</p>}
            {!error && setupRequired && <p className="login-setup-notice">Nenhum usuário inicial foi criado. Use <code>npm run admin:create</code> localmente ou <code>npm run admin:create -- --remote</code> para cadastrar o primeiro administrador.</p>}

            <button type="submit" className="login-submit" disabled={loading}>
              {loading ? (
                <>
                  <span className="spinner" aria-hidden="true" />
                  Entrando
                </>
              ) : 'Entrar'}
            </button>
          </div>

          <p className="login-demo-copy">Ainda não tem uma conta? <span className="login-text-link">Solicitar demonstração</span></p>
        </form>

        <p className="login-security"><FieldIcon name="shield" /> Conexão segura · Compatível com LGPD</p>
      </section>
    </main>
  )
}
