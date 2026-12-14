import { useEffect, useMemo, useState } from 'react'
import Avatar from './Avatar.jsx'
import Icon from './Icon.jsx'
import AgendaBoard from './AgendaBoard.jsx'
import AgendaTeam from './AgendaTeam.jsx'
import AppointmentForm from './AppointmentForm.jsx'
import { readAgendaData, saveAgendaData } from '../services/agendaStore.js'
import { readPersistentData, writePersistentData } from '../services/persistentStore.js'

const initialServices = [
  { name: 'Instalação', detail: 'Instalação de rastreador e configuração', duration: '1h 30min', color: 'install', icon: 'plus' },
  { name: 'Manutenção', detail: 'Diagnóstico e reparo do equipamento', duration: '1h', color: 'maintenance', icon: 'settings' },
  { name: 'Retirada', detail: 'Desinstalação e recolhimento do aparelho', duration: '1h', color: 'removal', icon: 'transfer' },
  { name: 'Inspeção', detail: 'Verificação preventiva do veículo', duration: '45min', color: 'inspection', icon: 'check' },
]
const initialTechnicians = [
  { name: 'Carlos Mendes', roles: ['Instala\u00e7\u00e3o'], initials: 'CM', color: 'blue' },
  { name: 'Mariana Costa', roles: ['Inspe\u00e7\u00e3o'], initials: 'MC', color: 'lilac' },
  { name: 'Rafael Oliveira', roles: ['Manuten\u00e7\u00e3o'], initials: 'RO', color: 'mint' },
  { name: 'Bruno Santos', roles: ['Retirada'], initials: 'BS', color: 'peach' },
]
const hours = Array.from({ length: 11 }, (_, i) => i + 8)
const idFor = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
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
    [2, '10:00', 'Instalação', 'Juliana Freire', 'Renault Kwid · DEF4G56', 'Carlos Mendes', 'CM', 'blue', 'Rua Clélia, 312'],
    [2, '13:30', 'Retirada', 'André Ribeiro', 'Ford Ka · HIJ7K89', 'Bruno Santos', 'BS', 'peach', 'Av. Ibirapuera, 2200'],
    [3, '09:30', 'Manutenção', 'Beatriz Souza', 'Nissan Kicks · LMN1O23', 'Rafael Oliveira', 'RO', 'mint', 'Rua dos Pinheiros, 68'],
    [3, '13:00', 'Instalação', 'Marcelo Gomes', 'VW Polo · PQR4S56', 'Carlos Mendes', 'CM', 'blue', 'Rua Augusta, 1520'],
    [4, '08:30', 'Inspeção', 'Renata Dias', 'Fiat Pulse · TUV7W89', 'Mariana Costa', 'MC', 'lilac', 'Av. Jabaquara, 600'],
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
  const [appointments, setAppointments] = useState(() => readAgendaData()?.appointments || initialAppointments(new Date()))
  const [technicians, setTechnicians] = useState(() => readAgendaData()?.technicians || initialTechnicians)
  const [services, setServices] = useState(initialServices)
  const [servicesLoaded, setServicesLoaded] = useState(false)
  const [filter, setFilter] = useState('Todos os serviços')
  const [showForm, setShowForm] = useState(false)
  const [showServiceForm, setShowServiceForm] = useState(false)
  const [serviceForm, setServiceForm] = useState({ name: '', detail: '' })
  const [showTechnicianForm, setShowTechnicianForm] = useState(false)
  const [technicianForm, setTechnicianForm] = useState({ name: '', roles: initialServices[0]?.name ? [initialServices[0].name] : [] })
  const [notice, setNotice] = useState('')
  const weekDates = useMemo(() => Array.from({ length: 7 }, (_, index) => { const date = new Date(selectedWeek); date.setDate(date.getDate() + index); return date }), [selectedWeek])
  const visibleAppointments = useMemo(() => appointments.filter((appointment) => (filter === 'Todos os serviços' || appointment.service === filter) && weekDates.some((date) => idFor(date) === appointment.date)), [appointments, filter, weekDates])
  const todayId = idFor(new Date())
  useEffect(() => {
    let active = true
    readPersistentData('agenda-data')
      .then((saved) => {
        if (!active) return
        const legacyData = readAgendaData()
        setAppointments(Array.isArray(saved?.appointments) ? saved.appointments : legacyData?.appointments || initialAppointments(new Date()))
        setServices(Array.isArray(saved?.services) ? saved.services : legacyData?.services || initialServices)
        setServicesLoaded(true)
      })
      .catch((error) => {
        if (active) setNotice(`Não foi possível carregar os serviços do D1: ${error.message}`)
      })
    return () => { active = false }
  }, [])
  useEffect(() => {
    if (!servicesLoaded) return
    saveAgendaData({ appointments, technicians, services })
  }, [appointments, services, servicesLoaded, technicians])
  useEffect(() => {
    if (!servicesLoaded) return
    writePersistentData('agenda-data', { appointments, services })
      .catch((error) => setNotice(`Não foi possível salvar os serviços no D1: ${error.message}`))
  }, [appointments, services, servicesLoaded])
  const completeForm = (form) => {
    setAppointments((current) => [...current, { ...form, id: Date.now() }])
    setShowForm(false)
    setNotice('Serviço agendado com sucesso.')
    setSelectedWeek(weekStart(new Date(`${form.date}T12:00:00`)))
  }
  const moveAppointment = (appointmentId, date) => setAppointments((current) => current.map((appointment) => String(appointment.id) === String(appointmentId) ? { ...appointment, date } : appointment))
  const openForm = (date = idFor(new Date())) => setShowForm(true)
  const createService = (event) => {
    event.preventDefault()
    const name = serviceForm.name.trim()
    const detail = serviceForm.detail.trim()
    if (!name || !detail || services.some((service) => service.name.toLowerCase() === name.toLowerCase())) return
    setServices((current) => [...current, { name, detail, duration: 'Personalizado', color: 'custom', icon: 'check' }])
    setServiceForm({ name: '', detail: '' })
    setShowServiceForm(false)
  }
  const deleteService = (name) => {
    setServices((current) => current.filter((service) => service.name !== name))
    setTechnicians((current) => current.map((person) => ({ ...person, roles: person.roles.filter((role) => role !== name) })))
    if (filter === name) setFilter('Todos os servi\u00e7os')
  }
  const createTechnician = (event) => {
    event.preventDefault()
    const name = technicianForm.name.trim()
    const roles = technicianForm.roles.filter((role) => services.some((service) => service.name === role))
    if (!name || !roles.length || technicians.some((person) => person.name.toLowerCase() === name.toLowerCase())) return
    const initials = name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('')
    const colors = ['blue', 'lilac', 'mint', 'peach']
    setTechnicians((current) => [...current, { name, roles, initials, color: colors[current.length % colors.length] }])
    setTechnicianForm({ name: '', roles: services[0]?.name ? [services[0].name] : [] })
    setShowTechnicianForm(false)
  }
  const completedStatus = 'Conclu\u00eddo'
  const toggleAppointmentComplete = (appointmentId) => setAppointments((current) => current.map((item) => String(item.id) === String(appointmentId) ? { ...item, status: item.status === completedStatus ? 'Confirmado' : completedStatus } : item))

  return <div className={`agenda-page ${section.startsWith('Calend') ? 'routine-page' : ''}`}>
    <div className="agenda-heading"><div><div className="agenda-eyebrow">OPERAÇÃO <span>/</span> AGENDA DE SERVIÇOS</div><h1>Agenda de serviços</h1><p>Planeje as visitas em campo e acompanhe cada atendimento da sua equipe.</p></div><button className="agenda-primary" onClick={() => openForm()}><Icon name="plus" size={17}/> Agendar serviço</button></div>
    <nav className="agenda-tabs" aria-label="Seções da agenda">{['Calendário', 'Serviços', 'Equipe'].map((item) => <button key={item} className={section === item ? 'active' : ''} onClick={() => onSectionChange?.(item)}>{item}</button>)}</nav>
    <div className={`agenda-content ${section.startsWith('Calend') ? 'routine-content' : ''}` }>
      {section === 'Calendário' ? <>
        {notice && <div className="agenda-notice">{notice}<button onClick={() => setNotice('')}>×</button></div>}
        <AgendaBoard dates={weekDates} selectedWeek={selectedWeek} setSelectedWeek={setSelectedWeek} filter={filter} setFilter={setFilter} services={services} appointments={visibleAppointments} todayId={todayId} onMove={moveAppointment} onCreate={openForm} onToggleComplete={toggleAppointmentComplete} />
      </> : section === 'Serviços' ? <div className="agenda-directory"><div className="agenda-section-heading"><div><h2>Catálogo de serviços</h2><p>Tipos de atendimento disponíveis para agendamento</p></div><button className="agenda-primary" onClick={() => setShowServiceForm(true)}><Icon name="plus" size={16}/> Adicionar serviço</button></div><div className="agenda-service-grid">{services.map((service)=><article className="agenda-service-card" key={service.name}><span className={`agenda-service-icon ${service.color}`}><Icon name={service.icon} size={20}/></span><div><h3>{service.name}</h3><p>{service.detail}</p></div><footer><span><Icon name="clock" size={14}/>{service.duration}</span><div className="agenda-service-actions"><button type="button" className="agenda-service-delete" aria-label={`Excluir serviço ${service.name}`} title="Excluir serviço" onClick={()=>deleteService(service.name)}><Icon name="trash" size={15}/></button></div></footer></article>)}</div></div> : section === 'Equipe' ? <AgendaTeam technicians={technicians} appointments={appointments} dates={weekDates} selectedWeek={selectedWeek} setSelectedWeek={setSelectedWeek} onAdd={() => { setTechnicianForm({ name: '', roles: services[0]?.name ? [services[0].name] : [] }); setShowTechnicianForm(true) }} /> : <div className="agenda-directory"><div className="agenda-section-heading"><div><h2>Clientes atendidos</h2><p>Clientes com serviços agendados nesta semana</p></div><label className="agenda-search"><Icon name="search" size={16}/><input placeholder="Buscar clientes..." onChange={(event)=>setNotice(event.target.value ? `Buscando por “${event.target.value}”` : '')}/></label></div><div className="agenda-appointment-list"><div className="agenda-list-head agenda-client-head"><span>CLIENTE</span><span>VEÍCULO</span><span>PRÓXIMO SERVIÇO</span><span>ENDEREÇO</span></div>{visibleAppointments.map((item)=><div className="agenda-list-row agenda-client-row" key={item.id}><span className="agenda-client-name"><Avatar initials={item.initials} color={item.color}/><b>{item.client}</b></span><span>{item.vehicle}</span><span>{item.service} · {dateLabel(new Date(`${item.date}T12:00:00`),{day:'2-digit',month:'short'})}, {item.time}</span><span>{item.address}</span></div>)}</div></div>}
    </div>
    {showTechnicianForm && <div className="agenda-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowTechnicianForm(false) }}><form className="agenda-modal" onSubmit={createTechnician}><button type="button" className="agenda-modal-close" onClick={() => setShowTechnicianForm(false)}>×</button><span className="agenda-modal-icon"><Icon name="users" size={20}/></span><h2>Adicionar técnico</h2><p>Cadastre o colaborador e defina os serviços que ele realiza.</p><label>Nome do técnico<input required autoFocus maxLength="80" placeholder="Nome completo" value={technicianForm.name} onChange={(event) => setTechnicianForm({ ...technicianForm, name: event.target.value })}/></label><fieldset className="agenda-role-fieldset"><legend>Fun&#231;&#245;es</legend><div>{services.map((service) => <label key={service.name}><input type="checkbox" checked={technicianForm.roles.includes(service.name)} onChange={() => setTechnicianForm((current) => ({ ...current, roles: current.roles.includes(service.name) ? current.roles.filter((role) => role !== service.name) : [...current.roles, service.name] }))}/><span>{service.name}</span></label>)}</div></fieldset>{services.length === 0 && <p className="agenda-form-error">Cadastre um serviço antes de adicionar um técnico.</p>}<footer><button type="button" onClick={() => setShowTechnicianForm(false)}>Cancelar</button><button type="submit" disabled={services.length === 0 || technicianForm.roles.length === 0}>Cadastrar técnico</button></footer></form></div>}
    {showServiceForm && <div className="agenda-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowServiceForm(false) }}><form className="agenda-modal" onSubmit={createService}><button type="button" className="agenda-modal-close" onClick={() => setShowServiceForm(false)}>×</button><span className="agenda-modal-icon"><Icon name="layers" size={20}/></span><h2>Cadastrar serviço</h2><p>Informe o nome e a descrição para adicionar ao catálogo.</p><label>Nome do serviço<input required maxLength="60" autoFocus placeholder="Ex.: Higienização" value={serviceForm.name} onChange={(event) => setServiceForm({ ...serviceForm, name: event.target.value })}/></label><label>Descrição<textarea required rows="4" maxLength="300" placeholder="Descreva o que está incluído no serviço" value={serviceForm.detail} onChange={(event) => setServiceForm({ ...serviceForm, detail: event.target.value })}/></label><footer><button type="button" onClick={() => setShowServiceForm(false)}>Cancelar</button><button type="submit">Cadastrar serviço</button></footer></form></div>}
    {showForm && <AppointmentForm services={services} technicians={technicians} appointments={appointments} onCancel={() => setShowForm(false)} onSubmit={completeForm}/>}
  </div>
}
