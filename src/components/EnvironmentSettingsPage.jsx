import { useState } from 'react'
import Icon from './Icon.jsx'
import ConfirmDeleteHolidayModal from './ConfirmDeleteHolidayModal.jsx'
import {
  getEnvironmentSettingsValidationError,
  messageTypes,
  normalizeEnvironmentSettings,
  weekdays,
} from '../utils/environmentSettings.js'

const timezones = [
  ['America/Sao_Paulo', 'Brasília (UTC-03:00)'],
  ['America/Manaus', 'Manaus (UTC-04:00)'],
  ['America/Rio_Branco', 'Rio Branco (UTC-05:00)'],
  ['America/Noronha', 'Fernando de Noronha (UTC-02:00)'],
  ['America/Belem', 'Belém'],
  ['America/Fortaleza', 'Fortaleza'],
  ['America/Recife', 'Recife'],
  ['America/Campo_Grande', 'Campo Grande'],
]

const settingsSections = [
  { key: 'businessHours', label: 'Horário de expediente', detail: 'Dias, horários e fuso' },
  { key: 'holidays', label: 'Feriados', detail: 'Datas sem atendimento' },
  { key: 'messages', label: 'Mensagens automáticas', detail: 'Respostas por situação' },
  { key: 'ai', label: 'Inteligência Artificial', detail: 'Base de conhecimento' },
]

const holidayMonthFormatter = new Intl.DateTimeFormat('pt-BR', {
  month: 'long',
  timeZone: 'UTC',
})

function groupHolidaysByMonth(holidays) {
  const groups = new Map()
  for (const holiday of holidays) {
    const [year, month, day] = holiday.date.split('-')
    const key = month
    if (!groups.has(key)) {
      const monthDate = new Date(`${year}-${month}-01T12:00:00Z`)
      const monthName = holidayMonthFormatter.format(monthDate)
      groups.set(key, {
        key,
        label: `${monthName[0].toLocaleUpperCase('pt-BR')}${monthName.slice(1)}`,
        holidays: [],
      })
    }
    groups.get(key).holidays.push({ ...holiday, day, isNational: holiday.id.startsWith('national-') })
  }
  return [...groups.values()]
}

export default function EnvironmentSettingsPage({ settings, onSave }) {
  const [draft, setDraft] = useState(() => normalizeEnvironmentSettings(settings))
  const [activeSection, setActiveSection] = useState('businessHours')
  const [activeMessageType, setActiveMessageType] = useState(messageTypes[0].key)
  const [holidayForm, setHolidayForm] = useState({ date: '', name: '' })
  const [holidayToDelete, setHolidayToDelete] = useState(null)
  const [messageDrafts, setMessageDrafts] = useState(() => Object.fromEntries(messageTypes.map(({ key }) => [key, ''])))
  const [editingMessage, setEditingMessage] = useState(null)
  const [openMessageMenu, setOpenMessageMenu] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const holidayGroups = groupHolidaysByMonth(draft.holidays)

  function addHoliday() {
    const name = holidayForm.name.trim()
    if (!holidayForm.date || !name) return
    if (draft.holidays.some((holiday) => holiday.date === holidayForm.date)) {
      setError('Já existe um feriado cadastrado nessa data.')
      return
    }
    setDraft((current) => ({
      ...current,
      holidays: [...current.holidays, { id: crypto.randomUUID(), date: holidayForm.date, name }]
        .sort((left, right) => left.date.localeCompare(right.date)),
    }))
    setHolidayForm({ date: '', name: '' })
    setError('')
    setSuccess('')
  }

  function deleteHoliday() {
    setDraft((current) => ({
      ...current,
      holidays: current.holidays.filter((item) => item.id !== holidayToDelete.id),
    }))
    setHolidayToDelete(null)
    setSuccess('')
  }

  function updateSchedule(day, change) {
    setDraft((current) => ({
      ...current,
      businessHours: {
        ...current.businessHours,
        [day]: { ...current.businessHours[day], ...change },
      },
    }))
    setSuccess('')
  }

  function updateMessage(type, index, text) {
    setDraft((current) => ({
      ...current,
      messages: {
        ...current.messages,
        [type]: current.messages[type].map((message, itemIndex) => itemIndex === index ? text : message),
      },
    }))
    setSuccess('')
  }

  function saveEditedMessage(type, index) {
    if (editingMessage?.type !== type || editingMessage.index !== index) return
    const text = editingMessage.text.trim()
    if (!text) {
      setError('A mensagem não pode ficar vazia.')
      return
    }
    updateMessage(type, index, text)
    setEditingMessage(null)
    setError('')
  }

  function deleteMessage(type, index) {
    setDraft((current) => ({
      ...current,
      messages: {
        ...current.messages,
        [type]: current.messages[type].filter((_, itemIndex) => itemIndex !== index),
      },
    }))
    setOpenMessageMenu(null)
    setSuccess('')
  }

  function addMessage(type) {
    const text = messageDrafts[type].trim()
    if (!text) return
    if (draft.messages[type].length >= 20) {
      setError('Cada situação aceita até 20 mensagens.')
      return
    }
    setDraft((current) => ({
      ...current,
      messages: { ...current.messages, [type]: [...current.messages[type], text] },
    }))
    setMessageDrafts((current) => ({ ...current, [type]: '' }))
    setError('')
    setSuccess('')
  }

  function addMessageVariable(type, variable, messageIndex = null) {
    const appendVariable = (message) => `${message}${message && !/\s$/.test(message) ? ' ' : ''}{${variable}}`
    const editingExistingMessage = messageIndex !== null
      && editingMessage?.type === type
      && editingMessage.index === messageIndex
    const message = messageIndex === null
      ? messageDrafts[type]
      : editingExistingMessage ? editingMessage.text : draft.messages[type][messageIndex]
    if (appendVariable(message).length > 1000) {
      setError('Cada mensagem aceita até 1000 caracteres.')
      return
    }
    if (messageIndex === null) {
      setMessageDrafts((current) => ({ ...current, [type]: appendVariable(current[type]) }))
    } else if (editingExistingMessage) {
      setEditingMessage((current) => ({ ...current, text: appendVariable(current.text) }))
    } else {
      setDraft((current) => ({
        ...current,
        messages: {
          ...current.messages,
          [type]: current.messages[type].map((message, index) => (
            index === messageIndex ? appendVariable(message) : message
          )),
        },
      }))
    }
    setError('')
    setSuccess('')
  }

  function toggleMessageMenu(type, index) {
    setOpenMessageMenu((current) => (
      current?.type === type && current.index === index ? null : { type, index }
    ))
  }

  function renderMessageVariables(type, messageIndex = null) {
    return (
      <div className="automatic-message-variables" aria-label="Inserir variável na mensagem">
        <span>Inserir variável:</span>
        <button type="button" className="secondary-button" onClick={() => addMessageVariable(type, 'operador', messageIndex)}>{'{operador}'}</button>
        <button type="button" className="secondary-button" onClick={() => addMessageVariable(type, 'contato', messageIndex)}>{'{contato}'}</button>
      </div>
    )
  }

  function selectSection(section) {
    setActiveSection(section)
    setError('')
    setSuccess('')
  }

  async function save(event) {
    event.preventDefault()
    setError('')
    setSuccess('')
    if (editingMessage) {
      setError('Salve ou cancele a edição da mensagem antes de salvar as configurações.')
      return
    }
    if (holidayForm.date || holidayForm.name.trim()) {
      setError('Adicione ou limpe o feriado preenchido antes de salvar as configurações.')
      return
    }
    const validationError = getEnvironmentSettingsValidationError(draft)
    if (validationError) {
      setError(validationError)
      return
    }
    setSaving(true)
    try {
      await onSave(draft)
      setSuccess('Configurações salvas para todo o ambiente.')
    } catch (saveError) {
      setError(saveError.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="environment-settings-page">
      <div className="environment-settings-heading">
        <div>
          <span className="page-icon"><Icon name="settings" size={20} /></span>
          <div><h2>Configurações do ambiente</h2><p>Horários, feriados e mensagens automáticas compartilhados com toda a equipe.</p></div>
        </div>
      </div>

      <form className="environment-settings-form" onSubmit={save}>
        {error && <p className="login-error environment-settings-feedback" role="alert">{error}</p>}
        {success && <p className="user-management-success environment-settings-feedback" role="status">{success}</p>}

        <nav className="environment-settings-tabs" role="tablist" aria-label="Seções das configurações">
          {settingsSections.map(({ key, label, detail }) => (
            <button
              type="button"
              role="tab"
              id={`environment-tab-${key}`}
              aria-selected={activeSection === key}
              aria-controls="environment-settings-panel"
              className={`environment-settings-tab ${activeSection === key ? 'active' : ''}`}
              key={key}
              onClick={() => selectSection(key)}
            >
              <strong>{label}</strong><span>{detail}</span>
            </button>
          ))}
        </nav>

        <div className="environment-settings-panel" id="environment-settings-panel" role="tabpanel" aria-labelledby={`environment-tab-${activeSection}`}>
          {activeSection === 'businessHours' && <section className="environment-settings-card">
            <div className="environment-settings-card-heading">
              <div><h3>Horário de expediente</h3><p>Defina os dias e horários em que a equipe atende.</p></div>
              <label className="environment-timezone"><span>Fuso horário</span>
                <select value={draft.timezone} onChange={(event) => { setDraft({ ...draft, timezone: event.target.value }); setSuccess('') }}>
                  {timezones.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
                </select>
              </label>
            </div>
            <div className="business-hours-list">
              {weekdays.map(({ key, label }) => {
                const schedule = draft.businessHours[key]
                return (
                  <div className={`business-hours-row ${schedule.enabled ? '' : 'disabled'}`} key={key}>
                    <label className="business-day-toggle"><input type="checkbox" checked={schedule.enabled} onChange={(event) => updateSchedule(key, { enabled: event.target.checked })} /><span>{label}</span></label>
                    {schedule.enabled ? <>
                      <label><span>Abertura</span><input type="time" required value={schedule.start} onChange={(event) => updateSchedule(key, { start: event.target.value })} /></label>
                      <label><span>Encerramento</span><input type="time" required value={schedule.end} onChange={(event) => updateSchedule(key, { end: event.target.value })} /></label>
                    </> : <span className="business-day-closed">Fechado</span>}
                  </div>
                )
              })}
            </div>
          </section>}

          {activeSection === 'holidays' && <div className="holiday-settings-grid">
            <section className="environment-settings-card holiday-list-card">
              <div className="environment-settings-card-heading holiday-list-heading">
                <div>
                  <h3>Lista de Feriados</h3>
                  <p>Note que alguns feriados nacionais (Marcados com asterisco (*)) já estão pré configurados.</p>
                </div>
              </div>
              <div className="holiday-list">
                {holidayGroups.map((group) => (
                  <section className="holiday-month-group" key={group.key}>
                    <h4 className="holiday-month-heading">{group.label}</h4>
                    {group.holidays.map((holiday) => (
                      <div className="holiday-row" key={holiday.id}>
                        <span className="holiday-item-label">
                          {holiday.day} - {holiday.name}
                          {holiday.isNational && <span className="holiday-national-mark" title="Feriado nacional pré-configurado" aria-label="Feriado nacional pré-configurado">*</span>}
                        </span>
                        <button type="button" className="secondary-button holiday-remove" title={`Remover feriado ${holiday.name}`} aria-label={`Remover feriado ${holiday.name}`} onClick={() => setHolidayToDelete(holiday)}>
                          <Icon name="trash" size={15} />
                        </button>
                      </div>
                    ))}
                  </section>
                ))}
                {!holidayGroups.length && <p className="environment-settings-empty">Nenhum feriado cadastrado.</p>}
              </div>
            </section>
            <section className="environment-settings-card holiday-create-card">
              <span className="holiday-info" title="Feriados nacionais pré-configurados são marcados com asterisco (*)" aria-label="Informações sobre feriados">
                <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5m0-8h.01" /></svg>
              </span>
              <svg className="holiday-create-icon" viewBox="0 0 64 64" aria-hidden="true">
                <rect x="3" y="13" width="58" height="46" rx="2" />
                <path d="M22 4v14M42 4v14" />
                <g className="holiday-calendar-days">
                  <rect x="13" y="28" width="8" height="8" rx="1" />
                  <rect x="28" y="28" width="8" height="8" rx="1" />
                  <rect x="43" y="28" width="8" height="8" rx="1" />
                  <rect x="13" y="43" width="8" height="8" rx="1" />
                  <rect x="28" y="43" width="8" height="8" rx="1" />
                  <rect x="43" y="43" width="8" height="8" rx="1" />
                </g>
              </svg>
              <h3>Novo Feriado</h3>
              <div className="holiday-entry">
                <label><span>Nome</span><input type="text" maxLength={100} value={holidayForm.name} onChange={(event) => setHolidayForm({ ...holidayForm, name: event.target.value })} /></label>
                <label><span>Dia</span><input type="date" value={holidayForm.date} onChange={(event) => setHolidayForm({ ...holidayForm, date: event.target.value })} /></label>
                <button type="button" className="primary-button" disabled={!holidayForm.date || !holidayForm.name.trim()} onClick={addHoliday}>Cadastrar</button>
              </div>
            </section>
          </div>}

          {activeSection === 'messages' && <section className="environment-settings-card">
            <div className="environment-settings-card-heading">
              <div><h3>Mensagens automáticas</h3><p>Cadastre várias opções para cada situação; uma será escolhida aleatoriamente.</p></div>
            </div>
            <nav className="automatic-message-tabs" role="tablist" aria-label="Situações de mensagens automáticas">
              {messageTypes.map(({ key, title }) => (
                <button
                  type="button"
                  role="tab"
                  id={`automatic-message-tab-${key}`}
                  aria-selected={activeMessageType === key}
                  aria-controls="automatic-message-panel"
                  className={activeMessageType === key ? 'active' : ''}
                  key={key}
                  onClick={() => { setActiveMessageType(key); setOpenMessageMenu(null); setError(''); setSuccess('') }}
                >
                  {title}
                </button>
              ))}
            </nav>
            {messageTypes.filter(({ key }) => key === activeMessageType).map(({ key, title, description }) => (
              <div className="automatic-message-panel" id="automatic-message-panel" role="tabpanel" aria-labelledby={`automatic-message-tab-${key}`} key={key}>
                <div className="automatic-message-heading"><h4>{title}</h4><p>{description}</p></div>
                <div className="automatic-messages-list">
                  {draft.messages[key].map((message, index) => {
                    const isEditing = editingMessage?.type === key && editingMessage.index === index
                    const menuOpen = openMessageMenu?.type === key && openMessageMenu.index === index
                    return (
                      <div className={`automatic-message-item ${menuOpen ? 'menu-open' : ''}`} key={`${key}-${index}`}>
                        {isEditing ? (
                          <div className="automatic-message-editor">
                            <textarea
                              rows="2"
                              maxLength={1000}
                              aria-label={`Editar mensagem ${index + 1} de ${title}`}
                              value={editingMessage.text}
                              onChange={(event) => setEditingMessage((current) => ({ ...current, text: event.target.value }))}
                            />
                            {renderMessageVariables(key, index)}
                            <div className="automatic-message-edit-actions">
                              <button type="button" className="secondary-button" onClick={() => { setEditingMessage(null); setError('') }}>Cancelar</button>
                              <button type="button" className="primary-button" onClick={() => saveEditedMessage(key, index)}>Salvar</button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <p className="automatic-message-text">{message}</p>
                            <div className="record-menu-wrap automatic-message-menu-wrap">
                              <button
                                type="button"
                                className="icon-button"
                                aria-label={`Opções da mensagem ${index + 1} de ${title}`}
                                aria-haspopup="menu"
                                aria-expanded={menuOpen}
                                disabled={Boolean(editingMessage)}
                                onClick={() => toggleMessageMenu(key, index)}
                              >
                                <Icon name="more" size={18} />
                              </button>
                              {menuOpen && <div className="record-actions-menu" role="menu">
                                <button type="button" role="menuitem" onClick={() => {
                                  setEditingMessage({ type: key, index, text: message })
                                  setOpenMessageMenu(null)
                                  setError('')
                                }}>Editar</button>
                                <button type="button" role="menuitem" onClick={() => deleteMessage(key, index)}>Excluir</button>
                              </div>}
                            </div>
                          </>
                        )}
                      </div>
                    )
                  })}
                  {!draft.messages[key].length && <p className="environment-settings-empty">Nenhuma mensagem cadastrada nesta situação.</p>}
                  <div className="automatic-message-add">
                    <div className="automatic-message-editor">
                      <textarea rows="2" maxLength={1000} placeholder="Digite uma nova mensagem..." aria-label={`Nova mensagem: ${title}`} value={messageDrafts[key]} onChange={(event) => setMessageDrafts((current) => ({ ...current, [key]: event.target.value }))} />
                      {renderMessageVariables(key)}
                    </div>
                    <button type="button" className="secondary-button" disabled={!messageDrafts[key].trim() || draft.messages[key].length >= 20} onClick={() => addMessage(key)}><Icon name="plus" size={15} />Adicionar mensagem</button>
                  </div>
                </div>
              </div>
            ))}
          </section>}

          {activeSection === 'ai' && <section className="environment-settings-card ai-settings-card">
            <div className="environment-settings-card-heading">
              <div><h3>Inteligência Artificial</h3><p>Configure as informações que a IA usará ao responder os contatos na fila da IA.</p></div>
            </div>
            <label className="ai-enabled-toggle">
              <input
                type="checkbox"
                checked={draft.ai.enabled}
                onChange={(event) => {
                  setDraft((current) => ({ ...current, ai: { ...current.ai, enabled: event.target.checked } }))
                  setSuccess('')
                }}
              />
              <span><strong>Ativar respostas automáticas da IA</strong><small>Quando desativada, novas mensagens permanecem na fila sem resposta automática.</small></span>
            </label>
            <label className="ai-knowledge-base-field">
              <span>Base de conhecimento</span>
              <textarea
                rows="18"
                maxLength={100_000}
                value={draft.ai.knowledgeBase}
                placeholder={'Exemplo:\n\nEmpresa: ...\nProdutos e serviços: ...\nPreços e condições: ...\nHorários de atendimento: ...\nPerguntas frequentes: ...'}
                onChange={(event) => {
                  setDraft((current) => ({ ...current, ai: { ...current.ai, knowledgeBase: event.target.value } }))
                  setSuccess('')
                }}
              />
              <small>{draft.ai.knowledgeBase.length.toLocaleString('pt-BR')} / 100.000 caracteres</small>
            </label>
            <p className="ai-knowledge-base-help">Inclua informações atualizadas sobre a empresa, produtos, serviços, preços, políticas e respostas frequentes. A configuração é salva para este ambiente e compartilhada com a equipe.</p>
          </section>}
        </div>

        <footer className="environment-settings-actions">
          <button type="submit" className="primary-button" disabled={saving}><Icon name="check" size={16} />{saving ? 'Salvando...' : 'Salvar configurações'}</button>
        </footer>
      </form>
      {holidayToDelete && (
        <ConfirmDeleteHolidayModal
          holiday={holidayToDelete}
          onCancel={() => setHolidayToDelete(null)}
          onConfirm={deleteHoliday}
        />
      )}
    </div>
  )
}
