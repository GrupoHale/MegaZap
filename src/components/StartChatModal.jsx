import { useMemo, useState } from 'react'
import Icon from './Icon.jsx'
import { sendTemplateMessage } from '../services/gupshupTest.js'

function getParameterIndexes(message = '') {
  return [...new Set([...message.matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map((match) => Number(match[1])))].sort((a, b) => a - b)
}

export default function StartChatModal({ contact, templates, onClose, onManageTemplates, onSent }) {
  const approvedTemplates = useMemo(() => templates.filter((template) => (
    template.status?.toLowerCase() === 'aprovado' && template.gupshupId?.trim()
  )), [templates])
  const [templateRecordId, setTemplateRecordId] = useState(String(approvedTemplates[0]?.id || ''))
  const [params, setParams] = useState([])
  const [postbackTextsInput, setPostbackTextsInput] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const template = approvedTemplates.find((item) => String(item.id) === templateRecordId)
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
      await sendTemplateMessage({
        destination,
        name: contact.name,
        templateId: template.gupshupId.trim(),
        params: params.map((value) => value.trim()),
        previewText,
        postbackTexts,
      })
      onSent()
    } catch (sendError) {
      setError(sendError.message)
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !sending) onClose() }}>
      <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="start-chat-title">
        <header className="modal-header">
          <div><span className="modal-icon"><Icon name="message" size={19} /></span><div><h2 id="start-chat-title">Iniciar chat com {contact.name}</h2><p>Envie um template aprovado para abrir a conversa.</p></div></div>
          <button className="icon-button close-modal" onClick={onClose} aria-label="Fechar" disabled={sending}>×</button>
        </header>
        <form onSubmit={submit}>
          <div className="modal-fields">
            <label className="form-field">
              <span>WhatsApp do contato</span>
              <input value={contact.phone || ''} readOnly />
            </label>
            {approvedTemplates.length ? (
              <label className="form-field">
                <span>Template aprovado</span>
                <select value={templateRecordId} onChange={(event) => { setTemplateRecordId(event.target.value); setParams([]); setError('') }}>
                  {approvedTemplates.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.gupshupId}</option>)}
                </select>
              </label>
            ) : (
              <div className="template-required-note">
                <strong>Nenhum template pronto para envio</strong>
                <span>Cadastre um template aprovado na Gupshup, com o ID correspondente, na seção Templates.</span>
                <button type="button" className="secondary-button" onClick={onManageTemplates}>Cadastrar template</button>
              </div>
            )}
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
        </form>
      </section>
    </div>
  )
}
