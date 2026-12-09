import { useState } from 'react'
import Icon from './Icon.jsx'
import { formatCurrencyInput, parseCurrencyInput } from '../utils/currency.js'

const stages = ['Novos leads', 'Qualificação', 'Proposta enviada', 'Negociação', 'Fechado']

export default function CreateDealForm({ initialCompany, initialPhone, initialNeed, onCancel, onSubmit }) {
  const [form, setForm] = useState({
    name: '',
    company: initialCompany || '',
    phone: initialPhone || '',
    value: '',
    need: initialNeed || '',
    stage: 'Novos leads',
  })

  function submit(event) {
    event.preventDefault()
    const name = form.name.trim()
    const company = form.company.trim()
    const phone = form.phone.trim()
    const need = form.need.trim()
    const value = parseCurrencyInput(form.value)
    if (!name || !company || (form.stage === 'Novos leads' ? !need : value < 1)) return
    onSubmit({ ...form, name, company, phone, need, value: form.stage === 'Novos leads' ? null : value, source: 'WhatsApp' })
  }

  return (
    <div className="crm-modal-backdrop crm-side-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel() }}>
      <form className="crm-modal crm-side-panel" onSubmit={submit} autoComplete="off" role="dialog" aria-modal="true" aria-labelledby="chat-deal-title">
        <button type="button" className="crm-modal-close" aria-label="Fechar" onClick={onCancel}>×</button>
        <span className="crm-modal-icon"><Icon name="layers" size={20} /></span>
        <h2 id="chat-deal-title">Criar negociação</h2>
        <p>Adicione uma oportunidade ao pipeline do CRM.</p>
        <label>Nome da negociação<input required autoComplete="off" maxLength="120" placeholder="Ex.: Plano de atendimento" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
        <label>Empresa ou cliente<input required placeholder="Nome da empresa ou cliente" value={form.company} onChange={(event) => setForm({ ...form, company: event.target.value })} /></label>
        <label>Número de telefone<input type="tel" inputMode="tel" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></label>
        <label>Etapa<select value={form.stage} onChange={(event) => setForm({ ...form, stage: event.target.value, value: '' })}>{stages.map((stage) => <option key={stage}>{stage}</option>)}</select></label>
        {form.stage === 'Novos leads'
          ? <label>O que o lead precisa?<input required placeholder="Necessidade ou oportunidade identificada" value={form.need} onChange={(event) => setForm({ ...form, need: event.target.value })} /></label>
          : <label>Valor da negociação (R$)<input required type="text" inputMode="decimal" placeholder="0,00" value={formatCurrencyInput(form.value)} onChange={(event) => setForm({ ...form, value: formatCurrencyInput(event.target.value) })} /></label>}
        <footer><button type="button" onClick={onCancel}>Cancelar</button><button type="submit"><Icon name="plus" size={15} /> Criar negociação</button></footer>
      </form>
    </div>
  )
}
