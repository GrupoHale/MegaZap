import { useState } from 'react'
import Icon from './Icon.jsx'
import { normalizeQuickReplyShortcut } from '../utils/quickReplies.js'

const fieldsByPage = {
  contacts: [
    { name: 'name', label: 'Nome completo', placeholder: 'Ex.: Mariana Costa', required: true },
    { name: 'phone', label: 'Telefone / WhatsApp', placeholder: '(00) 00000-0000', required: true },
    { name: 'email', label: 'E-mail', placeholder: 'nome@email.com', type: 'email' },
  ],
  companies: [
    { name: 'name', label: 'Nome da empresa', placeholder: 'Ex.: Mega Rastreamento', required: true },
    { name: 'description', label: 'Descrição (opcional)', placeholder: 'Atividade ou observação sobre a empresa' },
  ],
  queues: [
    { name: 'name', label: 'Nome da fila', placeholder: 'Ex.: Comercial', required: true },
    { name: 'description', label: 'Descrição', placeholder: 'Qual o objetivo desta fila?' },
    { name: 'color', label: 'Identificação', type: 'select', options: [['blue', 'Azul'], ['navy', 'Azul-marinho'], ['orange', 'Laranja'], ['purple', 'Roxo']] },
  ],
  departments: [
    { name: 'name', label: 'Nome do setor', placeholder: 'Ex.: Comercial', required: true },
    { name: 'description', label: 'Descrição', placeholder: 'Descreva as responsabilidades do setor' },
  ],
  operators: [
    { name: 'name', label: 'Nome completo', placeholder: 'Ex.: Ana Carolina', required: true },
    { name: 'email', label: 'E-mail de acesso', placeholder: 'nome@empresa.com', type: 'email', required: true },
    { name: 'password', label: 'Senha de acesso (mínimo 6 caracteres)', type: 'password', autoComplete: 'new-password', minLength: 6, maxLength: 72, required: true },
    { name: 'role', label: 'Perfil', type: 'select', options: [['Operador', 'Operador'], ['Supervisor', 'Supervisor'], ['Administrador', 'Administrador']] },
  ],
  quickReplies: [
    { name: 'title', label: 'Nome da mensagem', placeholder: 'Ex.: Boas-vindas', required: true },
    { name: 'shortcut', label: 'Atalho', placeholder: '/boasvindas', required: true },
    { name: 'message', label: 'Mensagem', placeholder: 'Digite o conteúdo da resposta rápida...', type: 'textarea', required: true },
  ],
  templates: [
    { name: 'name', label: 'Nome do template', placeholder: 'Ex.: confirmação_pedido', required: true },
    { name: 'gupshupId', label: 'ID do template na Gupshup', placeholder: 'ID do template na plataforma' },
    { name: 'category', label: 'Categoria', type: 'select', options: [['UTILITY', 'Utilidade'], ['MARKETING', 'Marketing'], ['AUTHENTICATION', 'Autenticação']] },
    { name: 'language', label: 'Idioma', type: 'select', options: [['Português (BR)', 'Português (BR)'], ['English', 'English'], ['Español', 'Español']] },
    { name: 'status', label: 'Status na Gupshup', type: 'select', options: [['Rascunho', 'Rascunho'], ['Aprovado', 'Aprovado']] },
    { name: 'message', label: 'Conteúdo da mensagem', placeholder: 'Use {{1}}, {{2}} para variáveis...', type: 'textarea', required: true },
  ],
}

function formatPhone(value) {
  let digits = String(value || '').replace(/\D/g, '')
  if (digits.startsWith('55') && digits.length > 11) digits = digits.slice(2)
  digits = digits.slice(0, 11)
  if (!digits) return ''
  const areaCode = digits.slice(0, 2)
  const subscriber = digits.slice(2)
  if (digits.length <= 2) return `(${areaCode}`
  if (subscriber.length <= 4) return `(${areaCode}) ${subscriber}`
  if (digits.length <= 10) return `(${areaCode}) ${subscriber.slice(0, 4)}-${subscriber.slice(4)}`
  return `(${areaCode}) ${subscriber.slice(0, 5)}-${subscriber.slice(5)}`
}

export default function Modal({ page, title, onClose, onSubmit, initialValues = {}, contacts = [], operators = [], departments = [], isSaving = false }) {
  const [values, setValues] = useState(() => ({ ...initialValues }))
  const [contactSearch, setContactSearch] = useState('')
  const [operatorSearch, setOperatorSearch] = useState('')
  const [departmentSearch, setDepartmentSearch] = useState('')
  const fields = (fieldsByPage[page] || []).filter((field) => (
    !(page === 'operators' && field.name === 'password' && initialValues.id)
  ))
  const colors = ['blue', 'navy', 'orange', 'purple']
  const normalizedContactSearch = contactSearch.trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const matchingContacts = normalizedContactSearch.length < 2 ? [] : contacts.filter((contact) => (
    String(contact.name || '').toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(normalizedContactSearch)
  ))
  const selectedContacts = contacts.filter((contact) => (values.contactIds || []).some((id) => String(id) === String(contact.id)))
  const availableMatches = matchingContacts.filter((contact) => !selectedContacts.some((selected) => String(selected.id) === String(contact.id)))
  const filteredContacts = availableMatches.slice(0, 50)
  const filteredOperators = operators.filter((operator) => `${operator.name} ${operator.email}`.toLocaleLowerCase('pt-BR').includes(operatorSearch.trim().toLocaleLowerCase('pt-BR')))
  const selectedOperators = operators.filter((operator) => (values.operatorIds || []).map(String).includes(String(operator.id)))
  const filteredDepartments = departments.filter((department) => department.name.toLocaleLowerCase('pt-BR').includes(departmentSearch.trim().toLocaleLowerCase('pt-BR')))
  const selectedDepartments = departments.filter((department) => (values.departmentIds || []).map(String).includes(String(department.id)))

  function submit(event) {
    event.preventDefault()
    const record = { ...values }
    if (page === 'companies') record.contactIds = (values.contactIds || []).map(String)
    if (page === 'quickReplies') record.shortcut = normalizeQuickReplyShortcut(record.shortcut)
    if (page === 'contacts' || page === 'operators') {
      record.initials = record.name.split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()
      record.color = initialValues.color || colors[Math.floor(Math.random() * colors.length)]
    }
    if (page === 'queues') {
      record.operators = 0
      record.active = 0
    }
    if (page === 'departments') {
      record.operatorIds = (values.operatorIds || []).map(String)
      record.queueName = String(values.name).trim()
    }
    if (page === 'templates') record.departmentIds = (values.departmentIds || []).map(String)
    onSubmit(record)
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (!isSaving && event.target === event.currentTarget) onClose() }}>
      <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <header className="modal-header"><div><span className="modal-icon"><Icon name="plus" size={19} /></span><div><h2 id="modal-title">{title}</h2><p>Preencha as informações abaixo.</p></div></div><button className="icon-button close-modal" onClick={onClose} aria-label="Fechar" disabled={isSaving}>×</button></header>
        <form onSubmit={submit}>
          <div className="modal-fields">
            {fields.map((field) => (
              <label className="form-field" key={field.name}>
                <span>{field.label}{(field.required || (page === 'templates' && field.name === 'gupshupId' && (values.status || 'Rascunho') === 'Aprovado')) && <i> *</i>}</span>
                {field.type === 'select' ? (
                  <select required={field.required} value={values[field.name] || field.options[0][0]} onChange={(event) => setValues({ ...values, [field.name]: event.target.value })}>
                    {field.options.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
                  </select>
                ) : field.type === 'textarea' ? (
                  <textarea rows="4" required={field.required} placeholder={field.placeholder} value={values[field.name] || ''} onChange={(event) => setValues({ ...values, [field.name]: event.target.value })} />
                ) : (
                  <input type={page === 'contacts' && field.name === 'phone' ? 'tel' : (field.type || 'text')} inputMode={page === 'contacts' && field.name === 'phone' ? 'numeric' : undefined} minLength={field.minLength} maxLength={page === 'contacts' && field.name === 'phone' ? 15 : field.maxLength} autoComplete={field.autoComplete} required={field.required || (page === 'templates' && field.name === 'gupshupId' && (values.status || 'Rascunho') === 'Aprovado')} placeholder={field.placeholder} value={page === 'contacts' && field.name === 'phone' ? formatPhone(values[field.name]) : page === 'quickReplies' && field.name === 'shortcut' ? normalizeQuickReplyShortcut(values[field.name]) : (values[field.name] || '')} onChange={(event) => setValues({ ...values, [field.name]: page === 'contacts' && field.name === 'phone' ? event.target.value.replace(/\D/g, '').slice(0, 11) : page === 'quickReplies' && field.name === 'shortcut' ? normalizeQuickReplyShortcut(event.target.value) : event.target.value })} />
                )}
              </label>
            ))}
            {page === 'companies' && (
              <div className="form-field company-contact-picker">
                <span>Contatos associados</span>
                {contacts.length ? <>
                  <div className="company-contact-search">
                    <div className="company-contact-searchbox" aria-label="Contatos selecionados e busca">
                      <div className="company-contact-selected">
                        {selectedContacts.map((contact) => <span className="company-contact-chip" key={contact.id} title={contact.name}>
                          <span>{contact.name}</span>
                          <button type="button" aria-label={`Remover ${contact.name}`} onClick={() => setValues({ ...values, contactIds: (values.contactIds || []).filter((id) => String(id) !== String(contact.id)) })}>×</button>
                        </span>)}
                      </div>
                      <input autoFocus type="search" value={contactSearch} onChange={(event) => setContactSearch(event.target.value)} placeholder="Digite pelo menos 2 caracteres" aria-label="Buscar contato pelo nome" />
                    </div>
                  </div>
                  <p className="company-contact-count">{selectedContacts.length} associados{normalizedContactSearch.length >= 2 ? ` - ${availableMatches.length} contato(s) disponivel(is)` : ' - busque um contato para associar'}</p>
                  {normalizedContactSearch.length >= 2 ? <div className="company-contact-list">
                    {filteredContacts.map((contact) => {
                      return <label key={contact.id} className="company-contact-option">
                        <input type="checkbox" onChange={(event) => {
                          const current = (values.contactIds || []).map(String)
                          const next = event.target.checked
                            ? [...new Set([...current, String(contact.id)])]
                            : current.filter((id) => id !== String(contact.id))
                          setValues({ ...values, contactIds: next })
                        }} />
                        <span><strong>{contact.name}</strong><small>{contact.phone}</small></span>
                      </label>
                    })}
                    {filteredContacts.length === 0 && <p className="company-contact-empty">Nenhum contato encontrado com esse nome.</p>}
                    {availableMatches.length > filteredContacts.length && <p className="company-contact-empty">Mostrando os primeiros 50 resultados. Refine a busca para encontrar um contato especifico.</p>}
                  </div> : <p className="company-contact-empty">Digite pelo menos 2 caracteres para buscar contatos.</p>}
                </> : <p className="modal-footnote">Cadastre contatos antes de associá-los a uma empresa.</p>}
              </div>
            )}
            {page === 'departments' && (
              <div className="form-field company-contact-picker">
                <span>Operadores associados</span>
                {operators.length ? <>
                  <div className="company-contact-search">
                    <div className="company-contact-searchbox" aria-label="Operadores associados e busca">
                      <div className="company-contact-selected">
                        {selectedOperators.map((operator) => <span className="company-contact-chip" key={operator.id} title={operator.name}>
                          <span>{operator.name}</span>
                          <button type="button" aria-label={`Remover ${operator.name}`} onClick={() => setValues({ ...values, operatorIds: (values.operatorIds || []).filter((id) => String(id) !== String(operator.id)) })}>×</button>
                        </span>)}
                      </div>
                      <input type="search" value={operatorSearch} onChange={(event) => setOperatorSearch(event.target.value)} placeholder="Buscar operador pelo nome ou e-mail" aria-label="Buscar operadores para associar" />
                    </div>
                  </div>
                  <p className="company-contact-count">{selectedOperators.length} operador(es) associado(s)</p>
                  <div className="company-contact-list">
                    {filteredOperators.map((operator) => <label key={operator.id} className="company-contact-option">
                      <input type="checkbox" checked={(values.operatorIds || []).map(String).includes(String(operator.id))} onChange={(event) => {
                        const current = (values.operatorIds || []).map(String)
                        const next = event.target.checked ? [...new Set([...current, String(operator.id)])] : current.filter((id) => id !== String(operator.id))
                        setValues({ ...values, operatorIds: next })
                      }} />
                      <span><strong>{operator.name}</strong><small>{operator.email} · {operator.role}</small></span>
                    </label>)}
                    {!filteredOperators.length && <p className="company-contact-empty">Nenhum operador encontrado.</p>}
                  </div>
                </> : <p className="modal-footnote">Cadastre operadores antes de associá-los a um setor.</p>}
              </div>
            )}
            {page === 'templates' && (
              <div className="form-field company-contact-picker">
                <span>Setores associados</span>
                {departments.length ? <>
                  <div className="company-contact-search">
                    <div className="company-contact-searchbox" aria-label="Setores associados e busca">
                      <div className="company-contact-selected">
                        {selectedDepartments.map((department) => <span className="company-contact-chip" key={department.id} title={department.name}>
                          <span>{department.name}</span>
                          <button type="button" aria-label={`Remover ${department.name}`} onClick={() => setValues({ ...values, departmentIds: (values.departmentIds || []).filter((id) => String(id) !== String(department.id)) })}>×</button>
                        </span>)}
                      </div>
                      <input type="search" value={departmentSearch} onChange={(event) => setDepartmentSearch(event.target.value)} placeholder="Buscar setor" aria-label="Buscar setores para associar" />
                    </div>
                  </div>
                  <p className="company-contact-count">{selectedDepartments.length} setor(es) associado(s)</p>
                  <div className="company-contact-list">
                    {filteredDepartments.map((department) => <label key={department.id} className="company-contact-option">
                      <input type="checkbox" checked={(values.departmentIds || []).map(String).includes(String(department.id))} onChange={(event) => {
                        const current = (values.departmentIds || []).map(String)
                        const next = event.target.checked ? [...new Set([...current, String(department.id)])] : current.filter((id) => id !== String(department.id))
                        setValues({ ...values, departmentIds: next })
                      }} />
                      <span><strong>{department.name}</strong><small>{department.description}</small></span>
                    </label>)}
                    {!filteredDepartments.length && <p className="company-contact-empty">Nenhum setor encontrado.</p>}
                  </div>
                </> : <p className="modal-footnote">Cadastre setores antes de associá-los aos templates.</p>}
              </div>
            )}
          </div>
          {page === 'templates' && <p className="modal-footnote">Só marque como aprovado depois que a Gupshup aprovar o template. Para iniciar chats, cadastre também o ID informado pela Gupshup.</p>}
          <footer className="modal-footer"><button type="button" className="secondary-button" onClick={onClose} disabled={isSaving}>Cancelar</button><button type="submit" className="primary-button" disabled={isSaving}><Icon name="plus" size={16} />{isSaving ? 'Salvando...' : title}</button></footer>
        </form>
      </section>
    </div>
  )
}
