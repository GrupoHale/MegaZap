import { useEffect, useState } from 'react'
import Icon from './Icon.jsx'
import './Home.css'

const groups = [
  {
    title: 'Para começar', tasks: [
      { label: 'Conheça a caixa de entrada', page: 'inbox' },
      { label: 'Cadastre sua equipe', page: 'operators' },
      { label: 'Configure respostas rápidas', page: 'quickReplies' },
      { label: 'Revise as configurações da empresa', page: 'settings' },
      { label: 'Consulte os templates do WhatsApp', page: 'templates' },
    ]
  },
  {
    title: 'Comece a usar', tasks: [
      { label: 'Acompanhe seus atendimentos', page: 'inbox' },
      { label: 'Organize seus contatos', page: 'contacts' },
      { label: 'Planeje a rotina da equipe', page: 'routine' },
    ]
  },
  {
    title: 'Para escalar', tasks: [
      { label: 'Organize oportunidades no CRM', page: 'crm:Visão geral' },
      { label: 'Planeje os serviços da equipe', page: 'agenda:Calendário' },
      { label: 'Acompanhe solicitações em tickets', page: 'ticket' },
      { label: 'Configure departamentos e filas', page: 'departments' },
    ]
  },
]

export default function Home({ user, features = {}, onNavigate }) {
  const [openGroup, setOpenGroup] = useState(0)
  const [done, setDone] = useState({})
  const [announcements, setAnnouncements] = useState([])
  const [selectedAnnouncement, setSelectedAnnouncement] = useState(null)
  useEffect(() => {
    let active = true
    fetch('/api/announcements').then((response) => response.ok ? response.json() : Promise.reject())
      .then((result) => {
        if (!active) return
        const items = Array.isArray(result.announcements) ? result.announcements : []
        setAnnouncements(items)
        setSelectedAnnouncement(items[0] || null)
      }).catch(() => { })
    return () => { active = false }
  }, [])
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite'
  const available = (page) => {
    if (['inbox', 'contacts', 'companies', 'departments', 'operators', 'queues', 'quickReplies', 'templates', 'settings'].includes(page)) return features.Atendimento !== false
    if (page.startsWith('crm')) return features.CRM !== false
    if (page.startsWith('agenda')) return features.Agenda !== false
    if (page === 'routine') return features.Rotina !== false
    if (page === 'ticket') return features.Tickets !== false
    return true
  }
  const shortcuts = [
    { title: 'Atendimentos', description: 'Veja conversas e acompanhe a equipe.', icon: 'inbox', page: 'inbox', feature: 'Atendimento' },
    { title: 'Contatos', description: 'Consulte clientes e empresas.', icon: 'users', page: 'contacts', feature: 'Atendimento' },
    { title: 'CRM', description: 'Acompanhe negócios e oportunidades.', icon: 'layers', page: 'crm:Visão geral', feature: 'CRM' },
    { title: 'Agenda', description: 'Organize serviços e compromissos.', icon: 'clock', page: 'agenda:Calendário', feature: 'Agenda' },
    { title: 'Rotina', description: 'Planeje tarefas por dia.', icon: 'grid', page: 'routine', feature: 'Rotina' },
    { title: 'Tickets', description: 'Acompanhe solicitações de suporte.', icon: 'ticket', page: 'ticket', feature: 'Tickets' },
  ].filter((item) => features[item.feature] !== false)

  return <main className="home-dashboard">
    <h1>{greeting}, {user?.name || 'seja bem-vindo'}!</h1>
    <section className="home-card home-announcements" aria-labelledby="home-announcements-title">
      <div className="home-announcements-heading"><div><h2 id="home-announcements-title">Mural de novidades</h2><p>Avisos e atualizações do seu ambiente</p></div><span>{announcements.length}</span></div>
      {announcements.length ? <div className="home-announcements-layout">
        <nav className="home-announcements-list" aria-label="Avisos anteriores">{announcements.map((item) => <button type="button" key={item.id} className={selectedAnnouncement?.id === item.id ? 'selected' : ''} onClick={() => setSelectedAnnouncement(item)}><strong>{item.title}</strong><small>{new Date(Number(item.created_at)).toLocaleDateString('pt-BR')}</small></button>)}</nav>
        {selectedAnnouncement && <article className="home-announcement-detail"><h3>{selectedAnnouncement.title}</h3><small>{new Date(Number(selectedAnnouncement.created_at)).toLocaleDateString('pt-BR')}</small><div className="home-announcement-body" dangerouslySetInnerHTML={{ __html: selectedAnnouncement.body }} /></article>}
      </div> : <p className="home-announcements-empty">Nenhum aviso ou novidade publicado.</p>}
    </section>
    <div className="home-dashboard-grid">
      <div className="home-dashboard-left">
        <section className="home-card home-shortcuts">
          <h2>Atalhos</h2>
          <div className="home-shortcut-grid">{shortcuts.map((item) => <button type="button" className="home-shortcut" key={item.title} onClick={() => onNavigate(item.page)}>
            <span className="home-shortcut-icon"><Icon name={item.icon} size={19} /></span><strong>{item.title}</strong><small>{item.description}</small>
          </button>)}</div>
        </section>
        <section className="home-card home-help">
          <h2>Toda ajuda que você precisa</h2>
          <article className="home-help-item"><span className="home-help-art help-blue"><Icon name="sparkle" size={27} /><strong>Guia<br />MegaZap</strong></span><div><h3>Comece pelo essencial</h3><strong>Conheça os recursos do seu ambiente</strong><p>Veja como organizar a equipe, configurar a caixa de entrada e começar a atender pelo WhatsApp.</p><button type="button" onClick={() => onNavigate('inbox')}>Abrir atendimentos <span>→</span></button></div></article>
          <article className="home-help-item"><span className="home-help-art help-purple"><Icon name="message" size={27} /><strong>Dicas de<br />atendimento</strong></span><div><h3>Prepare sua operação</h3><strong>Mensagens rápidas e templates aprovados</strong><p>Configure respostas para agilizar o contato com seus clientes.</p><button type="button" onClick={() => onNavigate('quickReplies')}>Configurar mensagens <span>→</span></button></div></article>
        </section>
      </div>
      <section className="home-card home-strategy">
        <header><span className="home-strategy-trophy"><Icon name="sparkle" size={20} /></span><h2>Inicie a estratégia do seu time</h2><p>Complete os passos abaixo e avance nos seus objetivos!</p></header>
        <div className="home-strategy-groups">{groups.map((group, index) => {
          const tasks = group.tasks.filter((task) => available(task.page))
          const count = tasks.filter((task) => done[`${index}:${task.label}`]).length
          return <section className={`home-strategy-group ${openGroup === index ? 'is-open' : ''}`} key={group.title}>
            <button type="button" aria-expanded={openGroup === index} onClick={() => setOpenGroup(openGroup === index ? -1 : index)}><strong>{group.title}</strong><span className="home-strategy-count">{count}/{tasks.length}</span><Icon name="down" size={15} /></button>
            {openGroup === index && <div className="home-strategy-tasks">{tasks.map((task) => <label key={task.label}><input type="checkbox" checked={Boolean(done[`${index}:${task.label}`])} onChange={(event) => setDone((current) => ({ ...current, [`${index}:${task.label}`]: event.target.checked }))} /><button type="button" onClick={() => onNavigate(task.page)}>{task.label}</button></label>)}</div>}
          </section>
        })}</div>
      </section>
    </div>
  </main>
}
