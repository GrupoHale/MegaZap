import { useEffect, useMemo, useRef, useState } from 'react'
import Icon from './Icon.jsx'
import { readLegacyRoutineCards, readPersistentData, writePersistentData } from '../services/persistentStore.js'

const dateId = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const weekStart = (value) => {
  const date = new Date(value.getFullYear(), value.getMonth(), value.getDate())
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7))
  return date
}
export default function Routine() {
  const [cards, setCards] = useState([])
  const [cardsLoaded, setCardsLoaded] = useState(false)
  const [storageError, setStorageError] = useState('')
  const [week, setWeek] = useState(() => weekStart(new Date()))
  const [showForm, setShowForm] = useState(false)
  const [selectedCard, setSelectedCard] = useState(null)
  const [form, setForm] = useState({ title: '', description: '', date: dateId(new Date()) })
  const [draggedId, setDraggedId] = useState(null)
  const [dropTarget, setDropTarget] = useState(null)
  const [isPanning, setIsPanning] = useState(false)
  const boardRef = useRef(null)
  const boardPan = useRef(null)

  useEffect(() => {
    let active = true
    readPersistentData('routine-cards')
      .then((saved) => {
        if (!active) return
        setCards(Array.isArray(saved) ? saved : readLegacyRoutineCards())
        setCardsLoaded(true)
      })
      .catch((error) => {
        if (active) setStorageError(`Não foi possível carregar as tarefas do D1: ${error.message}`)
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!cardsLoaded) return
    writePersistentData('routine-cards', cards)
      .then(() => setStorageError(''))
      .catch((error) => setStorageError(`Não foi possível salvar as tarefas no D1: ${error.message}`))
  }, [cards, cardsLoaded])

  const days = useMemo(() => Array.from({ length: 7 }, (_, index) => {
    const date = new Date(week)
    date.setDate(week.getDate() + index)
    return date
  }), [week])
  const weekLabel = `${days[0].toLocaleDateString('pt-BR', { day: '2-digit', month: 'long' })} – ${days[6].toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })}`

  function saveCards(next) {
    setCards(next)
  }

  function createCard(event) {
    event.preventDefault()
    const title = form.title.trim()
    if (!title) return
    saveCards([...cards, { id: `${Date.now()}-${Math.random()}`, title, description: form.description.trim(), date: form.date }])
    setForm({ title: '', description: '', date: dateId(new Date()) })
    setShowForm(false)
  }

  function moveCard(cardId, targetDate, beforeId = null) {
    const moving = cards.find((card) => String(card.id) === String(cardId))
    if (!moving) return
    const next = cards.filter((card) => String(card.id) !== String(cardId))
    const updated = { ...moving, date: targetDate }
    let position = beforeId == null ? -1 : next.findIndex((card) => String(card.id) === String(beforeId))
    if (position < 0) {
      const lastOnDate = next.reduce((last, card, index) => card.date === targetDate ? index : last, -1)
      position = lastOnDate + 1
    }
    next.splice(position, 0, updated)
    saveCards(next)
    setDraggedId(null)
    setDropTarget(null)
  }

  function startBoardPan(event) {
    if (event.button !== 0 || event.target.closest('.routine-card, button, input, textarea')) return
    boardPan.current = { pointerId: event.pointerId, startX: event.clientX, scrollLeft: boardRef.current.scrollLeft, moved: false }
    boardRef.current.setPointerCapture(event.pointerId)
  }

  function panBoard(event) {
    const pan = boardPan.current
    if (!pan || pan.pointerId !== event.pointerId) return
    const distance = event.clientX - pan.startX
    if (Math.abs(distance) > 4 && !pan.moved) {
      pan.moved = true
      setIsPanning(true)
    }
    if (pan.moved) {
      event.preventDefault()
      boardRef.current.scrollLeft = pan.scrollLeft - distance
    }
  }

  function stopBoardPan(event) {
    if (boardPan.current?.pointerId === event.pointerId) {
      boardPan.current = null
      setIsPanning(false)
    }
  }

  return <div className="routine-page">
    <div className="routine-heading"><div><div className="routine-eyebrow">ORGANIZAÇÃO <span>/</span> ROTINA</div><h1>Rotina</h1><p>Planeje tarefas por dia e mova os cartões conforme a rotina avança.</p></div><button className="routine-primary" onClick={() => { setForm({ title: '', description: '', date: dateId(new Date()) }); setShowForm(true) }}><Icon name="plus" size={17} /> Criar cartão</button></div>
    {storageError && <div role="alert" className="agenda-notice">{storageError}</div>}
    <div className="routine-content">
      <div className="routine-toolbar"><div className="routine-date-controls"><button onClick={() => setWeek((current) => new Date(current.getFullYear(), current.getMonth(), current.getDate() - 7))} aria-label="Semana anterior"><Icon name="chevron" size={15} className="routine-prev" /></button><button onClick={() => setWeek(weekStart(new Date()))}>Hoje</button><button onClick={() => setWeek((current) => new Date(current.getFullYear(), current.getMonth(), current.getDate() + 7))} aria-label="Próxima semana"><Icon name="chevron" size={15} /></button><strong>{weekLabel}</strong></div><span className="routine-toolbar-spacer" /><span className="routine-hint"><Icon name="transfer" size={14} /> Arraste cartões para mudar a data</span></div>
      <div className={`routine-board ${isPanning ? 'is-panning' : ''}`} ref={boardRef} onPointerDown={startBoardPan} onPointerMove={panBoard} onPointerUp={stopBoardPan} onPointerCancel={stopBoardPan}>{days.map((day) => {
        const id = dateId(day)
        const today = id === dateId(new Date())
        const items = cards.filter((card) => card.date === id)
        const label = day.toLocaleDateString('pt-BR', { weekday: 'long' })
        const allowDrop = (event) => {
          event.preventDefault()
          const cardElement = event.target.closest('[data-routine-card]')
          const cardId = event.dataTransfer.getData('text/plain') || draggedId
          let beforeId = null
          if (cardElement && String(cardElement.dataset.routineCard) !== String(cardId)) {
            const bounds = cardElement.getBoundingClientRect()
            const next = event.clientY < bounds.top + bounds.height / 2 ? cardElement : cardElement.nextElementSibling
            beforeId = next?.dataset.routineCard ?? null
          }
          setDropTarget({ date: id, beforeId })
        }
        const drop = (event) => {
          event.preventDefault()
          const cardId = event.dataTransfer.getData('text/plain') || draggedId
          if (cardId != null) moveCard(cardId, id, dropTarget?.date === id ? dropTarget.beforeId : null)
        }
        return <section className={`routine-column ${today ? 'today' : ''} ${dropTarget?.date === id ? 'drop-target' : ''}`} key={id} onDragOver={allowDrop} onDrop={drop}>
          <header><span className="routine-day-label">{label}</span><strong>{day.getDate()}</strong><span className="routine-count">{items.length}</span><button aria-label={`Criar cartão para ${day.toLocaleDateString('pt-BR')}`} onClick={() => { setForm({ title: '', description: '', date: id }); setShowForm(true) }}><Icon name="plus" size={15} /></button></header>
          <div className="routine-card-list" onDragOver={allowDrop} onDrop={drop}>{items.map((card) => <article key={card.id} data-routine-card={card.id} className={`routine-card ${String(draggedId) === String(card.id) ? 'dragging' : ''} ${dropTarget?.date === id && String(dropTarget.beforeId) === String(card.id) ? 'insert-before' : ''}`} draggable onClick={() => setSelectedCard(card)} onKeyDown={(event) => { if (event.target.closest('button')) return; if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedCard(card) } }} tabIndex={0} aria-label={`Ver detalhes do cartão ${card.title}`} onDragStart={(event) => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', String(card.id)); setDraggedId(card.id) }} onDragEnd={() => { setDraggedId(null); setDropTarget(null) }}><strong>{card.title}</strong>{card.description && <p>{card.description}</p>}<footer><span><Icon name="clock" size={12} /> Tarefa</span><button aria-label={`Excluir cartão ${card.title}`} onClick={(event) => { event.stopPropagation(); saveCards(cards.filter((item) => item.id !== card.id)) }}>×</button></footer></article>)}</div>
          <button className="routine-add-card" onClick={() => { setForm({ title: '', description: '', date: id }); setShowForm(true) }}><Icon name="plus" size={14} /> Adicionar cartão</button>
        </section>
      })}</div>
    </div>
    {selectedCard && <div className="routine-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedCard(null) }}><section className="routine-modal routine-detail-modal" role="dialog" aria-modal="true" aria-labelledby="routine-detail-title"><button type="button" className="routine-modal-close" aria-label="Fechar detalhes" onClick={() => setSelectedCard(null)}>×</button><span className="routine-modal-icon"><Icon name="file" size={20} /></span><span className="routine-detail-date"><Icon name="clock" size={14} />{new Date(`${selectedCard.date}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })}</span><h2 id="routine-detail-title">{selectedCard.title}</h2><div className="routine-detail-description"><small>DESCRIÇÃO</small><p>{selectedCard.description || 'Nenhuma descrição adicionada.'}</p></div><footer><button type="button" onClick={() => setSelectedCard(null)}>Fechar</button></footer></section></div>}
    {showForm && <div className="routine-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowForm(false) }}><form className="routine-modal" onSubmit={createCard}><button type="button" className="routine-modal-close" onClick={() => setShowForm(false)}>×</button><span className="routine-modal-icon"><Icon name="file" size={20} /></span><h2>Novo cartão</h2><p>Adicione uma tarefa à rotina da equipe.</p><label>Nome do cartão<input required autoFocus maxLength="100" placeholder="Ex.: Revisar os atendimentos do dia" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></label><label>Descrição<textarea rows="3" placeholder="Detalhes ou próximos passos" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label><label>Data<input required type="date" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} /></label><footer><button type="button" onClick={() => setShowForm(false)}>Cancelar</button><button type="submit">Criar cartão</button></footer></form></div>}
  </div>
}
