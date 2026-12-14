import { useEffect, useState } from 'react'
import Icon from './Icon.jsx'
import { createUser, getUsers } from '../services/auth.js'

const emptyForm = { name: '', email: '', password: '', role: 'user' }

export default function UserManagementPage() {
  const [users, setUsers] = useState([])
  const [form, setForm] = useState(emptyForm)
  const [formOpen, setFormOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    let active = true
    getUsers()
      .then((result) => {
        if (active) setUsers(result)
      })
      .catch((loadError) => {
        if (active) setError(`Não foi possível carregar os usuários: ${loadError.message}`)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  async function submit(event) {
    event.preventDefault()
    setError('')
    setSuccess('')
    setSaving(true)
    try {
      const created = await createUser(form)
      setUsers((current) => [...current, created].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')))
      setForm(emptyForm)
      setFormOpen(false)
      setSuccess(`Usuário ${created.name} criado com sucesso.`)
    } catch (createError) {
      setError(createError.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="management-page">
      <section className="management-content">
        <div className="management-intro">
          <div className="management-description"><span className="page-icon"><Icon name="users" size={20} /></span><div><h2>Usuários</h2><p>Gerencie quem pode acessar a plataforma.</p></div></div>
          <button type="button" className="primary-button" onClick={() => { setError(''); setSuccess(''); setFormOpen((open) => !open) }}>
            <Icon name="plus" size={17} />{formOpen ? 'Cancelar' : 'Adicionar usuário'}
          </button>
        </div>

        {error && <p className="login-error" role="alert">{error}</p>}
        {success && <p className="user-management-success" role="status">{success}</p>}

        {formOpen && (
          <form className="user-management-form modal-fields" onSubmit={submit}>
            <label className="form-field"><span>Nome</span><input required maxLength={100} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} autoComplete="name" /></label>
            <label className="form-field"><span>E-mail</span><input required type="email" maxLength={254} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} autoComplete="email" /></label>
            <label className="form-field"><span>Senha (mínimo 12 caracteres)</span><input required type="password" minLength={12} maxLength={72} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} autoComplete="new-password" /></label>
            <label className="form-field"><span>Perfil</span><select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}><option value="user">Usuário</option><option value="admin">Administrador</option></select></label>
            <footer className="user-management-form-actions modal-footer"><button type="submit" className="primary-button" disabled={saving}>{saving ? 'Salvando...' : 'Criar usuário'}</button></footer>
          </form>
        )}

        <div className="user-management-list" aria-live="polite">
          {loading ? <p>Carregando usuários...</p> : users.length ? users.map((user) => (
            <article className="record-card" key={user.id}>
              <span className="group-icon group-blue"><Icon name="users" size={19} /></span>
              <div className="record-main"><strong>{user.name}</strong><span>{user.email}</span></div>
              <span className="role-pill">{user.role === 'admin' ? 'Administrador' : 'Usuário'}</span>
            </article>
          )) : <p>Nenhum usuário cadastrado.</p>}
        </div>
      </section>
    </div>
  )
}
