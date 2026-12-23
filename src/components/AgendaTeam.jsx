import { useState } from 'react'
import Icon from './Icon.jsx'

const dateId = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const completedStatus = 'Conclu\u00eddo'

export default function AgendaTeam({ technicians, appointments, dates, selectedWeek, setSelectedWeek, onAdd }) {
  const [activeFilterId, setActiveFilterId] = useState(null)
  const [selectedDays, setSelectedDays] = useState({})
  const dateLabel = `${dates[0].toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })} – ${dates[6].toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })}`
  const dayLabel = (date) => date.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')

  return <div className="agenda-directory agenda-team-dashboard">
    <div className="agenda-section-heading"><div><h2>Demandas da equipe</h2><p>Acompanhe a demanda e os serviços realizados</p></div><div className="agenda-team-heading-actions"><div className="routine-date-controls"><button aria-label="Semana anterior" onClick={() => setSelectedWeek(new Date(selectedWeek.getFullYear(), selectedWeek.getMonth(), selectedWeek.getDate() - 7))}><Icon name="chevron" size={15} className="routine-prev" /></button><button onClick={() => { const current = new Date(); setSelectedWeek(new Date(current.getFullYear(), current.getMonth(), current.getDate() - ((current.getDay() + 6) % 7))) }}>Hoje</button><button aria-label="Próxima semana" onClick={() => setSelectedWeek(new Date(selectedWeek.getFullYear(), selectedWeek.getMonth(), selectedWeek.getDate() + 7))}><Icon name="chevron" size={15} /></button><strong>{dateLabel}</strong></div><button className="agenda-primary" onClick={onAdd}><Icon name="plus" size={16} /> Adicionar técnico</button></div></div>
    <div className="agenda-team-dashboard-grid">{technicians.map((person) => {
      const assigned = appointments.filter((item) => item.technician === person.name && dates.some((date) => dateId(date) === item.date)).sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))
      const savedDay = selectedDays[person.name] || 'all'
      const selectedDay = savedDay === 'all' || dates.some((date) => dateId(date) === savedDay) ? savedDay : 'all'
      const filteredAppointments = selectedDay === 'all' ? assigned : assigned.filter((item) => item.date === selectedDay)
      const completed = filteredAppointments.filter((item) => item.status === completedStatus).length
      const active = filteredAppointments.filter((item) => item.status !== completedStatus)
      const weeklyActive = assigned.filter((item) => item.status !== completedStatus)
      const dailyLoads = dates.map((date) => weeklyActive.filter((item) => item.date === dateId(date)).length)
      const highestLoad = Math.max(...dailyLoads, 1)
      return <article className="agenda-team-dashboard-card" key={person.name}>
        <header className="agenda-team-dashboard-person"><span><strong>{person.name}</strong><small>{(person.roles || []).join(', ') || 'Sem função cadastrada'}</small></span><div className="agenda-tech-header-actions"><i className="agenda-load-ok" title="Técnico ativo" /><button type="button" className={`agenda-technician-filter-trigger ${selectedDay !== 'all' ? 'active' : ''}`} aria-label={`Filtrar serviços de ${person.name} por dia`} aria-expanded={activeFilterId === person.name} title="Filtrar por dia" onClick={() => setActiveFilterId((current) => current === person.name ? null : person.name)}><Icon name="filter" size={15} /></button></div></header>
        {activeFilterId === person.name && <label className="agenda-technician-day-filter"><span>Mostrar serviços de</span><select aria-label={`Dia dos serviços de ${person.name}`} value={selectedDay} onChange={(event) => setSelectedDays((current) => ({ ...current, [person.name]: event.target.value }))}><option value="all">Todos os dias</option>{dates.map((date) => <option key={dateId(date)} value={dateId(date)}>{date.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'short' })}</option>)}</select></label>}
        <div className="agenda-workload-summary"><div><small>Pendentes</small><strong>{active.length}</strong></div><div><small>Realizados</small><strong>{completed}</strong></div><div><small>Total</small><strong>{filteredAppointments.length}</strong></div></div>
        <div className="agenda-workload-days" aria-label={`Demanda diária de ${person.name}`}>{dates.map((date, index) => <div key={dateId(date)} title={`${date.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}: ${dailyLoads[index]} serviços pendentes`}><span>{dailyLoads[index]}</span><i><b style={{ height: `${dailyLoads[index] / highestLoad * 100}%` }} /></i><small>{dayLabel(date)}</small></div>)}</div>
        <div className="agenda-technician-appointments">{filteredAppointments.length ? filteredAppointments.map((item) => <div className={`agenda-technician-appointment ${item.status === completedStatus ? 'completed' : ''}`} key={item.id}><span className="agenda-technician-time">{item.time}</span><span className="agenda-technician-service"><strong>{item.client}</strong><small>{item.service} · {new Date(`${item.date}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })}</small></span><span className={`agenda-technician-status ${item.status === completedStatus ? 'done' : ''}`}>{item.status === completedStatus ? 'Realizado' : 'Pendente'}</span></div>) : <p className="agenda-team-no-appointments">Nenhum serviço {selectedDay === 'all' ? 'nesta semana' : 'neste dia'}.</p>}</div>
      </article>
    })}{technicians.length === 0 && <div className="agenda-team-empty"><Icon name="users" size={23} /><strong>Nenhum técnico cadastrado</strong><span>Adicione colaboradores para distribuir os serviços.</span><button className="agenda-primary" onClick={onAdd}><Icon name="plus" size={15} /> Adicionar técnico</button></div>}</div>
  </div>
}
