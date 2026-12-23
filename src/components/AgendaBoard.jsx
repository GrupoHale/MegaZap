import { useRef, useState } from 'react'
import Avatar from './Avatar.jsx'
import Icon from './Icon.jsx'

const serviceColor = { Instalação: 'install', Manutenção: 'maintenance', Retirada: 'removal', Inspeção: 'inspection' }
const dateId = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const completedStatus = 'Conclu\u00eddo'

export default function AgendaBoard({ dates, selectedWeek, setSelectedWeek, filter, setFilter, services, appointments, todayId, onMove, onCreate, onToggleComplete }) {
  const [selected, setSelected] = useState(null)
  const [draggedId, setDraggedId] = useState(null)
  const [dropDate, setDropDate] = useState(null)
  const [panning, setPanning] = useState(false)
  const boardRef = useRef(null)
  const panRef = useRef(null)
  const label = `${dates[0].toLocaleDateString('pt-BR', { day: '2-digit', month: 'long' })} – ${dates[6].toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })}`

  const toggleSelectedComplete = () => {
    const status = selected.status === completedStatus ? 'Confirmado' : completedStatus
    onToggleComplete(selected.id)
    setSelected({ ...selected, status })
  }

  const startPan = (event) => {
    if (event.button !== 0 || event.target.closest('.routine-card, button, input, select')) return
    panRef.current = { id: event.pointerId, x: event.clientX, left: boardRef.current.scrollLeft, moved: false }
    boardRef.current.setPointerCapture(event.pointerId)
  }
  const movePan = (event) => {
    const pan = panRef.current
    if (!pan || pan.id !== event.pointerId) return
    const distance = event.clientX - pan.x
    if (Math.abs(distance) > 4 && !pan.moved) { pan.moved = true; setPanning(true) }
    if (pan.moved) { event.preventDefault(); boardRef.current.scrollLeft = pan.left - distance }
  }
  const stopPan = (event) => {
    if (panRef.current?.id === event.pointerId) { panRef.current = null; setPanning(false) }
  }

  return <>
    <div className="routine-toolbar agenda-board-toolbar"><div className="routine-date-controls"><button onClick={() => setSelectedWeek(new Date(selectedWeek.getFullYear(), selectedWeek.getMonth(), selectedWeek.getDate() - 7))} aria-label="Semana anterior"><Icon name="chevron" size={15} className="routine-prev" /></button><button onClick={() => { const current = new Date(); const monday = new Date(current.getFullYear(), current.getMonth(), current.getDate() - ((current.getDay() + 6) % 7)); setSelectedWeek(monday) }}>Hoje</button><button onClick={() => setSelectedWeek(new Date(selectedWeek.getFullYear(), selectedWeek.getMonth(), selectedWeek.getDate() + 7))} aria-label="Próxima semana"><Icon name="chevron" size={15} /></button><strong>{label}</strong></div><span className="routine-toolbar-spacer" /><label className="agenda-board-filter"><Icon name="filter" size={14} /><select value={filter} onChange={(event) => setFilter(event.target.value)}><option>Todos os serviços</option>{services.map((service) => <option key={service.name}>{service.name}</option>)}</select></label><span className="routine-hint"><Icon name="transfer" size={14} /> Arraste cartões para mudar a data</span></div>
    <div className={`routine-board ${panning ? 'is-panning' : ''}`} ref={boardRef} onPointerDown={startPan} onPointerMove={movePan} onPointerUp={stopPan} onPointerCancel={stopPan}>
      {dates.map((date) => {
        const id = dateId(date)
        const items = appointments.filter((appointment) => appointment.date === id).sort((a, b) => a.time.localeCompare(b.time))
        const allowDrop = (event) => {
          event.preventDefault()
          const dragged = event.dataTransfer.getData('text/plain') || draggedId
          const card = event.target.closest('[data-agenda-card]')
          const bounds = card?.getBoundingClientRect()
          const before = card && String(card.dataset.agendaCard) !== String(dragged) && event.clientY < bounds.top + bounds.height / 2 ? card.dataset.agendaCard : null
          setDropDate({ date: id, before })
        }
        const drop = (event) => {
          event.preventDefault()
          event.stopPropagation()
          const appointmentId = event.dataTransfer.getData('text/plain') || draggedId
          if (appointmentId != null) onMove(appointmentId, id)
          setDraggedId(null)
          setDropDate(null)
        }
        return <section key={id} className={`routine-column ${id === todayId ? 'today' : ''} ${dropDate?.date === id ? 'drop-target' : ''}`} onDragOver={allowDrop} onDrop={drop}>
          <header><span className="routine-day-label">{date.toLocaleDateString('pt-BR', { weekday: 'long' })}</span><strong>{date.getDate()}</strong><span className="routine-count">{items.length}</span><button aria-label={`Agendar para ${date.toLocaleDateString('pt-BR')}`} onClick={() => onCreate(id)}><Icon name="plus" size={15} /></button></header>
          <div className="routine-card-list" onDragOver={allowDrop} onDrop={drop}>{items.map((item) => <article key={item.id} data-agenda-card={item.id} className={`routine-card agenda-board-card ${String(draggedId) === String(item.id) ? 'dragging' : ''}`} draggable tabIndex={0} aria-label={`Ver agendamento de ${item.client}`} onClick={() => setSelected(item)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelected(item) } }} onDragStart={(event) => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', String(item.id)); setDraggedId(item.id) }} onDragEnd={() => { setDraggedId(null); setDropDate(null) }}><div className="agenda-board-card-top"><strong>{item.time}</strong><span className={`agenda-board-service ${serviceColor[item.service] || ''}`}>{item.service}</span></div><strong>{item.client}</strong><p>{item.vehicle}</p><footer><Avatar initials={item.initials} color={item.color} size="small" /><small>{item.technician}</small><span className={`agenda-board-status ${item.status === completedStatus ? 'done' : ''}`}>{item.status === completedStatus ? 'Realizado' : item.status}</span></footer></article>)}</div>
          <button className="routine-add-card" onClick={() => onCreate(id)}><Icon name="plus" size={14} /> Agendar serviço</button>
        </section>
      })}
    </div>
    {selected && <div className="routine-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null) }}><section className="routine-modal routine-detail-modal" role="dialog" aria-modal="true" aria-labelledby="agenda-detail-title"><button type="button" className="routine-modal-close" aria-label="Fechar detalhes" onClick={() => setSelected(null)}>×</button><span className="routine-modal-icon"><Icon name="calendar" size={20} /></span><span className="routine-detail-date"><Icon name="clock" size={14} />{new Date(`${selected.date}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })} · {selected.time}</span><h2 id="agenda-detail-title">{selected.service} · {selected.client}</h2><div className="agenda-detail-fields"><p><small>VEÍCULO</small><b>{selected.vehicle}</b></p><p><small>TÉCNICO RESPONSÁVEL</small><b>{selected.technician}</b></p><p><small>ENDEREÇO</small><b>{selected.address}</b></p><p><small>STATUS</small><b>{selected.status === completedStatus ? 'Realizado' : selected.status}</b></p>{selected.phone && <p><small>TELEFONE</small><b>{selected.phone}</b></p>}</div><footer><button type="button" className={`agenda-complete-service ${selected.status === completedStatus ? 'completed' : ''}`} onClick={toggleSelectedComplete}><Icon name="check" size={15} />{selected.status === completedStatus ? 'Reabrir serviço' : 'Marcar como realizado'}</button><button type="button" onClick={() => setSelected(null)}>Fechar</button></footer></section></div>}
  </>
}
