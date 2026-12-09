import { useMemo, useState } from 'react'
import Icon from './Icon.jsx'
import { sendTemplateMessage } from '../services/gupshupTest.js'

function getParameterIndexes(message = '') {
  return [...new Set([...message.matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map((match) => Number(match[1])))].sort((a, b) => a - b)
}

export default function StartChatModal({
  contact, templates, templatesLoadError = '', departments = [], operatorName, onClose, onManageTemplates, onSent,
}) {
  const approvedTemplates = useMemo(() => templates.filter((template) => (
    template.status?.toLowerCase() === 'aprovado' && template.gupshupId?.trim()
  )), [templates])
  const [templateRecordId, setTemplateRecordId] = useState('')
  const [templateSearch, setTemplateSearch] = useState('')
  const [departmentFilter, setDepartmentFilter] = useState('all')
  const [params, setParams] = useState([])
  const [postbackTextsInput, setPostbackTextsInput] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const template = approvedTemplates.find((item) => String(item.id) === templateRecordId)
  const normalizedSearch = templateSearch.trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const filteredTemplates = approvedTemplates.filter((item) => {
    const searchable = `${item.name} ${item.message} ${item.category || ''}`.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    if (normalizedSearch && !searchable.includes(normalizedSearch)) return false
    if (departmentFilter === 'all') return true
    const department = departments.find((entry) => String(entry.id) === departmentFilter)
    const associatedDepartments = (item.departmentIds || (item.departmentId ? [item.departmentId] : [])).map(String)
    return associatedDepartments.includes(departmentFilter) || (!associatedDepartments.length && item.department === department?.name)
  })
  const parameterIndexes = getParameterIndexes(template?.message)
  const destination = String(contact.phone || '').replace(/\D/g, '')
  const previewText = template?.message?.replace(/\{\{\s*(\d+)\s*\}\}/g, (_match, number) => (
    params[parameterIndexes.indexOf(Number(number))] || `{{${number}}}`
  ))

  async function submit(event) {
    event.preventDefault()
    setError('')
    if (!destination || destination.length < 8 || destination.length > 15) {
      setError('O contato precisa ter um número de WhatsApp válido com código do país.')
      return
    }
    if (!template) {
      setError('Cadastre e selecione um template aprovado com ID da Gupshup.')
      return
    }
    if (params.some((value) => !value.trim())) {
      setError('Preencha todos os parâmetros do template.')
      return
    }

    let postbackTexts = []
    if (postbackTextsInput.trim()) {
      try {
        postbackTexts = JSON.parse(postbackTextsInput)
      } catch {
        setError('Os textos dos botões devem estar em JSON válido.')
        return
      }
      if (!Array.isArray(postbackTexts) || postbackTexts.some((item) => (
        !item || !Number.isInteger(item.index) || typeof item.text !== 'string'
      ))) {
        setError('Use uma lista JSON com objetos contendo index e text para os botões.')
        return
      }
    }

    setSending(true)
    try {
      const snapshot = await sendTemplateMessage({
        destination,
        name: contact.name,
        templateId: template.gupshupId.trim(),
        params: params.map((value) => value.trim()),
        previewText,
        postbackTexts,
        operatorName,
      })
      onSent(snapshot)
    } catch (sendError) {
      setError(sendError.message)
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !sending) onClose() }}>
      <section className="modal-card template-picker-modal" role="dialog" aria-modal="true" aria-labelledby="start-chat-title">
        <header className="modal-header">
          <div><span className="modal-icon"><Icon name="message" size={19} /></span><div><h2 id="start-chat-title">Enviar mensagem template</h2><p>Selecione uma mensagem para {contact.name}.</p></div></div>
          <button className="icon-button close-modal" onClick={onClose} aria-label="Fechar" disabled={sending}>×</button>
        </header>
        {!template ? <div className="template-picker">
          <label className="form-field">
            <span>Buscar mensagem template</span>
            <div className="template-search-field"><input autoFocus value={templateSearch} onChange={(event) => setTemplateSearch(event.target.value)} placeholder="Pesquisar..." /><Icon name="search" size={18} /></div>
          </label>
          <label className="form-field">
            <span>Filtrar por setor</span>
            <select value={departmentFilter} onChange={(event) => setDepartmentFilter(event.target.value)}>
              <option value="all">Todos os setores</option>
              {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
            </select>
          </label>
          {templatesLoadError && <p className="start-chat-error" role="alert">Falha ao carregar templates da Gupshup: {templatesLoadError}</p>}
          <div className="template-picker-list">
            {filteredTemplates.map((item) => {
              const names = departments.filter((department) => (item.departmentIds || (item.departmentId ? [item.departmentId] : [])).map(String).includes(String(department.id))).map((department) => department.name)
              if (names.length === 0 && item.department) names.push(item.department)
              return <button type="button" className="template-picker-option" key={item.id} onClick={() => { setTemplateRecordId(String(item.id)); setParams([]); setError('') }}>
                <span className="template-picker-meta"><strong>{item.category || 'TEMPLATE'}</strong><span>{names.length ? names.join(' · ') : 'Sem setor associado'}</span></span>
                <strong className="template-picker-name">{item.name}</strong>
                <span className="template-picker-body">{item.message}</span>
                <span className="template-picker-language">{item.language || 'Português (BR)'}</span>
              </button>
            })}
            {filteredTemplates.length === 0 && <div className="template-picker-empty">{approvedTemplates.length ? 'Nenhum template encontrado para este filtro.' : 'Não há templates aprovados com ID da Gupshup.'}</div>}
          </div>
          {!approvedTemplates.length && <div className="template-required-note"><strong>Nenhum template pronto para envio</strong><span>Cadastre um template aprovado na Gupshup, com o ID correspondente.</span><button type="button" className="secondary-button" onClick={onManageTemplates}>Cadastrar template</button></div>}
          <footer className="modal-footer"><button type="button" className="secondary-button" onClick={onClose}>Cancelar</button></footer>
        </div> : <form onSubmit={submit}>
          <div className="modal-fields">
            <button type="button" className="template-picker-back" onClick={() => { setTemplateRecordId(''); setParams([]); setError('') }}><Icon name="chevron" size={15} /> Voltar à lista de templates</button>
            <label className="form-field">
              <span>WhatsApp do contato</span>
              <input value={contact.phone || ''} readOnly />
            </label>
            <div className="template-preview"><strong>{template.name}</strong><span>{template.gupshupId}</span></div>
            {template && parameterIndexes.map((index, position) => (
              <label className="form-field" key={index}>
                <span>Parâmetro {`{{${index}}}`}</span>
                <input
                  required
                  value={params[position] || ''}
                  onChange={(event) => setParams((current) => {
                    const next = [...current]
                    next[position] = event.target.value
                    return next
                  })}
                  placeholder={`Valor para {{${index}}}`}
                />
              </label>
            ))}
            {template && <label className="form-field">
              <span>Textos de retorno dos botões (opcional)</span>
              <textarea
                rows="2"
                value={postbackTextsInput}
                onChange={(event) => setPostbackTextsInput(event.target.value)}
                placeholder={'[{"index":0,"text":"Quero saber mais"}]'}
              />
            </label>}
            {template?.message && <div className="template-preview"><strong>Prévia</strong><span>{previewText}</span></div>}
          </div>
          {error && <p className="start-chat-error" role="alert">{error}</p>}
          <p className="modal-footnote">O número e os parâmetros serão enviados ao template pelo backend. A janela de atendimento começa após a resposta do contato.</p>
          <footer className="modal-footer">
            <button type="button" className="secondary-button" onClick={onClose} disabled={sending}>Cancelar</button>
            <button type="submit" className="primary-button" disabled={!template || sending}>
              <Icon name="send" size={16} />{sending ? 'Enviando...' : 'Enviar template'}
            </button>
          </footer>
        </form>}
      </section>
    </div>
  )
}
