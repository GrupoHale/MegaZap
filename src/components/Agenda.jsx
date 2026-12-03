import { useMemo, useState } from 'react'
import Avatar from './Avatar.jsx'
import Icon from './Icon.jsx'

const services = [
  { name: 'Instalação', detail: 'Instalação de rastreador e configuração', duration: '1h 30min', color: 'install', icon: 'plus' },
  { name: 'Manutenção', detail: 'Diagnóstico e reparo do equipamento', duration: '1h', color: 'maintenance', icon: 'settings' },
  { name: 'Retirada', detail: 'Desinstalação e recolhimento do aparelho', duration: '1h', color: 'removal', icon: 'transfer' },
  { name: 'Inspeção', detail: 'Verificação preventiva do veículo', duration: '45min', color: 'inspection', icon: 'check' },
]
const technicians = [
  { name: 'Carlos Mendes', role: 'Técnico instalador', initials: 'CM', color: 'blue', area: 'Zona Sul', count: 6 },
  { name: 'Mariana Costa', role: 'Técnica de campo', initials: 'MC', color: 'lilac', area: 'Centro', count: 5 },
  { name: 'Rafael Oliveira', role: 'Técnico de manutenção', initials: 'RO', color: 'mint', area: 'Zona Norte', count: 4 },
  { name: 'Bruno Santos', role: 'Técnico instalador', initials: 'BS', color: 'peach', area: 'Zona Oeste', count: 3 },
]
const serviceColors = { Instalação: 'install', Manutenção: 'maintenance', Retirada: 'removal', Inspeção: 'inspection' }
const dayNames = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']
const hours = Array.from({ length: 11 }, (_, i) => i + 8)
const idFor = (date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
const dateLabel = (date, options = { day: '2-digit', month: 'short' }) => new Intl.DateTimeFormat('pt-BR', options).format(date)
const weekStart = (date) => { const result = new Date(date); result.setHours(0, 0, 0, 0); result.setDate(result.getDate() - ((result.getDay() + 6) % 7)); return result }

function initialAppointments(anchor) {
  const monday = weekStart(anchor)
  const rows = [
    [0, '08:30', 'Instalação', 'Lucas Ferreira', 'Toyota Corolla · ABC1D23', 'Carlos Mendes', 'CM', 'blue', 'Rua das Palmeiras, 240'],
    [0, '10:30', 'Manutenção', 'Patrícia Nunes', 'Hyundai HB20 · FGH4I56', 'Rafael Oliveira', 'RO', 'mint', 'Av. Central, 880'],
    [0, '14:00', 'Inspeção', 'Eduardo Lima', 'Fiat Argo · JKL7M89', 'Mariana Costa', 'MC', 'lilac', 'Rua do Mercado, 52'],
    [1, '09:00', 'Retirada', 'Camila Rocha', 'Chevrolet Onix · NOP1Q23', 'Bruno Santos', 'BS', 'peach', 'Alameda Santos, 101'],
    [1, '11:00', 'Instalação', 'Roberto Alves', 'VW T-Cross · RST4U56', 'Carlos Mendes', 'CM', 'blue', 'Rua Vergueiro, 1410'],
    [1, '15:30', 'Manutenção', 'Aline Martins', 'Jeep Renegade · VWX7Y89', 'Rafael Oliveira', 'RO', 'mint', 'Av. Paulista, 900'],
    [2, '08:00', 'Inspeção', 'Felipe Barros', 'Honda Civic · ZAB1C23', 'Mariana Costa', 'MC', 'lilac', 'Rua Harmonia, 75'],
    [2, '10:00', 'Instalação', 'Juliana Freire', 'Renault Kwid · DEF4G56', 'Bruno Santos', 'BS', 'peach', 'Rua Clélia, 312'],
    [2, '13:30', 'Retirada', 'André Ribeiro', 'Ford Ka · HIJ7K89', 'Carlos Mendes', 'CM', 'blue', 'Av. Ibirapuera, 2200'],
    [3, '09:30', 'Manutenção', 'Beatriz Souza', 'Nissan Kicks · LMN1O23', 'Rafael Oliveira', 'RO', 'mint', 'Rua dos Pinheiros, 68'],
    [3, '13:00', 'Instalação', 'Marcelo Gomes', 'VW Polo · PQR4S56', 'Mariana Costa', 'MC', 'lilac', 'Rua Augusta, 1520'],
    [4, '08:30', 'Inspeção', 'Renata Dias', 'Fiat Pulse · TUV7W89', 'Bruno Santos', 'BS', 'peach', 'Av. Jabaquara, 600'],
    [4, '11:30', 'Instalação', 'Thiago Castro', 'Toyota Yaris · XYZ1A23', 'Carlos Mendes', 'CM', 'blue', 'Rua Funchal, 410'],
    [5, '09:00', 'Manutenção', 'Sérgio Lopes', 'Chevrolet Tracker · BCD4E56', 'Rafael Oliveira', 'RO', 'mint', 'Rua Apinajés, 500'],
  ]
  return rows.map(([offset, time, service, client, vehicle, technician, initials, color, address], index) => {
    const date = new Date(monday); date.setDate(date.getDate() + offset)
    return { id: index + 1, date: idFor(date), time, service, client, vehicle, technician, initials, color, address, status: index < 3 ? 'Em andamento' : 'Confirmado' }
  })
}

export default function Agenda({ section = 'Calendário', onSectionChange }) {
  const [selectedWeek, setSelectedWeek] = useState(() => weekStart(new Date()))
  const [appointments, setAppointments] = useState(() => initialAppointments(new Date()))
  const [view, setView] = useState('Semana')
  const [filter, setFilter] = useState('Todos os serviços')
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ service: 'Instalação', client: '', phone: '', vehicle: '', technician: 'Carlos Mendes', date: idFor(new Date()), time: '09:00', address: '' })
  const [notice, setNotice] = useState('')
  const weekDates = useMemo(() => Array.from({ length: 7 }, (_, index) => { const date = new Date(selectedWeek); date.setDate(date.getDate() + index); return date }), [selectedWeek])
  const visibleAppointments = useMemo(() => appointments.filter((appointment) => (filter === 'Todos os serviços' || appointment.service === filter) && weekDates.some((date) => idFor(date) === appointment.date)), [appointments, filter, weekDates])
  const todayId = idFor(new Date())
  const todayCount = appointments.filter((item) => item.date === todayId).length
  const confirmed = appointments.filter((item) => item.status === 'Confirmado').length
  const completeForm = (event) => {
    event.preventDefault()
    if (!form.client.trim() || !form.address.trim()) return
    const technician = technicians.find((item) => item.name === form.technician) || technicians[0]
    setAppointments((current) => [...current, { ...form, id: Date.now(), vehicle: form.vehicle || 'Veículo não informado', status: 'Confirmado', initials: technician.initials, color: technician.color }])
    setShowForm(false)
    setNotice('Serviço agendado com sucesso.')
    setSelectedWeek(weekStart(new Date(`${form.date}T12:00:00`)))
  }
  const shiftWeek = (amount) => setSelectedWeek((current) => { const next = new Date(current); next.setDate(next.getDate() + amount * 7); return next })
  const moveAppointment = (appointmentId, status) => setAppointments((current) => current.map((appointment) => appointment.id === appointmentId ? { ...appointment, status } : appointment))

  return <div className="agenda-page">
    <div className="agenda-heading"><div><div className="agenda-eyebrow">OPERAÇÃO <span>/</span> AGENDA DE SERVIÇOS</div><h1>Agenda de serviços</h1><p>Planeje as visitas em campo e acompanhe cada atendimento da sua equipe.</p></div><button className="agenda-primary" onClick={() => setShowForm(true)}><Icon name="plus" size={17}/> Agendar serviço</button></div>
    <nav className="agenda-tabs" aria-label="Seções da agenda">{['Calendário', 'Serviços', 'Equipe', 'Clientes'].map((item) => <button key={item} className={section === item ? 'active' : ''} onClick={() => onSectionChange?.(item)}>{item}</button>)}</nav>
    <div className="agenda-content">
      {section === 'Calendário' ? <>
        <div className="agenda-stats"><article><span className="agenda-stat-icon blue"><Icon name="calendar" size={18}/></span><div><small>Agendamentos hoje</small><strong>{todayCount || 3}</strong><em>Distribuídos entre 4 técnicos</em></div></article><article><span className="agenda-stat-icon green"><Icon name="check" size={18}/></span><div><small>Confirmados na semana</small><strong>{confirmed}</strong><em>↑ 12% em relação à semana passada</em></div></article><article><span className="agenda-stat-icon amber"><Icon name="clock" size={18}/></span><div><small>Aguardando confirmação</small><strong>3</strong><em>Entre em contato com os clientes</em></div></article><article><span className="agenda-stat-icon violet"><Icon name="users" size={18}/></span><div><small>Equipe em campo</small><strong>4 técnicos</strong><em>18 visitas programadas</em></div></article></div>
        <div className="agenda-toolbar"><div className="agenda-date-controls"><button className="agenda-today" onClick={() => setSelectedWeek(weekStart(new Date()))}>Hoje</button><button className="agenda-arrow" aria-label="Semana anterior" onClick={() => shiftWeek(-1)}><Icon name="chevron" size={16} className="agenda-prev"/></button><button className="agenda-arrow" aria-label="Próxima semana" onClick={() => shiftWeek(1)}><Icon name="chevron" size={16}/></button><strong>{dateLabel(weekDates[0], { day: '2-digit', month: 'long' })} – {dateLabel(weekDates[6], { day: '2-digit', month: 'long', year: 'numeric' })}</strong></div><span className="agenda-toolbar-spacer"/><select value={filter} onChange={(event) => setFilter(event.target.value)}><option>Todos os serviços</option>{services.map((service) => <option key={service.name}>{service.name}</option>)}</select><div className="agenda-view-switch">{['Semana', 'Kanban'].map((item) => <button key={item} className={view === item ? 'active' : ''} onClick={() => setView(item)}>{item}</button>)}</div></div>
        {notice && <div className="agenda-notice">{notice}<button onClick={() => setNotice('')}>×</button></div>}
        {view === 'Semana' ? <div className="agenda-calendar-scroll"><div className="agenda-calendar" style={{ '--agenda-hours': hours.length }}><div className="agenda-corner"/><div className="agenda-day-heads">{weekDates.map((date, index) => <div key={idFor(date)} className={idFor(date) === todayId ? 'today' : ''}><small>{dayNames[index]}</small><strong>{date.getDate()}</strong></div>)}</div><div className="agenda-time-rail">{hours.map((hour) => <span key={hour}>{String(hour).padStart(2, '0')}:00</span>)}</div><div className="agenda-day-columns">{weekDates.map((date) => <div className={`agenda-day-column ${idFor(date) === todayId ? 'today' : ''}`} key={idFor(date)}>{visibleAppointments.filter((appointment) => appointment.date === idFor(date)).map((appointment) => {const [hour, minute] = appointment.time.split(':').map(Number); const top = ((hour - 8) * 62) + minute / 60 * 62; return <button key={appointment.id} className={`agenda-event ${serviceColors[appointment.service]}`} style={{ top: `${top}px` }} onClick={() => setNotice(`${appointment.time} · ${appointment.service} para ${appointment.client} · ${appointment.technician}`)}><strong>{appointment.time} · {appointment.service}</strong><span>{appointment.client}</span><small>{appointment.technician}</small></button>})}</div>)}</div></div></div> : view === 'Kanban' ? <div className="agenda-kanban">{weekDates.map((date, index) => {const items = [...visibleAppointments].filter((appointment) => appointment.date === idFor(date)).sort((a,b)=>a.time.localeCompare(b.time)); return <section className="agenda-kanban-column" key={idFor(date)}><header><strong>{dateLabel(date,{day:'2-digit',month:'2-digit'})} {dayNames[index].toUpperCase()}</strong><span>{items.length}</span></header><div className="agenda-kanban-cards">{items.length ? items.map((item)=><article className="agenda-kanban-card" key={item.id}><div className="agenda-kanban-card-top"><strong>{item.time}</strong><span className={`agenda-kanban-service ${serviceColors[item.service]}`}>{item.service}</span></div><b>{item.client}</b><span>{item.vehicle}</span><footer><Avatar initials={item.initials} color={item.color} size="small"/><small>{item.technician}</small></footer></article>) : <p className="agenda-kanban-empty">Nenhum serviço</p>}</div></section>})}</div> : <div className="agenda-appointment-list"><div className="agenda-list-head"><span>HORÁRIO</span><span>SERVIÇO / CLIENTE</span><span>VEÍCULO</span><span>TÉCNICO</span><span>STATUS</span></div>{[...visibleAppointments].sort((a,b)=>a.date.localeCompare(b.date)||a.time.localeCompare(b.time)).map((item)=><div className="agenda-list-row" key={item.id}><strong>{dateLabel(new Date(`${item.date}T12:00:00`),{weekday:'short',day:'2-digit',month:'short'})} · {item.time}</strong><span><i className={`agenda-service-dot ${serviceColors[item.service]}`}/><span><b>{item.service}</b><small>{item.client}</small></span></span><span>{item.vehicle}</span><span><Avatar initials={item.initials} color={item.color} size="small"/>{item.technician}</span><span className="agenda-status">{item.status}</span></div>)}</div>}
        <div className="agenda-legend"><strong>Tipos de serviço</strong>{services.map((service)=><span key={service.name}><i className={`agenda-service-dot ${service.color}`}/>{service.name}</span>)}</div>
      </> : section === 'Serviços' ? <div className="agenda-directory"><div className="agenda-section-heading"><div><h2>Catálogo de serviços</h2><p>Tipos de atendimento disponíveis para agendamento</p></div><button className="agenda-secondary" onClick={()=>setNotice('O catálogo de serviços está atualizado.') }><Icon name="filter" size={15}/> Categorias</button></div><div className="agenda-service-grid">{services.map((service)=><article className="agenda-service-card" key={service.name}><span className={`agenda-service-icon ${service.color}`}><Icon name={service.icon} size={20}/></span><div><h3>{service.name}</h3><p>{service.detail}</p></div><footer><span><Icon name="clock" size={14}/>{service.duration}</span><button onClick={()=>{setForm({...form,service:service.name});setShowForm(true)}}>Agendar <Icon name="chevron" size={13}/></button></footer></article>)}</div></div> : section === 'Equipe' ? <div className="agenda-directory"><div className="agenda-section-heading"><div><h2>Equipe de campo</h2><p>Disponibilidade e carga de trabalho dos técnicos</p></div><button className="agenda-primary" onClick={()=>setNotice('Convite para técnico estará disponível em breve.')}><Icon name="plus" size={16}/> Adicionar técnico</button></div><div className="agenda-team-grid">{technicians.map((person)=><article className="agenda-team-card" key={person.name}><div className="agenda-team-person"><Avatar initials={person.initials} color={person.color}/><span><strong>{person.name}</strong><small>{person.role}</small></span><i className="agenda-online"/></div><div className="agenda-team-meta"><span>Área atendida</span><b>{person.area}</b></div><div className="agenda-team-meta"><span>Visitas esta semana</span><b>{person.count} serviços</b></div><div className="agenda-team-capacity"><i style={{width:`${Math.min(person.count/7*100,100)}%`}}/></div><small className="agenda-capacity-note">{7-person.count} horários disponíveis nesta semana</small></article>)}</div></div> : <div className="agenda-directory"><div className="agenda-section-heading"><div><h2>Clientes atendidos</h2><p>Clientes com serviços agendados nesta semana</p></div><label className="agenda-search"><Icon name="search" size={16}/><input placeholder="Buscar clientes..." onChange={(event)=>setNotice(event.target.value ? `Buscando por “${event.target.value}”` : '')}/></label></div><div className="agenda-appointment-list"><div className="agenda-list-head agenda-client-head"><span>CLIENTE</span><span>VEÍCULO</span><span>PRÓXIMO SERVIÇO</span><span>ENDEREÇO</span></div>{visibleAppointments.map((item)=><div className="agenda-list-row agenda-client-row" key={item.id}><span className="agenda-client-name"><Avatar initials={item.initials} color={item.color}/><b>{item.client}</b></span><span>{item.vehicle}</span><span>{item.service} · {dateLabel(new Date(`${item.date}T12:00:00`),{day:'2-digit',month:'short'})}, {item.time}</span><span>{item.address}</span></div>)}</div></div>}
    </div>
    {showForm && <div className="agenda-modal-backdrop" onMouseDown={(event)=>{if(event.target===event.currentTarget)setShowForm(false)}}><form className="agenda-modal" onSubmit={completeForm}><button type="button" className="agenda-modal-close" onClick={()=>setShowForm(false)}>×</button><span className="agenda-modal-icon"><Icon name="calendar" size={20}/></span><h2>Agendar serviço</h2><p>Preencha os dados para reservar uma visita técnica.</p><label>Tipo de serviço<select value={form.service} onChange={(e)=>setForm({...form,service:e.target.value})}>{services.map((service)=><option key={service.name}>{service.name}</option>)}</select></label><div className="agenda-form-row"><label>Nome do cliente<input required placeholder="Nome completo" value={form.client} onChange={(e)=>setForm({...form,client:e.target.value})}/></label><label>Telefone<input placeholder="(11) 99999-9999" value={form.phone} onChange={(e)=>setForm({...form,phone:e.target.value})}/></label></div><label>Veículo / identificação<input placeholder="Modelo e placa" value={form.vehicle} onChange={(e)=>setForm({...form,vehicle:e.target.value})}/></label><label>Endereço do serviço<input required placeholder="Rua, número, bairro" value={form.address} onChange={(e)=>setForm({...form,address:e.target.value})}/></label><div className="agenda-form-row"><label>Data<input required type="date" value={form.date} onChange={(e)=>setForm({...form,date:e.target.value})}/></label><label>Horário<select value={form.time} onChange={(e)=>setForm({...form,time:e.target.value})}>{hours.flatMap((hour)=>['00','30'].map((minute)=>`${String(hour).padStart(2,'0')}:${minute}`)).map((time)=><option key={time}>{time}</option>)}</select></label></div><label>Técnico responsável<select value={form.technician} onChange={(e)=>setForm({...form,technician:e.target.value})}>{technicians.map((person)=><option key={person.name}>{person.name}</option>)}</select></label><footer><button type="button" onClick={()=>setShowForm(false)}>Cancelar</button><button type="submit">Confirmar agendamento</button></footer></form></div>}
  </div>
}
