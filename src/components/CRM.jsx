import { useEffect, useMemo, useState } from 'react'
import Avatar from './Avatar.jsx'
import Icon from './Icon.jsx'

const startDeals = [
  { id: 1, name: 'Expansão de licença', company: 'Nuvem Sistemas', value: null, need: 'Ampliar o número de licenças', owner: 'Ana Carolina', initials: 'AC', color: 'lilac', stage: 'Novos leads', date: 'Hoje', source: 'Indicação' },
  { id: 2, name: 'Plano Enterprise', company: 'Grupo Horizonte', value: null, need: 'Conhecer recursos do plano Enterprise', owner: 'Fernanda Lima', initials: 'FL', color: 'peach', stage: 'Novos leads', date: 'Ontem', source: 'Site' },
  { id: 3, name: 'Atendimento omnichannel', company: 'Vitta Saúde', value: 24600, owner: 'João Pedro', initials: 'JP', color: 'blue', stage: 'Qualificação', date: 'Hoje', source: 'WhatsApp' },
  { id: 4, name: 'Renovação anual', company: 'Atacado União', value: 12800, owner: 'Ana Carolina', initials: 'AC', color: 'lilac', stage: 'Qualificação', date: '12 jun', source: 'Indicação' },
  { id: 5, name: 'Pacote 20 usuários', company: 'Studio Mobi', value: 9600, owner: 'Gustavo Rocha', initials: 'GR', color: 'mint', stage: 'Proposta enviada', date: '10 jun', source: 'Site' },
  { id: 6, name: 'Projeto de implantação', company: 'Verde Campo', value: 41200, owner: 'Fernanda Lima', initials: 'FL', color: 'peach', stage: 'Proposta enviada', date: '08 jun', source: 'Evento' },
  { id: 7, name: 'Licenças para equipe', company: 'Clínica Aurora', value: 15600, owner: 'João Pedro', initials: 'JP', color: 'blue', stage: 'Negociação', date: 'Hoje', source: 'WhatsApp' },
  { id: 8, name: 'Suporte premium', company: 'Ponto Certo', value: 7200, owner: 'Gustavo Rocha', initials: 'GR', color: 'mint', stage: 'Negociação', date: '06 jun', source: 'Site' },
  { id: 9, name: 'MegaZap Enterprise', company: 'Casa Nobre', value: 28900, owner: 'Ana Carolina', initials: 'AC', color: 'lilac', stage: 'Fechado', date: '05 jun', source: 'Indicação' },
]
const stages = ['Novos leads', 'Qualificação', 'Proposta enviada', 'Negociação', 'Fechado']
const fmt = (value) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(value)

export default function CRM({ contacts = [], companies = [], section: activeSection = 'Visão geral', onSectionChange }) {
  const [section, setSection] = useState(activeSection)
  useEffect(() => setSection(activeSection), [activeSection])
  function changeSection(next) { setSection(next); onSectionChange?.(next) }
  const [view, setView] = useState('Kanban')
  const [query, setQuery] = useState('')
  const [period, setPeriod] = useState('Este mês')
  const [deals, setDeals] = useState(startDeals)
  const [draggedDealId, setDraggedDealId] = useState(null)
  const [dropStage, setDropStage] = useState(null)
  const [dropBeforeId, setDropBeforeId] = useState(null)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ name: '', company: '', value: '', need: '', stage: 'Novos leads' })
  const [notice, setNotice] = useState('')
  const filtered = useMemo(() => deals.filter((deal) => `${deal.name} ${deal.company} ${deal.owner}`.toLowerCase().includes(query.toLowerCase())), [deals, query])
  const pipeline = deals.reduce((sum, deal) => sum + (deal.value || 0), 0)
  const won = deals.filter((deal) => deal.stage === 'Fechado').reduce((sum, deal) => sum + (deal.value || 0), 0)

  function createDeal(event) {
    event.preventDefault()
    if (!form.name.trim() || !form.company.trim() || (form.stage === 'Novos leads' ? !form.need.trim() : !Number(form.value))) return
    setDeals((current) => [{ ...form, id: Date.now(), value: form.stage === 'Novos leads' ? null : Number(form.value), owner: 'João Vitor', initials: 'JV', color: 'lilac', date: 'Hoje', source: 'Manual' }, ...current])
    setForm({ name: '', company: '', value: '', need: '', stage: 'Novos leads' })
    setShowForm(false)
  }

  function moveDealToStage(dealId, stage, beforeId = null) {
    setDeals((current) => {
      const moving = current.find((deal) => String(deal.id) === String(dealId))
      if (!moving) return current
      const next = current.filter((deal) => String(deal.id) !== String(dealId))
      const updated = { ...moving, stage }
      let insertAt = beforeId == null ? -1 : next.findIndex((deal) => String(deal.id) === String(beforeId))
      if (insertAt < 0) {
        const lastInStage = next.reduce((last, deal, index) => deal.stage === stage ? index : last, -1)
        insertAt = lastInStage + 1
      }
      next.splice(insertAt, 0, updated)
      return next
    })
    setDraggedDealId(null)
    setDropStage(null)
    setDropBeforeId(null)
  }

  return <div className="crm-page">
    <div className="crm-topline"><div><div className="crm-eyebrow">ESPAÇO DE TRABALHO <span>/</span> CRM</div><h1>Relacionamento com clientes</h1><p>Organize seus contatos e acompanhe cada oportunidade até o fechamento.</p></div><button className="crm-primary" onClick={() => setShowForm(true)}><Icon name="plus" size={17} /> Novo negócio</button></div>
    <nav className="crm-tabs" aria-label="Navegação do CRM">{['Visão geral', 'Negócios', 'Contatos', 'Empresas', 'Atividades'].map((item) => <button key={item} className={section === item ? 'active' : ''} onClick={() => changeSection(item)}>{item}{item === 'Atividades' && <span className="crm-tab-count">4</span>}</button>)}</nav>
    <div className="crm-content">
      {section === 'Negócios' || section === 'Visão geral' ? <>
        <div className="crm-metrics">
          <article><span className="crm-metric-icon blue"><Icon name="layers" size={18} /></span><div><small>Valor no pipeline</small><strong>{fmt(pipeline)}</strong><em>? 12,8% <span>vs. mês anterior</span></em></div><span className="crm-spark">â–â–ƒâ–‚â–…â–„â–†â–…â–‡</span></article>
          <article><span className="crm-metric-icon green"><Icon name="check" size={18} /></span><div><small>Receita fechada</small><strong>{fmt(won)}</strong><em>? 18,4% <span>vs. mês anterior</span></em></div><span className="crm-spark">â–â–‚â–ƒâ–‚â–„â–…â–†â–‡</span></article>
        </div>
        {section === 'Visão geral' && <div className="crm-overview-grid"><div className="crm-panel"><div className="crm-panel-heading"><div><h2>Atividade recente</h2><p>O que está acontecendo na sua equipe</p></div><button onClick={() => changeSection('Atividades')}>Ver atividades <Icon name="chevron" size={14} /></button></div>{[['AC', 'lilac', 'Ana Carolina', 'moveu', 'Expansão de licença', 'para Qualificação', 'há 12 min'], ['FL', 'peach', 'Fernanda Lima', 'adicionou uma nota em', 'Projeto de implantação', '', 'há 38 min'], ['JP', 'blue', 'João Pedro', 'criou um novo negócio', 'Licenças para equipe', '', 'há 1 h']].map((a) => <div className="crm-activity" key={a[2] + a[3]}><Avatar initials={a[0]} color={a[1]} /><p><strong>{a[2]}</strong> {a[3]} <b>{a[4]}</b> {a[5]}</p><time>{a[6]}</time></div>)}</div><div className="crm-panel crm-goal"><span className="crm-goal-icon"><Icon name="sparkle" size={19} /></span><small>META DO MÊS</small><h2>{fmt(won)} <span>de {fmt(90000)}</span></h2><div className="crm-progress"><i style={{ width: `${Math.min(100, won / 90000 * 100)}%` }} /></div><p>{Math.round(won / 90000 * 100)}% da meta alcançada <b>Faltam {fmt(Math.max(0, 90000 - won))}</b></p><button onClick={() => changeSection('Negócios')}>Acompanhar pipeline <Icon name="chevron" size={14} /></button></div></div>}
        {section === 'Negócios' && <>
          <div className="crm-toolbar"><label className="crm-search"><Icon name="search" size={17} /><input placeholder="Buscar negócios, empresas..." value={query} onChange={(e) => setQuery(e.target.value)} /><kbd>âŒ˜ K</kbd></label><select value={period} onChange={(e) => setPeriod(e.target.value)}><option>Este mês</option><option>Ãšltimos 30 dias</option><option>Este trimestre</option></select><button className="crm-filter" onClick={() => setNotice(notice ? '' : 'Pipeline completo · Todas as origens · Todos os responsáveis')}><Icon name="filter" size={16} /> Filtros</button><span className="crm-toolbar-spacer" /><div className="crm-view-toggle">{['Kanban', 'Lista'].map((item) => <button key={item} className={view === item ? 'active' : ''} onClick={() => setView(item)}><Icon name={item === 'Kanban' ? 'grid' : 'file'} size={15} />{item}</button>)}</div><button className="crm-icon-action" title="Mais opções" onClick={() => setNotice('Pipeline salvo · Atualizado agora')}><Icon name="more" size={18} /></button></div>
          {notice && <div className="crm-notice">{notice}<button onClick={() => setNotice('')}>×</button></div>}
          {view === 'Kanban' ? <div className="crm-board">{stages.map((stage, index) => { const items = filtered.filter((deal) => deal.stage === stage); const total = items.reduce((sum, item) => sum + (item.value || 0), 0); const allowDrop = (event) => { event.preventDefault(); const draggedId = event.dataTransfer.getData('text/plain') || draggedDealId; const overCard = event.target.closest('.crm-deal[data-deal-id]'); if (overCard && String(overCard.dataset.dealId) === String(draggedId)) return; let beforeId = null; if (overCard) { const bounds = overCard.getBoundingClientRect(); let next = event.clientY < bounds.top + bounds.height / 2 ? overCard : overCard.nextElementSibling; while (next && (!next.matches('.crm-deal[data-deal-id]') || String(next.dataset.dealId) === String(draggedId))) next = next.nextElementSibling; beforeId = next?.dataset.dealId ?? null; } setDropStage((current) => current === stage ? current : stage); setDropBeforeId((current) => String(current) === String(beforeId) ? current : beforeId) }; const dropDeal = (event) => { event.preventDefault(); event.stopPropagation(); const dealId = event.dataTransfer.getData('text/plain') || draggedDealId; if (dealId != null) moveDealToStage(dealId, stage, dropBeforeId) }; return <section className={`crm-column ${dropStage === stage ? 'crm-column-drop-target' : ''}`} key={stage} onDragOver={allowDrop} onDrop={dropDeal}><header><i className={`stage-dot stage-${index}`} /><strong>{stage}</strong><span>{items.length}</span><button title="Adicionar negócio" onClick={() => { setForm({ ...form, stage }); setShowForm(true) }}><Icon name="plus" size={16} /></button></header><div className="crm-column-total">{stage === 'Novos leads' ? 'Necessidades' : fmt(total)}</div><div className="crm-deal-list" data-drop-append={dropStage === stage && dropBeforeId == null ? 'true' : undefined} onDragOver={allowDrop} onDrop={dropDeal}>{items.map((deal) => <article className={`crm-deal ${draggedDealId === deal.id ? 'crm-deal-dragging' : ''} ${dropStage === stage && String(dropBeforeId) === String(deal.id) ? 'crm-deal-insert-before' : ''}`} data-deal-id={deal.id} key={deal.id} draggable onDragStart={(event) => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', String(deal.id)); setDraggedDealId(deal.id) }} onDragEnd={() => { setDraggedDealId(null); setDropStage(null); setDropBeforeId(null) }}><div className="crm-deal-title"><strong>{deal.name}</strong><button title="Mover para próxima etapa" onClick={() => setDeals((current) => current.map((d) => d.id === deal.id ? { ...d, stage: stages[Math.min(index + 1, stages.length - 1)] } : d))}><Icon name="more" size={17} /></button></div><span className="crm-deal-company"><Icon name="building" size={14} />{deal.company}</span>{stage === 'Novos leads' ? <span className="crm-deal-need"><b>O que precisa</b>{deal.need || 'Necessidade a identificar'}</span> : <strong className="crm-deal-value">{fmt(deal.value || 0)}</strong>}<div className="crm-deal-footer"><span className="crm-source">{deal.source}</span><span className="crm-deal-date"><Icon name="clock" size={13} />{deal.date}</span><Avatar initials={deal.initials} color={deal.color} size="small" /></div></article>)}</div></section> })}</div> : <div className="crm-list-view"><div className="crm-list-head"><span>NEGÓCIO</span><span>EMPRESA</span><span>ETAPA</span><span>VALOR</span><span>RESPONSÃVEL</span><span>FECHAMENTO</span></div>{filtered.map((deal) => <div className="crm-list-row" key={deal.id}><strong>{deal.name}</strong><span>{deal.company}</span><span><i className={`stage-dot stage-${stages.indexOf(deal.stage)}`} />{deal.stage}</span><b>{deal.value == null ? '—' : fmt(deal.value)}</b><span><Avatar initials={deal.initials} color={deal.color} size="small" />{deal.owner}</span><span>{deal.date}</span></div>)}</div>}
        </>}
      </> : section === 'Contatos' || section === 'Empresas' ? <Directory section={section} contacts={contacts} companies={companies} onAdd={() => setNotice(section === 'Contatos' ? 'Para adicionar um contato, use a área de Atendimentos ? Contatos.' : 'Para adicionar uma empresa, use a área de Atendimentos ? Empresas.')} /> : <div className="crm-panel crm-activities-page"><div className="crm-panel-heading"><div><h2>Atividades recentes</h2><p>Acompanhe as atualizações da equipe</p></div><select><option>Todas as atividades</option><option>Negócios</option><option>Notas</option></select></div>{[['AC', 'lilac', 'Ana Carolina', 'moveu', 'Expansão de licença', 'para Qualificação', 'há 12 min'], ['FL', 'peach', 'Fernanda Lima', 'adicionou uma nota em', 'Projeto de implantação', '', 'há 38 min'], ['JP', 'blue', 'João Pedro', 'criou um novo negócio', 'Licenças para equipe', '', 'há 1 h'], ['GR', 'mint', 'Gustavo Rocha', 'fechou o negócio', 'MegaZap Enterprise', '', 'ontem']].map((a) => <div className="crm-activity" key={a[2] + a[3]}><Avatar initials={a[0]} color={a[1]} /><p><strong>{a[2]}</strong> {a[3]} <b>{a[4]}</b> {a[5]}</p><time>{a[6]}</time></div>)}</div>}
    </div>
    {showForm && <div className="crm-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setShowForm(false) }}><form className="crm-modal" onSubmit={createDeal}><button type="button" className="crm-modal-close" onClick={() => setShowForm(false)}>×</button><span className="crm-modal-icon"><Icon name="layers" size={20} /></span><h2>Novo negócio</h2><p>Adicione uma oportunidade ao seu pipeline.</p><label>Nome do negócio<input required autoFocus placeholder="Ex.: Plano Enterprise" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label><label>Empresa<input required placeholder="Nome da empresa" value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} /></label><label>Etapa<select value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value, value: e.target.value === 'Novos leads' ? '' : e.target.value === form.stage ? form.value : '' })}>{stages.map((s) => <option key={s}>{s}</option>)}</select></label>{form.stage === 'Novos leads' ? <label>O que o lead precisa?<input required placeholder="Ex.: ampliar equipe, automatizar atendimento..." value={form.need} onChange={(e) => setForm({ ...form, need: e.target.value })} /></label> : <label>Valor da venda (R$)<input required type="number" min="1" placeholder="0,00" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} /></label>}<footer><button type="button" onClick={() => setShowForm(false)}>Cancelar</button><button type="submit">Criar negócio</button></footer></form></div>}
  </div>
}

function Directory({ section, contacts, companies, onAdd }) {
  const [search, setSearch] = useState('')
  const rows = section === 'Contatos' ? contacts : companies
  const shown = rows.filter((r) => Object.values(r).some((v) => String(v).toLowerCase().includes(search.toLowerCase())))
  return <><div className="crm-toolbar"><label className="crm-search"><Icon name="search" size={17} /><input placeholder={`Buscar ${section.toLowerCase()}...`} value={search} onChange={(e) => setSearch(e.target.value)} /></label><span className="crm-toolbar-spacer" /><button className="crm-primary" onClick={onAdd}><Icon name="plus" size={16} /> Adicionar {section === 'Contatos' ? 'contato' : 'empresa'}</button></div><div className="crm-panel crm-directory"><div className="crm-list-head"><span>NOME</span><span>{section === 'Contatos' ? 'TELEFONE' : 'DESCRIÇÃO'}</span><span>{section === 'Contatos' ? 'EMPRESA' : 'CONTATOS'}</span><span>STATUS</span></div>{shown.length ? shown.map((r) => <div className="crm-list-row" key={r.id}><span className="crm-directory-name"><Avatar name={r.name} /><strong>{r.name}</strong></span><span>{section === 'Contatos' ? r.phone : (r.description || '—')}</span><span>{section === 'Contatos' ? (r.company || '—') : (r.contactCount || 0)}</span><span className="crm-status-active"><i /> Ativo</span></div>) : <div className="crm-empty">{rows.length ? 'Nenhum resultado para sua busca.' : `Seus ${section.toLowerCase()} aparecerão aqui quando forem cadastrados.`}</div>}</div></>
}
