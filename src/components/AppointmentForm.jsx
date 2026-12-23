import { useState } from 'react'
import Icon from './Icon.jsx'
import ChatPanelHeader from './ChatPanelHeader.jsx'

const hours = Array.from({ length: 11 }, (_, i) => i + 8)
const todayId = () => {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export default function AppointmentForm({ services, technicians, appointments, initialClient = '', initialPhone = '', initialDate = todayId(), side = false, onCancel, onSubmit }) {
  const [form, setForm] = useState({ service: services[0]?.name || '', client: initialClient, phone: initialPhone, vehicle: '', technician: technicians.find((person) => person.roles.includes(services[0]?.name))?.name || '', date: initialDate, time: '09:00', address: '' })
  const [scheduleError, setScheduleError] = useState('')
  const availableTechnicians = technicians.filter((person) => person.roles.includes(form.service))

  function submit(event) {
    event.preventDefault()
    if (!form.client.trim() || !form.address.trim()) return
    const technician = availableTechnicians.find((person) => person.name === form.technician)
    if (!technician) return
    const conflict = appointments.some((item) => item.technician === form.technician && item.date === form.date && item.time === form.time)
    if (conflict) {
      setScheduleError('Este técnico já tem um serviço agendado nesse dia e horário.')
      return
    }
    onSubmit({ ...form, vehicle: form.vehicle || 'Veículo não informado', status: 'Confirmado', initials: technician.initials, color: technician.color })
  }

  return <div className={`agenda-modal-backdrop ${side ? 'appointment-side-backdrop chat-side-backdrop' : ''}`} onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel() }}>
    <form className={`agenda-modal ${side ? 'appointment-side-modal chat-side-panel chat-panel-form' : ''}`} onSubmit={submit} role="dialog" aria-modal={!side} aria-labelledby="appointment-form-title">
      {side ? (
        <ChatPanelHeader icon="calendar" title="Agendar serviço" titleId="appointment-form-title" description="Preencha os dados para reservar uma visita técnica." onClose={onCancel} />
      ) : (
        <>
          <button type="button" className="agenda-modal-close" onClick={onCancel} aria-label="Fechar">×</button>
          <span className="agenda-modal-icon"><Icon name="calendar" size={20} /></span>
          <h2 id="appointment-form-title">Agendar serviço</h2><p>Preencha os dados para reservar uma visita técnica.</p>
        </>
      )}
      <label>Tipo de serviço<select required value={form.service} onChange={(event) => { const service = event.target.value; setForm((current) => ({ ...current, service, technician: technicians.find((person) => person.roles.includes(service))?.name || '' })); setScheduleError('') }}>{services.map((service) => <option key={service.name}>{service.name}</option>)}</select></label>
      <div className="agenda-form-row"><label>Nome do cliente<input required placeholder="Nome completo" value={form.client} onChange={(event) => setForm({ ...form, client: event.target.value })} /></label><label>Telefone<input placeholder="(11) 99999-9999" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></label></div>
      <label>Veículo / identificação<input placeholder="Modelo e placa" value={form.vehicle} onChange={(event) => setForm({ ...form, vehicle: event.target.value })} /></label>
      <label>Endereço do serviço<input required placeholder="Rua, número, bairro" value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} /></label>
      <div className="agenda-form-row"><label>Data<input required type="date" value={form.date} onChange={(event) => { setForm({ ...form, date: event.target.value }); setScheduleError('') }} /></label><label>Horário<select value={form.time} onChange={(event) => { setForm({ ...form, time: event.target.value }); setScheduleError('') }}>{hours.flatMap((hour) => ['00', '30'].map((minute) => `${String(hour).padStart(2, '0')}:${minute}`)).map((time) => <option key={time}>{time}</option>)}</select></label></div>
      <label>Técnico responsável<select required value={form.technician} onChange={(event) => { setForm({ ...form, technician: event.target.value }); setScheduleError('') }}><option value="">Selecione um técnico</option>{availableTechnicians.map((person) => <option key={person.name}>{person.name}</option>)}</select></label>
      {scheduleError && <p className="agenda-form-error agenda-schedule-error" role="alert">{scheduleError}</p>}
      {services.length === 0 && <p className="agenda-form-error" role="alert">Cadastre um serviço antes de agendar.</p>}
      {availableTechnicians.length === 0 && services.length > 0 && <p className="agenda-form-error" role="alert">Não há técnico cadastrado para este serviço.</p>}
      <footer><button type="button" onClick={onCancel}>Cancelar</button><button type="submit" disabled={!services.length || !availableTechnicians.length}>Confirmar agendamento</button></footer>
    </form>
  </div>
}
