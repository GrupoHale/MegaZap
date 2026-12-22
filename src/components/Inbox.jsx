import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import Avatar from './Avatar.jsx'
import AudioMessage from './AudioMessage.jsx'
import ConfirmEndModal from './ConfirmEndModal.jsx'
import ConversationHistoryModal from './ConversationHistoryModal.jsx'
import Icon from './Icon.jsx'
import StartChatModal from './StartChatModal.jsx'
import TransferModal from './TransferModal.jsx'
import AppointmentForm from './AppointmentForm.jsx'
import ScheduleNextContactModal from './ScheduleNextContactModal.jsx'
import CreateTicketForm from './CreateTicketForm.jsx'
import CreateDealForm from './CreateDealForm.jsx'
import { fetchTestInbox, sendMediaMessage, sendTestMessage, updateConversationStatus } from '../services/gupshupTest.js'
import { defaultServices, defaultTechnicians, readAgendaData, saveAgendaData } from '../services/agendaStore.js'
import { getTenantStorageKey } from '../services/tenantStorageScope.js'
import { readLegacyRoutineCards, readPersistentData, writePersistentData } from '../services/persistentStore.js'
import { normalizePhone as normalizeValidPhone, samePhone } from '../utils/phone.js'
import { createRecordedAudioFile, MAX_AUDIO_RECORDING_SECONDS } from '../utils/audioRecording.js'
import {
  filterConversationsForOperator, getTransferNotificationMessages, isChatbotConversation, isWaitingConversation,
} from '../utils/conversationQueue.js'
import { canSendFreeformMessage, isCustomerWindowOpen } from '../utils/customerMessagingWindow.js'
import {
  getConversationOperatorName, getMessageDateInfo, getMessageOperatorName, getMessagesForPhone,
} from '../utils/messageHistory.js'
import { calculateLeadTemperature, refreshCachedLeadTemperature } from '../utils/leadTemperature.js'
import { formatEnvironmentMessage, selectEnvironmentMessage } from '../utils/environmentSettings.js'
import { getQuickReplyCommand } from '../utils/quickReplies.js'

const statusClass = { Aguardando: 'waiting', 'Em atendimento': 'in-progress', Resolvido: 'resolved' }
const LEAD_TEMPERATURE_STORAGE_KEY = 'megazap-lead-temperatures'
const leadTemperatureLabels = { cold: 'Frio', warm: 'Morno', hot: 'Quente' }
const conversationFilters = [
  { label: 'Em andamento', matches: (conversation) => conversation.status === 'Em atendimento' },
  { label: 'Fila de espera', matches: isWaitingConversation },
  { label: 'IA', matches: isChatbotConversation },
]
const composerEmojis = ['😀', '😂', '😊', '😍', '🥰', '😉', '🙌', '👏', '👍', '🙏', '❤️', '🎉', '🤔', '😅', '😢', '🔥', '✅', '✨']

function normalizePhone(phone) {
  return normalizeValidPhone(phone) || ''
}

function getSafeExternalUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return ''
  try {
    const url = new URL(value)
    return url.protocol === 'https:' ? url.href : ''
  } catch {
    return ''
  }
}

function getMessagePresentation(message, conversation) {
  const text = message.text || ''
  const operatorName = getMessageOperatorName(message, conversation)
  const operatorPrefix = operatorName && (
    text.startsWith(`${operatorName}:\n`) ? `${operatorName}:\n`
      : text.startsWith(`${operatorName}:\r\n`) ? `${operatorName}:\r\n`
        : ''
  )
  return {
    operatorName,
    text: operatorPrefix ? text.slice(operatorPrefix.length) : text,
  }
}

function formatRecordingDuration(value) {
  const seconds = Math.max(0, Math.floor(value))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

function getCurrentTimestamp() {
  return Date.now()
}

function readLeadTemperatureCache() {
  try {
    const cache = JSON.parse(window.localStorage.getItem(getTenantStorageKey(LEAD_TEMPERATURE_STORAGE_KEY)) || '{}')
    return cache && typeof cache === 'object' && !Array.isArray(cache) ? cache : {}
  } catch (error) {
    console.error('Não foi possível carregar as temperaturas salvas dos leads.', error)
    return {}
  }
}

export default function Inbox({ conversations, contacts, companies = [], departments, operators, currentOperator, quickReplies = [], templates = [], environmentSettings, initialContact, onInitialContactHandled, onNavigate, onTransfer, onEndConversation, onStartConversation, onCreateTicket, onCreateDeal, onContactUpdate }) {
  const [selectedId, setSelectedId] = useState(() => (
    filterConversationsForOperator(conversations, currentOperator, departments)
      .find((conversation) => conversation.status === 'Em atendimento')?.id
  ))
  const [mobileChatOpen, setMobileChatOpen] = useState(false)
  const [filter, setFilter] = useState('Em andamento')
  const [search, setSearch] = useState('')
  const [message, setMessage] = useState('')
  const [quickReplyActiveIndex, setQuickReplyActiveIndex] = useState(0)
  const [composerMenu, setComposerMenu] = useState('')
  const [testInbox, setTestInbox] = useState({ mode: 'simulation', contacts: [], conversations: [], messagesByPhone: {} })
  const [conversationOverrides, setConversationOverrides] = useState({})
  const [readThrough, setReadThrough] = useState({})
  const [connectionError, setConnectionError] = useState('')
  const [sendError, setSendError] = useState('')
  const [sendFeedback, setSendFeedback] = useState('')
  const [sending, setSending] = useState(false)
  const [showDetails, setShowDetails] = useState(true)
  const [contactEdits, setContactEdits] = useState({})
  const [editingContactDetails, setEditingContactDetails] = useState(false)
  const [contactForm, setContactForm] = useState({ name: '', email: '', origin: '' })
  const [appointmentOpen, setAppointmentOpen] = useState(false)
  const [ticketOpen, setTicketOpen] = useState(false)
  const [dealOpen, setDealOpen] = useState(false)
  const [nextContactOpen, setNextContactOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [recentMessageLimit, setRecentMessageLimit] = useState(20)
  const [historyFilter, setHistoryFilter] = useState(null)
  const [transferOpen, setTransferOpen] = useState(false)
  const [confirmEndOpen, setConfirmEndOpen] = useState(false)
  const [contactPickerOpen, setContactPickerOpen] = useState(false)
  const [contactSearch, setContactSearch] = useState('')
  const [startChatContact, setStartChatContact] = useState(null)
  const [standaloneContact, setStandaloneContact] = useState(null)
  const [previewOnly, setPreviewOnly] = useState(false)
  const [templateReplyCheckpoint, setTemplateReplyCheckpoint] = useState(null)
  const chatSidePanelOpen = historyOpen || transferOpen || appointmentOpen || confirmEndOpen
    || nextContactOpen || ticketOpen || dealOpen

  // Helper function to manage modal states - closes all modals and opens the specified one
  // If the modal is already open, it closes it (toggle behavior)
  const openModal = (modalName) => {
    const isOpening = modalName === 'history' && !historyOpen
      || modalName === 'transfer' && !transferOpen
      || modalName === 'appointment' && !appointmentOpen
      || modalName === 'confirmEnd' && !confirmEndOpen
      || modalName === 'nextContact' && !nextContactOpen
      || modalName === 'ticket' && !ticketOpen
      || modalName === 'deal' && !dealOpen
      || modalName === 'contactPicker' && !contactPickerOpen
      || modalName === 'startChat' && !startChatContact

    // Close all modals first
    setHistoryOpen(false)
    setTransferOpen(false)
    setAppointmentOpen(false)
    setConfirmEndOpen(false)
    setNextContactOpen(false)
    setTicketOpen(false)
    setDealOpen(false)
    setContactPickerOpen(false)
    setStartChatContact(null)
    setShowDetails(false)

    // Open the requested modal if it wasn't already open (toggle)
    if (isOpening) {
      switch (modalName) {
        case 'history':
          setHistoryOpen(true)
          break
        case 'transfer':
          setTransferOpen(true)
          break
        case 'appointment':
          setAppointmentOpen(true)
          break
        case 'confirmEnd':
          setConfirmEndOpen(true)
          break
        case 'nextContact':
          setNextContactOpen(true)
          break
        case 'ticket':
          setTicketOpen(true)
          break
        case 'deal':
          setDealOpen(true)
          break
        case 'contactPicker':
          setContactPickerOpen(true)
          break
        case 'startChat':
          setStartChatContact(selected)
          break
      }
    }
  }
  const [audioRecordingState, setAudioRecordingState] = useState('idle')
  const [audioRecordingSeconds, setAudioRecordingSeconds] = useState(0)
  const [audioRecordingUrl, setAudioRecordingUrl] = useState('')
  const [audioRecordingFile, setAudioRecordingFile] = useState(null)
  const [leadTemperatureCache] = useState(readLeadTemperatureCache)
  const [agendaAppointments, setAgendaAppointments] = useState(() => readAgendaData()?.appointments || [])
  const [leadTemperatureNow, setLeadTemperatureNow] = useState(0)
  const messagesAreaRef = useRef(null)
  const fileInputRef = useRef(null)
  const composerToolbarRef = useRef(null)
  const messageInputRef = useRef(null)
  const messageAudioContextRef = useRef(null)
  const audioRecorderRef = useRef(null)
  const audioStreamRef = useRef(null)
  const audioChunksRef = useRef([])
  const audioTimerRef = useRef(null)
  const audioStartedAtRef = useRef(0)
  const audioSessionRef = useRef(0)
  const audioPreviewUrlRef = useRef('')
  const audioDestinationRef = useRef('')
  const seenIncomingMessagesRef = useRef(null)
  const previousConversationStatesRef = useRef(null)
  const initialInboxSelectionRef = useRef(false)
  const inboxMutationVersionRef = useRef(0)
  const inboxContactsRef = useRef(new Map(contacts.map((contact) => [
    normalizePhone(contact.phone) || String(contact.id),
    contact,
  ])))
  const onContactUpdateRef = useRef(onContactUpdate)
  onContactUpdateRef.current = onContactUpdate
  const leadTemperatureCacheRef = useRef(leadTemperatureCache)

  function applyInboxSnapshot(snapshot) {
    inboxMutationVersionRef.current += 1
    setTestInbox(snapshot)
  }

  useEffect(() => {
    const initialUpdate = window.setTimeout(() => setLeadTemperatureNow(Date.now()), 0)
    const interval = window.setInterval(() => setLeadTemperatureNow(Date.now()), 60_000)
    return () => {
      window.clearTimeout(initialUpdate)
      window.clearInterval(interval)
    }
  }, [])

  useEffect(() => {
    if (!initialContact) return
    const conversation = conversations.find((item) => samePhone(item.phone, initialContact.phone))
    setStandaloneContact(initialContact)
    setPreviewOnly(true)
    setSelectedId(conversation?.id ?? null)
    setMobileChatOpen(true)
    onInitialContactHandled?.()
  }, [initialContact])

  useEffect(() => () => {
    audioSessionRef.current += 1
    const recorder = audioRecorderRef.current
    if (recorder && recorder.state !== 'inactive') recorder.stop()
    audioStreamRef.current?.getTracks().forEach((track) => track.stop())
    if (audioTimerRef.current) window.clearInterval(audioTimerRef.current)
    if (audioPreviewUrlRef.current) URL.revokeObjectURL(audioPreviewUrlRef.current)
  }, [])

  useEffect(() => {
    if (!composerMenu) return undefined
    function closeComposerMenu(event) {
      if (!composerToolbarRef.current?.contains(event.target)) setComposerMenu('')
    }
    document.addEventListener('pointerdown', closeComposerMenu)
    return () => document.removeEventListener('pointerdown', closeComposerMenu)
  }, [composerMenu])

  const allContacts = useMemo(() => {
    const merged = [...contacts]
    for (const testContact of testInbox.contacts) {
      const index = merged.findIndex((contactItem) => (
        samePhone(contactItem.phone, testContact.phone)
      ))
      if (index === -1) merged.unshift(testContact)
      else merged[index] = { ...merged[index], ...testContact, id: merged[index].id }
    }
    return merged.map((item) => ({
      ...item,
      ...(contactEdits[item.id == null ? `phone:${normalizePhone(item.phone)}` : `id:${item.id}`] || {}),
    }))
  }, [contacts, contactEdits, testInbox.contacts])
  const mergedConversations = useMemo(() => {
    const contactsByName = new Map(contacts.map((item) => [item.name, item]))
    const merged = []

    for (const conversation of conversations) {
      const phone = conversation.phone || contactsByName.get(conversation.name)?.phone
      const index = phone
        ? merged.findIndex((item) => samePhone(item.phone, phone))
        : -1
      if (index === -1) merged.push({ ...conversation, phone })
      else merged[index] = { ...merged[index], ...conversation, id: merged[index].id, phone: merged[index].phone || phone }
    }

    for (const testConversation of testInbox.conversations) {
      const index = merged.findIndex((conversation) => (
        samePhone(conversation.phone, testConversation.phone)
      ))
      if (index === -1) merged.unshift(testConversation)
      else merged[index] = { ...merged[index], ...testConversation, id: merged[index].id }
    }

    return merged.map((conversation) => {
      const combined = { ...conversation, ...conversationOverrides[conversation.id] }
      const department = departments.find((item) => String(item.id) === String(combined.departmentId)
        || item.queueName === combined.queue || item.name === combined.queue)
      return { ...combined, departmentId: combined.departmentId || (department ? String(department.id) : null), departmentName: combined.departmentName || department?.name || '' }
    })
  }, [contacts, conversations, conversationOverrides, departments, testInbox.conversations])
  const allConversations = useMemo(() => (
    filterConversationsForOperator(mergedConversations, currentOperator, departments)
  ), [currentOperator, departments, mergedConversations])
  const standaloneConversation = standaloneContact
    ? { ...standaloneContact, id: `contact-${standaloneContact.id || normalizePhone(standaloneContact.phone)}`, status: 'Resolvido', queue: '', preview: '' }
    : null
  const selectedConversation = allConversations.find((conversation) => (
    String(conversation.id) === String(selectedId)
  ))
  const selected = selectedId == null
    ? standaloneConversation
    : selectedConversation || null
  const matchingContact = allContacts.find((item) => (
    samePhone(item.phone, selected?.phone)
  )) || allContacts.find((item) => item.name === selected?.name)
  const contact = matchingContact || (selected ? {
    id: null,
    name: selected.name,
    phone: selected.phone,
    email: '',
    company: '',
    ...(contactEdits[`phone:${normalizePhone(selected.phone)}`] || {}),
  } : null)
  const contactCompany = contact?.companyId == null
    ? ''
    : companies.find((company) => String(company.id) === String(contact.companyId))?.name || ''
  const referralImageUrl = getSafeExternalUrl(selected?.referral?.imageUrl)
  const selectedPhone = normalizePhone(selected?.phone || contact?.phone)
  const selectedChatPhone = selected?.phone
  const selectedContactName = selected?.name || ''
  const leadOrigin = contact?.origin
    ? contact.origin
    : selected?.referral
      ? selected.referral.sourceType?.toLowerCase() === 'ad'
        ? `Anúncio - ${selected.referral.headline || (selected.referral.sourceId ? `Anúncio ${selected.referral.sourceId}` : 'Anúncio do WhatsApp')}`
        : selected.referral.headline || selected.referral.sourceType || 'Não informado'
      : 'Não informado'

  function beginContactEdit() {
    if (!contact) return
    setContactForm({
      name: contact.name || selected?.name || '',
      email: contact.email || '',
      origin: contact.origin || '',
    })
    setEditingContactDetails(true)
  }

  function saveContactDetails(event) {
    event.preventDefault()
    if (!contact || !selected) return
    const name = contactForm.name.trim()
    if (!name) return
    const initials = name.split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase()
    const updatedContact = {
      ...contact,
      name,
      email: contactForm.email.trim(),
      origin: contactForm.origin,
      initials,
    }
    const editKey = contact.id == null ? `phone:${normalizePhone(contact.phone)}` : `id:${contact.id}`
    setContactEdits((current) => ({ ...current, [editKey]: updatedContact }))
    onContactUpdate?.(updatedContact)
    setConversationOverrides((current) => ({
      ...current,
      [selected.id]: { ...current[selected.id], name, initials },
    }))
    setStandaloneContact((current) => (
      current && samePhone(current.phone, contact.phone) ? { ...current, ...updatedContact } : current
    ))
    setEditingContactDetails(false)
  }
  const allChatMessages = useMemo(() => (
    selectedChatPhone ? getMessagesForPhone(testInbox.messagesByPhone, selectedChatPhone) : []
  ), [selectedChatPhone, testInbox.messagesByPhone])

  const chatMessages = useMemo(() => {
    let messages = allChatMessages

    if (historyFilter) {
      const { start, end } = historyFilter
      messages = messages.filter((message) => {
        const date = message.date || ''
        return date >= start && date <= end
      })
    } else {
      messages = messages.slice(-recentMessageLimit)
    }

    return messages
  }, [allChatMessages, historyFilter, recentMessageLimit])
  const cachedLeadTemperature = selectedPhone ? leadTemperatureCacheRef.current[selectedPhone] : null
  const leadTemperature = useMemo(() => {
    const result = calculateLeadTemperature({
      messages: chatMessages,
      appointments: agendaAppointments,
      phone: selectedPhone,
      contactName: selectedContactName,
      now: leadTemperatureNow,
    })
    if (chatMessages.length === 0 && result.appointmentCount === 0 && cachedLeadTemperature) {
      return refreshCachedLeadTemperature(cachedLeadTemperature, leadTemperatureNow) || result
    }
    return result
  }, [agendaAppointments, cachedLeadTemperature, chatMessages, leadTemperatureNow, selectedContactName, selectedPhone])

  useEffect(() => {
    if (!selectedPhone || !leadTemperature) return
    const nextCache = {
      ...leadTemperatureCacheRef.current,
      [selectedPhone]: { ...leadTemperature, calculatedAt: leadTemperatureNow },
    }
    try {
      window.localStorage.setItem(getTenantStorageKey(LEAD_TEMPERATURE_STORAGE_KEY), JSON.stringify(nextCache))
      leadTemperatureCacheRef.current = nextCache
    } catch (error) {
      console.error('Não foi possível salvar a temperatura do lead neste navegador.', error)
    }
  }, [leadTemperature, leadTemperatureNow, selectedPhone])

  useEffect(() => {
    setHistoryFilter(null)
  }, [selectedId])

  const customerWindowOpen = isCustomerWindowOpen(allChatMessages)
  const customerMessages = allChatMessages.filter((item) => item.from === 'customer')
  const latestIncomingMessageId = customerMessages[customerMessages.length - 1]?.id
  const awaitingTemplateReply = samePhone(templateReplyCheckpoint?.phone, selectedPhone)
    && (templateReplyCheckpoint.messageCount !== undefined
      ? templateReplyCheckpoint.messageCount === customerMessages.length
      : (templateReplyCheckpoint.messageId ?? null) === (latestIncomingMessageId ?? null))
  const requiresInitialTemplate = selected?.status === 'Em atendimento'
    && !previewOnly
    && !customerWindowOpen
  const showTemplateAction = requiresInitialTemplate
  const canReply = canSendFreeformMessage({
    conversation: selected,
    previewOnly,
    customerWindowOpen,
  })
  const quickReplyCommandMatch = canReply ? getQuickReplyCommand(message) : null
  const quickReplySuggestions = quickReplyCommandMatch
    ? quickReplies.filter((reply) => (
      reply.message?.trim()
      && reply.shortcut?.toLocaleLowerCase('pt-BR').startsWith(quickReplyCommandMatch.query.toLocaleLowerCase('pt-BR'))
    ))
    : []
  const isConversationStarted = selected?.status === 'Em atendimento'
  const canTransfer = selected?.status !== 'Resolvido'
  function createTicketForSelectedChat() {
    openModal('ticket')
  }

  function createDealForSelectedChat() {
    setSendError('')
    setSendFeedback('')
    openModal('deal')
  }

  function submitChatDeal(dealData) {
    onCreateDeal(dealData)
    setDealOpen(false)
    setSendError('')
    setSendFeedback('Negociação criada no CRM.')
  }

  async function submitChatTicket(ticketData) {
    const ticket = onCreateTicket(ticketData)
    setTicketOpen(false)
    setSendError('')
    setSendFeedback('')

    if (!selectedPhone) {
      setSendError(`Ticket ${ticket.id} criado, mas não foi possível enviar a notificação: este contato não tem telefone cadastrado.`)
      return
    }

    const ticketMessage = [
      `Olá, ${selected.name}!`,
      'Seu ticket foi criado com sucesso.',
      `Protocolo: ${ticket.id}`,
      `Assunto: ${ticket.subject}`,
      `Prioridade: ${ticket.priority}\n`,
      'Nossa equipe acompanhará sua solicitação e responderá por aqui.',
    ].join('\n')

    setSending(true)
    try {
      const result = await sendTestMessage({
        destination: selectedPhone,
        name: selected.name,
        text: ticketMessage,
        operatorName: currentOperator?.name,
      })
      applyInboxSnapshot(result)
      setSendFeedback(result.delivery === 'simulation'
        ? `Ticket ${ticket.id} criado. Notificação registrada na simulação local; não enviada pelo WhatsApp.`
        : `Ticket ${ticket.id} criado e notificação aceita pela Gupshup para processamento.`)
    } catch (error) {
      setSendError(`Ticket ${ticket.id} criado, mas não foi possível enviar a notificação: ${error.message}`)
    } finally {
      setSending(false)
    }
  }
  const filtered = useMemo(() => allConversations.filter((conversation) => {
    const matchesSearch = `${conversation.name} ${conversation.preview}`.toLowerCase().includes(search.toLowerCase())
    const activeFilter = conversationFilters.find((item) => item.label === filter)
    return matchesSearch && activeFilter?.matches(conversation)
  }), [allConversations, filter, search])

  function playTonePattern({ repetitions, interval, duration, volume: volumeLevel }) {
    try {
      const audioContext = messageAudioContextRef.current
        || (window.AudioContext ? new window.AudioContext() : null)
      if (!audioContext) return
      messageAudioContextRef.current = audioContext

      const playTones = () => {
        if (audioContext.state !== 'running') return
        const startAt = audioContext.currentTime
        for (let index = 0; index < repetitions; index += 1) {
          const toneStart = startAt + index * interval
          const oscillator = audioContext.createOscillator()
          const gain = audioContext.createGain()
          oscillator.type = 'sine'
          oscillator.frequency.value = index % 2 === 0 ? 880 : 1174
          gain.gain.setValueAtTime(0.0001, toneStart)
          gain.gain.exponentialRampToValueAtTime(volumeLevel, toneStart + 0.015)
          gain.gain.exponentialRampToValueAtTime(0.0001, toneStart + duration)
          oscillator.connect(gain)
          gain.connect(audioContext.destination)
          oscillator.start(toneStart)
          oscillator.stop(toneStart + duration + 0.01)
        }
      }

      if (audioContext.state === 'running') playTones()
      else if (audioContext.state === 'suspended') {
        audioContext.resume().then(playTones).catch((error) => {
          console.error('Não foi possível reproduzir o aviso sonoro.', error)
        })
      }
    } catch (error) {
      console.error('Não foi possível reproduzir o aviso sonoro.', error)
    }
  }

  function playIncomingMessageTone() {
    playTonePattern({ repetitions: 2, interval: 0.17, duration: 0.14, volume: 0.16 })
  }

  function playWaitingQueueAlert() {
    playTonePattern({ repetitions: 9, interval: 0.35, duration: 0.2, volume: 0.45 })
  }

  useEffect(() => {
    if (!window.AudioContext) return undefined

    const unlockAudio = () => {
      try {
        const audioContext = messageAudioContextRef.current || new window.AudioContext()
        messageAudioContextRef.current = audioContext
        if (audioContext.state !== 'running') {
          audioContext.resume().catch((error) => {
            console.error('Não foi possível habilitar o aviso sonoro de novas mensagens.', error)
          })
        }
      } catch (error) {
        console.error('Não foi possível habilitar o aviso sonoro de novas mensagens.', error)
      }
    }

    window.addEventListener('pointerdown', unlockAudio)
    window.addEventListener('keydown', unlockAudio)
    window.addEventListener('click', unlockAudio)
    return () => {
      window.removeEventListener('pointerdown', unlockAudio)
      window.removeEventListener('keydown', unlockAudio)
      window.removeEventListener('click', unlockAudio)
      const audioContext = messageAudioContextRef.current
      if (audioContext && audioContext.state !== 'closed') {
        audioContext.close().catch((error) => {
          console.error('Não foi possível encerrar o áudio de notificações.', error)
        })
      }
    }
  }, [])

  useEffect(() => {
    let active = true
    let pending = false
    let refreshQueued = false
    let socket = null
    let reconnectTimer = null
    let reconnectDelay = 1000

    async function refreshTestInbox() {
      if (pending) {
        refreshQueued = true
        return
      }
      pending = true
      refreshQueued = false
      const mutationVersionAtStart = inboxMutationVersionRef.current
      try {
        const snapshot = await fetchTestInbox()
        if (active && mutationVersionAtStart === inboxMutationVersionRef.current) {
          if (!initialInboxSelectionRef.current && snapshot.conversations?.length) {
            const initialConversation = snapshot.conversations.find((conversation) => conversation.status === 'Em atendimento')
              || snapshot.conversations.find(isChatbotConversation)
              || snapshot.conversations.find(isWaitingConversation)
              || snapshot.conversations[0]
            if (initialConversation) {
              setSelectedId(initialConversation.id)
              setFilter(initialConversation.status === 'Em atendimento'
                ? 'Em andamento'
                : isChatbotConversation(initialConversation) ? 'IA' : 'Fila de espera')
            }
            initialInboxSelectionRef.current = true
          }
          const currentConversationStates = new Map((snapshot.conversations || []).map((conversation) => [
            normalizePhone(conversation.phone) || String(conversation.id),
            conversation,
          ]))
          const previousConversationStates = previousConversationStatesRef.current
          const hasNewWaitingConversation = previousConversationStates !== null
            && (snapshot.conversations || []).some((conversation) => {
              const key = normalizePhone(conversation.phone) || String(conversation.id)
              return isWaitingConversation(conversation)
                && !isWaitingConversation(previousConversationStates.get(key))
            })
          const incomingMessages = Object.entries(snapshot.messagesByPhone || {}).flatMap(([phone, messages]) => (
            (Array.isArray(messages) ? messages : []).flatMap((item, index) => item.from === 'customer'
              ? [{
                phone: normalizePhone(phone),
                key: `${phone}:${item.id ?? `${item.date || ''}-${item.time || ''}-${item.text || ''}-${index}`}`,
              }]
              : [])
          ))
          const seenMessages = seenIncomingMessagesRef.current
          const newIncomingMessages = seenMessages === null
            ? []
            : incomingMessages.filter(({ key }) => !seenMessages.has(key))
          const hasNewActiveMessage = newIncomingMessages.some(({ phone }) => (
            currentConversationStates.get(phone)?.status === 'Em atendimento'
          ))
          if (hasNewWaitingConversation) playWaitingQueueAlert()
          else if (hasNewActiveMessage) playIncomingMessageTone()

          const nextSeenMessages = seenMessages || new Set()
          incomingMessages.forEach(({ key }) => nextSeenMessages.add(key))
          while (nextSeenMessages.size > 5000) {
            nextSeenMessages.delete(nextSeenMessages.values().next().value)
          }
          seenIncomingMessagesRef.current = nextSeenMessages
          previousConversationStatesRef.current = currentConversationStates
          const nextContacts = new Map((snapshot.contacts || []).map((contact) => [
            normalizePhone(contact.phone) || String(contact.id),
            contact,
          ]))
          for (const [key, contact] of nextContacts) {
            const previousContact = inboxContactsRef.current.get(key)
            if (!previousContact || JSON.stringify(previousContact) !== JSON.stringify(contact)) {
              onContactUpdateRef.current?.(contact)
            }
          }
          inboxContactsRef.current = nextContacts
          setTestInbox(snapshot)
          setConnectionError('')
        }
      } catch (error) {
        if (active) setConnectionError(error.message)
      } finally {
        pending = false
        if (active && refreshQueued) refreshTestInbox()
      }
    }

    function connectToInboxEvents() {
      if (!active) return
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
      socket = new WebSocket(`${protocol}//${window.location.host}/api/inbox/events`)
      socket.onopen = () => {
        reconnectDelay = 1000
        refreshTestInbox()
      }
      socket.onmessage = (event) => {
        try {
          if (JSON.parse(event.data).type === 'inbox:update') refreshTestInbox()
        } catch {
          // Ignore malformed notifications and keep the connection available.
        }
      }
      socket.onclose = () => {
        socket = null
        if (!active) return
        reconnectTimer = window.setTimeout(connectToInboxEvents, reconnectDelay)
        reconnectDelay = Math.min(reconnectDelay * 2, 60000)
      }
      socket.onerror = () => socket?.close()
    }

    const refreshInterval = window.setInterval(refreshTestInbox, 3000)
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') refreshTestInbox()
    }
    document.addEventListener('visibilitychange', refreshWhenVisible)
    refreshTestInbox()
    connectToInboxEvents()
    return () => {
      active = false
      window.clearInterval(refreshInterval)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
      if (reconnectTimer) window.clearTimeout(reconnectTimer)
      socket?.close()
    }
  }, [])

  useEffect(() => {
    const messagesArea = messagesAreaRef.current
    if (messagesArea) {
      messagesArea.scrollTo({ top: messagesArea.scrollHeight, behavior: 'smooth' })
    }
  }, [selectedId, chatMessages.length])

  useEffect(() => {
    if (!selectedId || !latestIncomingMessageId) return
    setReadThrough((current) => current[selectedId] === latestIncomingMessageId
      ? current
      : { ...current, [selectedId]: latestIncomingMessageId })
  }, [selectedId, latestIncomingMessageId])

  function changeFilter(label) {
    const nextFilter = conversationFilters.find((item) => item.label === label)
    if (!nextFilter) return

    setFilter(label)
    const nextConversation = allConversations.find((conversation) => (
      nextFilter.matches(conversation)
      && `${conversation.name} ${conversation.preview}`.toLowerCase().includes(search.toLowerCase())
    ))
    if (nextConversation) setSelectedId(nextConversation.id)
  }

  const availableContacts = contacts.filter((item) => (
    `${item.name} ${item.phone || ''}`.toLowerCase().includes(contactSearch.toLowerCase())
  ))

  function hasUnreadMessages(conversation) {
    if (!conversation.unread || selected?.id === conversation.id) return false
    const latestIncomingId = [...(testInbox.messagesByPhone[normalizePhone(conversation.phone)] || [])]
      .reverse()
      .find((item) => item.from === 'customer')?.id
    return !latestIncomingId || readThrough[conversation.id] !== latestIncomingId
  }

  function insertComposerText(text) {
    const input = messageInputRef.current
    const start = input?.selectionStart ?? message.length
    const end = input?.selectionEnd ?? start
    const nextMessage = `${message.slice(0, start)}${text}${message.slice(end)}`
    const cursor = start + text.length
    setMessage(nextMessage)
    setSendError('')
    setSendFeedback('')
    setComposerMenu('')
    window.requestAnimationFrame(() => {
      input?.focus()
      input?.setSelectionRange(cursor, cursor)
    })
  }

  function selectQuickReplySuggestion(reply) {
    const command = getQuickReplyCommand(message)
    if (!command) return
    const text = reply.message.trim()
    const nextMessage = `${message.slice(0, command.start)}${text}${message.slice(command.end)}`
    const cursor = command.start + text.length
    setMessage(nextMessage)
    setQuickReplyActiveIndex(0)
    setSendError('')
    setSendFeedback('')
    setComposerMenu('')
    window.requestAnimationFrame(() => {
      const input = messageInputRef.current
      input?.focus()
      input?.setSelectionRange(cursor, cursor)
    })
  }

  function handleComposerKeyDown(event) {
    if (quickReplyCommandMatch && quickReplySuggestions.length) {
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        setQuickReplyActiveIndex((index) => (index + 1) % quickReplySuggestions.length)
        return
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault()
        setQuickReplyActiveIndex((index) => (index - 1 + quickReplySuggestions.length) % quickReplySuggestions.length)
        return
      }
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault()
        selectQuickReplySuggestion(quickReplySuggestions[quickReplyActiveIndex] || quickReplySuggestions[0])
        return
      }
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      sendMessage(event)
    }
  }

  function wrapComposerSelection(marker) {
    const input = messageInputRef.current
    const start = input?.selectionStart ?? message.length
    const end = input?.selectionEnd ?? start
    const selectedText = message.slice(start, end)
    const nextMessage = `${message.slice(0, start)}${marker}${selectedText}${marker}${message.slice(end)}`
    const selectionStart = start + marker.length
    setMessage(nextMessage)
    setSendError('')
    setSendFeedback('')
    setComposerMenu('')
    window.requestAnimationFrame(() => {
      input?.focus()
      input?.setSelectionRange(selectionStart, selectionStart + selectedText.length)
    })
  }

  function toggleComposerMenu(menu) {
    setComposerMenu((current) => current === menu ? '' : menu)
  }

  async function sendMessage(event) {
    event.preventDefault()
    setComposerMenu('')
    const text = message.trim()
    if (!text || !selected || !selectedPhone || !canReply || sending) return
    const operatorName = currentOperator?.name || getConversationOperatorName(selected)
    const operatorPrefix = operatorName ? `${operatorName}:\n` : ''
    const messageForContact = operatorPrefix && !text.startsWith(operatorPrefix)
      ? `${operatorPrefix}${text}`
      : text
    if (messageForContact.length > 4096) {
      setSendError('A mensagem não pode ultrapassar 4096 caracteres.')
      return
    }

    setSending(true)
    setSendError('')
    setSendFeedback('')
    try {
      const result = await sendTestMessage({
        destination: selectedPhone,
        name: selected.name,
        text: messageForContact,
        operatorName,
      })
      const snapshot = selected.status === 'Em atendimento'
        ? result
        : await updateConversationStatus({
          destination: selected.phone,
          status: 'Em atendimento',
          assignedOperator: currentOperator?.name || getConversationOperatorName(selected) || null,
        })
      applyInboxSnapshot(snapshot)
      setMessage('')
      setSendFeedback(result.delivery === 'simulation'
        ? 'Mensagem registrada na simulação local; não enviada pelo WhatsApp.'
        : 'Mensagem aceita pela Gupshup para processamento.')
    } catch (error) {
      setSendError(error.message)
    } finally {
      setSending(false)
    }
  }

  async function sendMedia(file) {
    if (!selected || !selectedPhone || !canReply || sending) return false
    setSending(true)
    setSendError('')
    setSendFeedback('')
    try {
      const caption = message.trim()
      const supportsCaption = file.type === 'image/jpeg' || file.type === 'image/png'
      const operatorName = currentOperator?.name || getConversationOperatorName(selected)
      const operatorPrefix = operatorName ? `${operatorName}:\n` : ''
      const captionWithOperator = operatorPrefix && !caption.startsWith(operatorPrefix)
        ? `${operatorPrefix}${caption}`
        : caption
      const captionForContact = supportsCaption && caption ? captionWithOperator : ''
      const snapshot = await sendMediaMessage({
        destination: selectedPhone,
        name: selected.name,
        caption: captionForContact,
        file,
        operatorName,
      })
      applyInboxSnapshot(snapshot)
      if (supportsCaption) setMessage('')
      const separateTextRemains = !supportsCaption && Boolean(caption)
      const deliveryFeedback = snapshot.delivery === 'simulation'
        ? 'Mídia registrada na simulação local; não enviada pelo WhatsApp.'
        : 'Mídia aceita pela Gupshup para processamento.'
      setSendFeedback(separateTextRemains
        ? `${deliveryFeedback} O texto continua no campo para envio separado.`
        : deliveryFeedback)
      return true
    } catch (error) {
      setSendError(error.message)
      return false
    } finally {
      setSending(false)
    }
  }

  function releaseAudioStream() {
    audioStreamRef.current?.getTracks().forEach((track) => track.stop())
    audioStreamRef.current = null
    if (audioTimerRef.current) window.clearInterval(audioTimerRef.current)
    audioTimerRef.current = null
  }

  function clearAudioPreview() {
    if (audioPreviewUrlRef.current) URL.revokeObjectURL(audioPreviewUrlRef.current)
    audioPreviewUrlRef.current = ''
    setAudioRecordingUrl('')
    setAudioRecordingFile(null)
  }

  function cancelAudioRecording() {
    audioSessionRef.current += 1
    const recorder = audioRecorderRef.current
    audioRecorderRef.current = null
    if (recorder && recorder.state !== 'inactive') recorder.stop()
    releaseAudioStream()
    audioChunksRef.current = []
    audioDestinationRef.current = ''
    clearAudioPreview()
    setAudioRecordingState('idle')
    setAudioRecordingSeconds(0)
    setSendError('')
  }

  async function finishAudioRecording(sessionId, recorder) {
    releaseAudioStream()
    if (sessionId !== audioSessionRef.current) return
    if (audioRecorderRef.current === recorder) audioRecorderRef.current = null
    setAudioRecordingState('processing')
    const chunks = audioChunksRef.current
    audioChunksRef.current = []
    const recordedBlob = new Blob(chunks, {
      type: recorder.mimeType || chunks[0]?.type || 'audio/webm',
    })
    if (!recordedBlob.size) {
      setAudioRecordingState('idle')
      setSendError('A gravação ficou vazia. Verifique o microfone e tente novamente.')
      return
    }

    try {
      const file = await createRecordedAudioFile(recordedBlob)
      if (sessionId !== audioSessionRef.current) return
      const previewUrl = URL.createObjectURL(file)
      audioPreviewUrlRef.current = previewUrl
      setAudioRecordingFile(file)
      setAudioRecordingUrl(previewUrl)
      setAudioRecordingState('review')
    } catch (error) {
      if (sessionId !== audioSessionRef.current) return
      audioDestinationRef.current = ''
      setAudioRecordingState('idle')
      setSendError(error.message || 'Não foi possível preparar a gravação para envio.')
    }
  }

  async function startAudioRecording() {
    if (!selected || !selectedPhone || !canReply || sending || audioRecordingState !== 'idle') return
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setSendError('A gravação exige um navegador compatível em HTTPS ou localhost.')
      return
    }

    const sessionId = audioSessionRef.current + 1
    audioSessionRef.current = sessionId
    audioDestinationRef.current = selectedPhone
    setSendError('')
    setSendFeedback('')
    setAudioRecordingSeconds(0)
    setAudioRecordingState('requesting')

    let stream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (sessionId !== audioSessionRef.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }

      audioStreamRef.current = stream
      const preferredMimeType = [
        'audio/ogg;codecs=opus',
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
      ].find((mimeType) => MediaRecorder.isTypeSupported?.(mimeType))
      const recorder = preferredMimeType
        ? new MediaRecorder(stream, { mimeType: preferredMimeType })
        : new MediaRecorder(stream)
      audioChunksRef.current = []
      recorder.addEventListener('dataavailable', (event) => {
        if (sessionId === audioSessionRef.current && event.data.size) audioChunksRef.current.push(event.data)
      })
      recorder.addEventListener('stop', () => { finishAudioRecording(sessionId, recorder) })
      recorder.addEventListener('error', () => {
        if (sessionId !== audioSessionRef.current) return
        audioSessionRef.current += 1
        releaseAudioStream()
        audioRecorderRef.current = null
        audioChunksRef.current = []
        audioDestinationRef.current = ''
        setAudioRecordingState('idle')
        setSendError('O navegador encontrou um erro ao gravar. Verifique o microfone e tente novamente.')
      })
      audioRecorderRef.current = recorder
      recorder.start(250)
      audioStartedAtRef.current = getCurrentTimestamp()
      setAudioRecordingState('recording')
      audioTimerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((getCurrentTimestamp() - audioStartedAtRef.current) / 1000)
        setAudioRecordingSeconds(Math.min(elapsed, MAX_AUDIO_RECORDING_SECONDS))
        if (elapsed >= MAX_AUDIO_RECORDING_SECONDS) stopAudioRecording()
      }, 250)
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop())
      releaseAudioStream()
      audioRecorderRef.current = null
      audioDestinationRef.current = ''
      if (sessionId !== audioSessionRef.current) return
      setAudioRecordingState('idle')
      setSendError(error.name === 'NotAllowedError' || error.name === 'SecurityError'
        ? 'Permita o acesso ao microfone para gravar áudio.'
        : error.name === 'NotFoundError'
          ? 'Nenhum microfone foi encontrado neste dispositivo.'
          : 'Não foi possível iniciar a gravação. Verifique o microfone e tente novamente.')
    }
  }

  function stopAudioRecording() {
    const recorder = audioRecorderRef.current
    if (!recorder || recorder.state !== 'recording') return
    setAudioRecordingState('processing')
    recorder.stop()
  }

  async function sendRecordedAudio() {
    if (!audioRecordingFile || sending) return
    if (!samePhone(audioDestinationRef.current, selectedPhone)) {
      setSendError('A conversa selecionada mudou. Cancele a gravação e grave novamente para este contato.')
      return
    }
    if (await sendMedia(audioRecordingFile)) cancelAudioRecording()
  }

  async function confirmChatAppointment(appointment) {
    const savedAppointment = { ...appointment, id: Date.now() }
    let agenda
    try {
      agenda = await readPersistentData('agenda-data')
      const currentAppointments = Array.isArray(agenda?.appointments)
        ? agenda.appointments
        : readAgendaData()?.appointments || []
      agenda = {
        appointments: [...currentAppointments, savedAppointment],
        services: Array.isArray(agenda?.services) ? agenda.services : readAgendaData()?.services || defaultServices,
      }
      await writePersistentData('agenda-data', agenda)
    } catch (error) {
      setSendError(`Não foi possível salvar o agendamento no D1: ${error.message}`)
      return
    }
    const nextAppointments = agenda.appointments
    saveAgendaData({ ...readAgendaData(), ...agenda, technicians: readAgendaData()?.technicians || defaultTechnicians })
    setAgendaAppointments(nextAppointments)
    setAppointmentOpen(false)
    if (!selectedPhone) {
      setSendError('Não foi possível enviar o agendamento: este contato não tem telefone cadastrado.')
      return
    }
    const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full' }).format(new Date(`${appointment.date}T12:00:00`))
    const appointmentMessage = [
      '*Agendamento de serviço*',
      `Serviço: ${appointment.service}`,
      `Cliente: ${appointment.client}`,
      `Telefone: ${appointment.phone || selected.phone || contact?.phone || 'Não informado'}`,
      `Veículo: ${appointment.vehicle}`,
      `Endereço: ${appointment.address}`,
      `Data: ${date}`,
      `Horário: ${appointment.time}`,
      `Técnico responsável: ${appointment.technician}`,
    ].join('\n')
    setSending(true)
    setSendError('')
    setSendFeedback('')
    try {
      const result = await sendTestMessage({
        destination: selectedPhone,
        name: selected.name,
        text: appointmentMessage,
        operatorName: currentOperator?.name,
      })
      applyInboxSnapshot(result)
      setSendFeedback(result.delivery === 'simulation'
        ? 'Agendamento salvo. Mensagem registrada na simulação local; não enviada pelo WhatsApp.'
        : 'Agendamento salvo e mensagem aceita pela Gupshup para processamento.')
    } catch (error) {
      setSendError(`Agendamento salvo, mas não foi possível enviar a mensagem: ${error.message}`)
    } finally {
      setSending(false)
    }
  }

  async function scheduleNextContact(schedule) {
    let cards
    try {
      const saved = await readPersistentData('routine-cards')
      cards = Array.isArray(saved) ? saved : readLegacyRoutineCards()
    } catch (error) {
      setSendError(`Não foi possível carregar a rotina do D1: ${error.message}`)
      return
    }

    const details = [
      `Contato: ${schedule.contactName}`,
      schedule.phone ? `Telefone: ${schedule.phone}` : null,
      `Horário: ${schedule.time}`,
      schedule.notes.trim() ? `Observações: ${schedule.notes.trim()}` : null,
    ].filter(Boolean)

    const nextCard = {
      id: `${Date.now()}-${Math.random()}`,
      title: `Próximo contato: ${schedule.contactName}`,
      description: details.join('\n'),
      date: schedule.date,
      contactName: schedule.contactName,
      phone: schedule.phone,
      time: schedule.time,
      source: 'chat',
    }

    try {
      await writePersistentData('routine-cards', [...cards, nextCard])
    } catch (error) {
      setSendError(`Não foi possível salvar o próximo contato no D1: ${error.message}`)
      return
    }

    setNextContactOpen(false)
    setSendFeedback(`Próximo contato agendado na rotina para ${new Date(`${schedule.date}T12:00:00`).toLocaleDateString('pt-BR')} às ${schedule.time}.`)
  }

  async function transferCurrentConversation({ department, operator }) {
    if (!selected) return
    setSending(true)
    setSendError('')
    setSendFeedback('')
    let snapshot
    try {
      snapshot = await updateConversationStatus({
        destination: selected.phone,
        name: selected.name,
        status: operator ? 'Em atendimento' : 'Aguardando',
        assignedOperator: operator?.name || null,
        operatorName: currentOperator?.name,
        queue: department.queueName || department.name,
        departmentId: String(department.id),
        departmentName: department.name,
      })
    } catch (error) {
      setSendError(`Não foi possível transferir o atendimento: ${error.message}`)
      return
    } finally {
      setSending(false)
    }

    applyInboxSnapshot(snapshot)
    setConversationOverrides((current) => ({
      ...current,
      [selected.id]: {
        ...current[selected.id],
        queue: department.queueName || department.name,
        departmentId: String(department.id),
        departmentName: department.name,
        assignedOperator: operator?.name || null,
        status: operator ? 'Em atendimento' : 'Aguardando',
      },
    }))
    onTransfer({ conversationId: selected.id, department, operator })
    setFilter(operator ? 'Em andamento' : 'Fila de espera')
    setTransferOpen(false)

    const automaticMessages = getTransferNotificationMessages({
      departmentName: department.name,
      operatorName: operator?.name,
      waitingMessage: operator ? '' : formatEnvironmentMessage(
        selectEnvironmentMessage(environmentSettings, 'waiting'),
        {
          operatorName: currentOperator?.name || getConversationOperatorName(selected) || 'um atendente da equipe',
          contactName: selected.name,
        },
      ),
    })

    if (!customerWindowOpen) {
      setSendFeedback('Cliente transferido. A mensagem automática não foi enviada porque a janela de atendimento do WhatsApp está fechada.')
      return
    }

    setSending(true)
    let messagesSent = 0
    try {
      for (const text of automaticMessages) {
        const messageSnapshot = await sendTestMessage({
          destination: selected.phone,
          name: selected.name,
          text,
          source: 'automation',
        })
        messagesSent += 1
        applyInboxSnapshot(messageSnapshot)
      }
      setSendFeedback(operator
        ? `Atendimento transferido para ${operator.name} e mensagem automática enviada.`
        : 'Cliente transferido para a fila e mensagem automática enviada.')
    } catch (error) {
      setSendError(messagesSent
        ? `Atendimento transferido; ${messagesSent} de ${automaticMessages.length} mensagens automáticas foram enviadas. Falha ao enviar as demais: ${error.message}`
        : `Atendimento transferido, mas a mensagem automática não foi enviada: ${error.message}`)
    } finally {
      setSending(false)
    }
  }

  function toggleContactDetails() {
    const shouldShowDetails = !showDetails || chatSidePanelOpen
    setHistoryOpen(false)
    setTransferOpen(false)
    setAppointmentOpen(false)
    setConfirmEndOpen(false)
    setNextContactOpen(false)
    setTicketOpen(false)
    setDealOpen(false)
    setShowDetails(shouldShowDetails)
  }

  async function endCurrentConversation() {
    if (!selected || sending) return
    const conversation = selected
    setSending(true)
    setSendError('')
    setSendFeedback('')
    setConfirmEndOpen(false)
    try {
      const snapshot = await updateConversationStatus({
        destination: conversation.phone,
        status: 'Resolvido',
        assignedOperator: null,
        operatorName: currentOperator?.name || conversation.assignedOperator,
      })
      const resolved = snapshot.conversations.find((item) => samePhone(item.phone, conversation.phone))
      if (resolved?.status !== 'Resolvido') {
        throw new Error('O servidor não confirmou o encerramento do atendimento.')
      }
      setConversationOverrides((current) => ({
        ...current,
        [resolved.id]: { ...current[resolved.id], status: 'Resolvido', assignedOperator: null },
      }))
      onEndConversation(resolved.id)
      applyInboxSnapshot(snapshot)
      setSearch('')
      const endingMessage = formatEnvironmentMessage(selectEnvironmentMessage(environmentSettings, 'end'), {
        operatorName: currentOperator?.name || conversation.assignedOperator || 'um atendente da equipe',
        contactName: conversation.name,
      })
      if (endingMessage) {
        if (!customerWindowOpen) {
          setSendFeedback('Atendimento encerrado. A mensagem automática não foi enviada porque a janela de atendimento do WhatsApp está fechada.')
        } else {
          try {
            const messageSnapshot = await sendTestMessage({
              destination: conversation.phone,
              name: conversation.name,
              text: endingMessage,
              source: 'automation',
            })
            applyInboxSnapshot(messageSnapshot)
            setSendFeedback('Atendimento encerrado e mensagem automática enviada.')
          } catch (error) {
            setSendError(`Atendimento encerrado, mas a mensagem automática não foi enviada: ${error.message}`)
          }
        }
      }
    } catch (error) {
      setSendError(`Não foi possível encerrar o atendimento: ${error.message}`)
    } finally {
      setSending(false)
    }
  }

  async function startCurrentConversation() {
    if (!selected || sending) return
    if (!selectedPhone) {
      setSendError('Este contato não possui um telefone válido para iniciar o atendimento.')
      return
    }
    const operatorName = currentOperator?.name || getConversationOperatorName(selected)
    const configuredGreeting = formatEnvironmentMessage(selectEnvironmentMessage(environmentSettings, 'start'), {
      operatorName: operatorName || 'um atendente da equipe',
      contactName: selected.name,
    })
    const greeting = configuredGreeting
      || `Olá! Meu nome é ${operatorName}.\nA partir de agora, estou responsável pelo seu atendimento. 👩🏻‍💻`
    setSending(true)
    setSendError('')
    setSendFeedback('')
    try {
      const snapshot = await updateConversationStatus({
        destination: selected.phone,
        status: 'Em atendimento',
        assignedOperator: operatorName,
      })
      const conversation = snapshot.conversations.find((item) => samePhone(item.phone, selectedPhone))
      const currentConversation = mergedConversations.find((item) => samePhone(item.phone, selectedPhone))
      const conversationId = currentConversation?.id || conversation?.id || selected.id
      setConversationOverrides((current) => ({
        ...current,
        [conversationId]: {
          ...current[conversationId],
          status: 'Em atendimento',
          assignedOperator: operatorName,
        },
      }))
      onStartConversation(conversationId, currentOperator)
      setPreviewOnly(false)
      setStandaloneContact(null)
      setSelectedId(conversationId)
      applyInboxSnapshot(snapshot)
      setFilter('Em andamento')
      const currentMessages = getMessagesForPhone(snapshot.messagesByPhone, selectedPhone)
      const shouldSendGreeting = isCustomerWindowOpen(currentMessages)
      if (shouldSendGreeting) {
        try {
          const greetingSnapshot = await sendTestMessage({
            destination: selectedPhone,
            name: selected.name,
            text: greeting,
            operatorName,
          })
          applyInboxSnapshot(greetingSnapshot)
        } catch (error) {
          setSendError(`Atendimento iniciado, mas a mensagem de saudação não foi enviada: ${error.message}`)
          return
        }
      }
      setSendFeedback(shouldSendGreeting
        ? 'Atendimento iniciado e mensagem de apresentação enviada.'
        : configuredGreeting
          ? 'Atendimento iniciado. A mensagem automática não foi enviada porque a janela de atendimento do WhatsApp está fechada.'
          : 'Atendimento iniciado. Envie um template aprovado para iniciar a conversa.')
    } catch (error) {
      setSendError(`Não foi possível iniciar o atendimento: ${error.message}`)
    } finally {
      setSending(false)
    }
  }

  function requestStartConversation() {
    startCurrentConversation()
  }

  return (
    <div className="inbox-page">
      <div className={`inbox-layout ${mobileChatOpen ? 'mobile-chat-open' : ''} ${selected ? 'has-selection' : ''}`}>
        <section className="conversation-list">
          <div className="list-heading">
            <div><h2>Conversas</h2></div>
            <button className="new-conversation" aria-label="Abrir conversa" title="Abrir conversa" onClick={() => { setContactSearch(''); openModal('contactPicker') }}><Icon name="plus" size={17} /></button>
          </div>
          <label className="search-field"><Icon name="search" size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar conversa..." /></label>
          <div className="filter-row">
            {conversationFilters.map((option) => {
              const count = allConversations.filter(option.matches).length
              return (
                <button key={option.label} onClick={() => changeFilter(option.label)} className={filter === option.label ? 'selected' : ''}>
                  {option.label}<span className="filter-count">{count}</span>
                </button>
              )
            })}
          </div>
          <div className="conversation-items">
            {filtered.map((conversation) => (
              <button key={conversation.id} className={`conversation-item ${selected?.id === conversation.id ? 'selected' : ''}`} onClick={() => { setPreviewOnly(false); setStandaloneContact(null); setSelectedId(conversation.id); setMobileChatOpen(true) }}>
                <Avatar name={conversation.name} initials={conversation.initials} color={conversation.color} online={conversation.online} />
                <span className="conversation-copy">
                  <span className="conversation-line"><strong>{conversation.name}</strong><time>{conversation.time}</time></span>
                  <span className="preview-text">{conversation.preview}</span>
                  <span className="conversation-meta"><span className={`status-pill ${statusClass[conversation.status]}`}>{conversation.status}</span><span className="queue-label">{conversation.queue}</span></span>
                </span>
                {hasUnreadMessages(conversation) && <span className="unread-count">{conversation.unread}</span>}
              </button>
            ))}
            {filtered.length === 0 && <p className="no-results">{connectionError ? `Erro ao carregar conversas: ${connectionError}` : 'Nenhuma conversa disponível. As novas mensagens do WhatsApp aparecerão aqui.'}</p>}
          </div>
          <div className="list-footer">Exibindo {filtered.length} de {allConversations.length} conversas</div>
        </section>

        <section className="chat-panel" key={selected?.id || 'no-conversation'}>
          {selected ? <>
            <div className="chat-header">
              <div className="chat-person">
                <button className="mobile-back" onClick={() => setMobileChatOpen(false)} aria-label="Voltar para conversas"><Icon name="chevron" size={18} /></button>
                <Avatar name={selected.name} initials={selected.initials} color={selected.color} online={selected.online} />
                <div><strong className="chat-contact-title">{selected.name}<span
                  className={`lead-temperature-indicator lead-temperature-${leadTemperature.temperature}`}
                  role="img"
                  aria-label={`Temperatura do lead: ${leadTemperatureLabels[leadTemperature.temperature]}, ${leadTemperature.score} pontos`}
                  title={`Lead ${leadTemperatureLabels[leadTemperature.temperature]} · ${leadTemperature.score} pontos`}
                ><Icon name="thermometer" size={18} /></span></strong><span><i className="whatsapp-dot" /> WhatsApp · {contact?.phone || '—'}</span></div>
              </div>
              <div className="chat-actions">
                <span className={`status-pill ${statusClass[selected.status]}`}>{selected.status}</span>
                <button className="icon-button" title="Histórico de conversa" aria-label="Histórico de conversa" onClick={() => openModal('history')}> <Icon name="clock" size={18} /></button>
                <button className="icon-button" title="Transferir atendimento" aria-label="Transferir atendimento" onClick={() => openModal('transfer')} disabled={!canTransfer}><Icon name="transfer" size={18} /></button>
                <button className="icon-button" title="Criar ticket para este cliente" aria-label={`Criar ticket para ${selected.name}`} onClick={() => openModal('ticket')} disabled={!isConversationStarted}><Icon name="ticket" size={18} /></button>
                <button className="icon-button" title="Criar negociação no CRM" aria-label={`Criar negociação para ${selected.name}`} onClick={() => openModal('deal')} disabled={!isConversationStarted}><Icon name="layers" size={18} /></button>
                <button className="icon-button" title="Agendar próximo contato na rotina" aria-label="Agendar próximo contato na rotina" onClick={() => openModal('nextContact')} disabled={!isConversationStarted}><Icon name="clock" size={18} /></button>
                <button className="icon-button" title="Agendar serviço para este contato" aria-label="Agendar serviço para este contato" onClick={() => openModal('appointment')} disabled={!isConversationStarted}><Icon name="calendar" size={18} /></button>
                <button className="icon-button" title="Ver dados do contato" onClick={toggleContactDetails}><Icon name="users" size={18} /></button>
                <button className="icon-button" aria-label="Mais opções" disabled={!isConversationStarted}><Icon name="more" size={19} /></button>
                {(previewOnly || selected.requiresOperatorStart || (selected.status !== 'Em atendimento' && !selected.assignedOperator)) && <button className="icon-button start-service-button" title="Iniciar atendimento" aria-label="Iniciar atendimento" onClick={requestStartConversation} disabled={sending}><Icon name="play" size={18} /></button>}
                {selected.status === 'Em atendimento' && <><span className="chat-action-divider" aria-hidden="true" /><button className="icon-button end-service-button" title="Encerrar atendimento" aria-label="Encerrar atendimento" onClick={() => openModal('confirmEnd')}><Icon name="check" size={18} /></button></>}
              </div>
            </div>
            <div className="chat-context"><span className="context-icon"><Icon name="layers" size={15} /></span><span>Setor: <strong>{selected.departmentName || selected.queue}</strong></span><span className="context-divider" /><span>Responsável: <strong>{selected.assignedOperator || 'Nenhum operador'}</strong></span></div>
            {selected.referral && <div className="ad-referral" aria-label="Origem do lead">
              <span className="ad-referral-icon"><Icon name="layers" size={16} /></span>
              <div className="ad-referral-copy">
                <span className="ad-referral-label">{selected.referral.sourceType?.toLowerCase() === 'ad' ? 'Lead vindo de anúncio' : 'Origem do lead'}</span>
                <strong>{selected.referral.headline || (selected.referral.sourceId ? `Anúncio ${selected.referral.sourceId}` : 'Anúncio do WhatsApp')}</strong>
                {selected.referral.body && <p>{selected.referral.body}</p>}
              </div>
              {referralImageUrl && <img className="ad-referral-image" src={referralImageUrl} alt={selected.referral.headline || 'Imagem do anúncio'} loading="lazy" referrerPolicy="no-referrer" />}
            </div>}
            {historyFilter && (
              <div className="history-active-banner">
                <span>Exibindo mensagens de {historyFilter.start} até {historyFilter.end}</span>
                <button type="button" className="icon-button" onClick={() => setHistoryFilter(null)} aria-label="Limpar filtro de histórico">×</button>
              </div>
            )}
            <div className="messages-area" ref={messagesAreaRef}>
              {chatMessages.map((item, index) => {
                const dateInfo = getMessageDateInfo(item)
                const previousDateInfo = index > 0 ? getMessageDateInfo(chatMessages[index - 1]) : null
                const dateDivider = dateInfo && dateInfo.key !== previousDateInfo?.key
                  ? <div className="chat-date"><span>{dateInfo.label}</span></div>
                  : null
                const messageKey = `${selected.id}-${index}`
                if (item.from === 'system') {
                  return (
                    <Fragment key={messageKey}>
                      {dateDivider}
                      <div className="chat-system-event" role="note">
                        <span>{item.text}</span><time>{item.time}</time>
                      </div>
                    </Fragment>
                  )
                }
                const presentation = getMessagePresentation(item, selected)
                const media = item.media
                const messageText = presentation.text
                const visibleMediaText = media
                  ? messageText.startsWith('[') || messageText === media.fileName ? media.caption : messageText
                  : messageText
                const mediaUrl = media?.url
                const downloadUrl = mediaUrl
                  ? `${mediaUrl}${mediaUrl.includes('?') ? '&' : '?'}download=1`
                  : ''
                return (
                  <Fragment key={messageKey}>
                    {dateDivider}
                    <div className={`message-row ${item.from === 'agent' ? 'outgoing' : 'incoming'}`}>
                      {item.from === 'customer' && <Avatar initials={selected.initials} color={selected.color} size="tiny" />}
                      <div className="message-bubble">
                        {presentation.operatorName && <strong className="message-operator">{presentation.operatorName}:</strong>}
                        {media && (
                          <div className={`chat-media chat-media-${media.type}`}>
                            {media.type === 'image' && (
                              <>
                                <img className="chat-image-message" src={mediaUrl} alt={media.fileName || 'Imagem recebida'} loading="lazy" />
                                <a className="chat-image-download" href={downloadUrl} aria-label={`Baixar ${media.fileName || 'imagem'}`} title="Baixar imagem">
                                  <Icon name="download" size={16} />
                                </a>
                              </>
                            )}
                            {media.type === 'audio' && <AudioMessage media={media} />}
                            {media.type === 'file' && (
                              <div className="chat-document">
                                <Icon name="file" size={20} />
                                <span>{media.fileName || 'Documento PDF'}</span>
                                <a href={downloadUrl} aria-label={`Baixar ${media.fileName || 'documento'}`} title="Baixar documento">
                                  <Icon name="download" size={17} />
                                </a>
                              </div>
                            )}
                          </div>
                        )}
                        {visibleMediaText && <p>{visibleMediaText}</p>}
                        <span>{item.time} {item.from === 'agent' && <Icon name="check" size={13} />}</span>
                      </div>
                    </div>
                  </Fragment>
                )
              })}
            </div>
          </> : <div className="empty-chat-state">
            <div className="empty-chat-art" aria-hidden="true">
              <span className="empty-chat-orb"><Icon name="message" size={38} /></span>
              <span className="empty-chat-bubble bubble-one">Olá!</span>
              <span className="empty-chat-bubble bubble-two"><i /><i /><i /></span>
              <span className="empty-chat-spark spark-one">✦</span>
              <span className="empty-chat-spark spark-two">✧</span>
            </div>
            <strong>Olá, selecione uma conversa ao lado para iniciar</strong>
            <span>Nenhuma conversa selecionada.</span>
            {!allConversations.length && <button type="button" className="empty-chat-cta" onClick={() => onNavigate('contacts')}><Icon name="users" size={15} />Ir para contatos</button>}
            {connectionError && <span role="alert">Falha ao carregar a caixa de entrada: {connectionError}</span>}
          </div>}
          {showTemplateAction ? (
            <div className="composer template-required-composer">
              <p>{awaitingTemplateReply
                ? 'Aguardando a resposta do contato para liberar o chat.'
                : 'Envie um template aprovado para iniciar a conversa com este contato.'}</p>
              <button
                type="button"
                className="primary-button"
                onClick={() => openModal('startChat')}
              >
                <Icon name="file" size={16} />Enviar template
              </button>
            </div>
          ) : (
            <form className="composer" onSubmit={sendMessage}>
              <div className="composer-toolbar" ref={composerToolbarRef} onKeyDown={(event) => {
                if (event.key === 'Escape') setComposerMenu('')
              }}>
                <input
                  ref={fileInputRef}
                  className="chat-media-input"
                  type="file"
                  accept="image/jpeg,image/png,audio/aac,audio/amr,audio/mp4,audio/mpeg,audio/ogg,application/pdf"
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    if (file) sendMedia(file)
                  }}
                />
                <button type="button" className="toolbar-button toolbar-format" title="Negrito" aria-label="Aplicar negrito" disabled={!canReply || sending} onMouseDown={(event) => event.preventDefault()} onClick={() => wrapComposerSelection('*')}>B</button>
                <button type="button" className="toolbar-button toolbar-format toolbar-format-italic" title="Itálico" aria-label="Aplicar itálico" disabled={!canReply || sending} onMouseDown={(event) => event.preventDefault()} onClick={() => wrapComposerSelection('_')}>I</button>
                <div className="composer-menu-anchor">
                  <button type="button" className="toolbar-button" title="Inserir emoji" aria-label="Inserir emoji" aria-expanded={composerMenu === 'emoji'} disabled={!canReply || sending} onMouseDown={(event) => event.preventDefault()} onClick={() => toggleComposerMenu('emoji')}><Icon name="smile" size={18} /></button>
                  {composerMenu === 'emoji' && <div className="composer-popover composer-emoji-popover" role="dialog" aria-label="Escolher emoji">
                    <div className="composer-emoji-grid">
                      {composerEmojis.map((emoji) => <button type="button" key={emoji} aria-label={`Inserir ${emoji}`} onMouseDown={(event) => event.preventDefault()} onClick={() => insertComposerText(emoji)}>{emoji}</button>)}
                    </div>
                  </div>}
                </div>
                <div className="composer-menu-anchor">
                  <button type="button" className="toolbar-button" title="Mensagens rápidas" aria-label="Inserir mensagem rápida" aria-expanded={composerMenu === 'quickReplies'} disabled={!canReply || sending} onMouseDown={(event) => event.preventDefault()} onClick={() => toggleComposerMenu('quickReplies')}><Icon name="zap" size={18} /></button>
                  {composerMenu === 'quickReplies' && <div className="composer-popover" role="dialog" aria-label="Mensagens rápidas">
                    <strong className="composer-popover-title">Mensagens rápidas</strong>
                    <div className="composer-popover-list">
                      {quickReplies.filter((reply) => reply.message?.trim()).map((reply) => <button type="button" key={reply.id} onMouseDown={(event) => event.preventDefault()} onClick={() => insertComposerText(reply.message)}>
                        <strong>{reply.title}</strong><span>{reply.message}</span>
                      </button>)}
                      {!quickReplies.some((reply) => reply.message?.trim()) && <p className="composer-popover-empty">Nenhuma mensagem rápida cadastrada.</p>}
                    </div>
                  </div>}
                </div>
                <div className="composer-menu-anchor">
                  <button type="button" className="toolbar-button" title="Usar template como texto" aria-label="Inserir template como texto" aria-expanded={composerMenu === 'templates'} disabled={!canReply || sending} onMouseDown={(event) => event.preventDefault()} onClick={() => toggleComposerMenu('templates')}><Icon name="message" size={18} /></button>
                  {composerMenu === 'templates' && <div className="composer-popover" role="dialog" aria-label="Templates como texto">
                    <strong className="composer-popover-title">Templates como texto</strong>
                    <div className="composer-popover-list">
                      {templates.filter((template) => template.message?.trim()).map((template) => <button type="button" key={template.id} onMouseDown={(event) => event.preventDefault()} onClick={() => insertComposerText(template.message)}>
                        <strong>{template.name}</strong><span>{template.message}</span>
                      </button>)}
                      {!templates.some((template) => template.message?.trim()) && <p className="composer-popover-empty">Nenhum template com conteúdo cadastrado.</p>}
                    </div>
                  </div>}
                </div>
                <button type="button" className="toolbar-button" title="Anexar imagem, áudio ou PDF" aria-label="Anexar imagem, áudio ou PDF" onClick={() => { setComposerMenu(''); fileInputRef.current?.click() }} disabled={!canReply || sending || audioRecordingState !== 'idle'}><Icon name="paperclip" size={18} /></button>
                <span className="reply-mode" title={connectionError || 'Mensagens de teste ficam em memória enquanto o servidor estiver ativo.'}>
                  <span />{connectionError ? 'Servidor desconectado' : ['sandbox', 'production'].includes(testInbox.mode) ? `Gupshup ${testInbox.mode === 'production' ? 'produção' : 'sandbox'}` : 'Simulação local'}
                </span>
              </div>
              {audioRecordingState === 'idle' ? (
                <div className="composer-input">
                  {quickReplyCommandMatch && <div className="composer-popover quick-reply-command-popover" id="quick-reply-command-list" role="listbox" aria-label="Mensagens rápidas">
                    <strong className="composer-popover-title">Mensagens rápidas</strong>
                    <div className="composer-popover-list">
                      {quickReplySuggestions.map((reply, index) => (
                        <button
                          type="button"
                          role="option"
                          aria-selected={index === quickReplyActiveIndex}
                          id={`quick-reply-suggestion-${reply.id}`}
                          className={index === quickReplyActiveIndex ? 'selected' : ''}
                          key={reply.id}
                          onMouseDown={(event) => event.preventDefault()}
                          onMouseEnter={() => setQuickReplyActiveIndex(index)}
                          onClick={() => selectQuickReplySuggestion(reply)}
                        >
                          <strong>{reply.shortcut} · {reply.title}</strong><span>{reply.message}</span>
                        </button>
                      ))}
                      {!quickReplySuggestions.length && <p className="composer-popover-empty">Nenhuma mensagem rápida encontrada.</p>}
                    </div>
                  </div>}
                  <textarea
                    ref={messageInputRef}
                    value={message}
                    onChange={(event) => { setMessage(event.target.value); setQuickReplyActiveIndex(0); setSendError(''); setSendFeedback('') }}
                    onKeyDown={handleComposerKeyDown}
                    aria-autocomplete="list"
                    aria-expanded={Boolean(quickReplyCommandMatch)}
                    aria-controls={quickReplyCommandMatch ? 'quick-reply-command-list' : undefined}
                    placeholder={!selected ? 'Aguardando uma conversa' : previewOnly || awaitingTemplateReply ? 'Inicie o atendimento para enviar mensagem' : canReply ? 'Digite sua mensagem...' : selected?.status === 'Resolvido' ? 'Atendimento encerrado' : 'Aguardando resposta'}
                    rows="1"
                    disabled={!selected || !canReply || sending}
                  />
                  {audioRecordingState === 'idle' && <button type="button" className="toolbar-button composer-mic-button" title="Gravar áudio" aria-label="Gravar áudio" onClick={startAudioRecording} disabled={!canReply || sending}><Icon name="microphone" size={18} /></button>}
                  <button className="send-button" type="submit" disabled={!message.trim() || !selectedPhone || !canReply || sending} aria-label="Enviar mensagem"><Icon name="send" size={17} /></button>
                </div>
              ) : (
                <div className={`composer-audio-panel is-${audioRecordingState}`}>
                  {audioRecordingState === 'requesting' && (
                    <>
                      <span>Solicitando acesso ao microfone...</span>
                      <button type="button" className="secondary-button" onClick={cancelAudioRecording}>Cancelar</button>
                    </>
                  )}
                  {audioRecordingState === 'recording' && (
                    <>
                      <span className="audio-recording-status"><i />Gravando áudio · {formatRecordingDuration(audioRecordingSeconds)} <small>máx. 8:00</small></span>
                      <div>
                        <button type="button" className="secondary-button" onClick={cancelAudioRecording}>Cancelar</button>
                        <button type="button" className="audio-record-stop" onClick={stopAudioRecording}><Icon name="stop" size={15} />Parar e revisar</button>
                      </div>
                    </>
                  )}
                  {audioRecordingState === 'processing' && (
                    <>
                      <span>Preparando áudio para revisão...</span>
                      <button type="button" className="secondary-button" onClick={cancelAudioRecording}>Cancelar</button>
                    </>
                  )}
                  {audioRecordingState === 'review' && (
                    <>
                      <audio className="composer-audio-preview" controls preload="metadata" src={audioRecordingUrl}>Seu navegador não suporta reprodução de áudio.</audio>
                      <div className="composer-audio-review-actions">
                        <span>{formatRecordingDuration(audioRecordingSeconds)} · {(audioRecordingFile.size / 1024).toFixed(2)} KB</span>
                        <div>
                          <button type="button" className="secondary-button" onClick={cancelAudioRecording} disabled={sending}>Cancelar</button>
                          <button type="button" className="primary-button" onClick={sendRecordedAudio} disabled={!canReply || sending}><Icon name="send" size={15} />{sending ? 'Enviando...' : 'Enviar áudio'}</button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}
              <div className={`composer-hint ${sendError || connectionError ? 'error' : sendFeedback ? 'success' : ''}`} role={sendError || connectionError ? 'alert' : 'status'}>
                {sendError || connectionError || sendFeedback || <>Pressione <kbd>Enter</kbd> para enviar · <kbd>Shift + Enter</kbd> para nova linha</>}
              </div>
            </form>
          )}
        </section>

        {(showDetails || chatSidePanelOpen) && (
          <aside className="contact-panel">
            {historyOpen && selected ? (
              <ConversationHistoryModal
                contact={{ ...selected, phone: contact?.phone }}
                side
                onClose={() => setHistoryOpen(false)}
                onLoadInChat={(start, end) => {
                  setHistoryFilter({ start, end })
                }}
              />
            ) : appointmentOpen && selected ? (
              <AppointmentForm
                side
                services={readAgendaData()?.services || defaultServices}
                technicians={readAgendaData()?.technicians || defaultTechnicians}
                appointments={readAgendaData()?.appointments || []}
                initialClient={selected.name}
                initialPhone={contact?.phone || selected.phone || ''}
                onCancel={() => setAppointmentOpen(false)}
                onSubmit={confirmChatAppointment}
              />
            ) : ticketOpen && selected ? (
              <CreateTicketForm
                initialSubject=""
                initialCustomer={selected.name}
                initialPhone={contact?.phone || selected.phone || ''}
                initialDescription=""
                onCancel={() => setTicketOpen(false)}
                onSubmit={submitChatTicket}
              />
            ) : dealOpen && selected ? (
              <CreateDealForm
                initialCompany={contact?.name || selected.name}
                initialPhone={contact?.phone || selected.phone || ''}
                initialNeed=""
                onCancel={() => setDealOpen(false)}
                onSubmit={submitChatDeal}
              />
            ) : nextContactOpen && selected ? (
              <ScheduleNextContactModal
                contactName={selected.name}
                phone={contact?.phone || selected.phone || ''}
                side
                onCancel={() => setNextContactOpen(false)}
                onSubmit={scheduleNextContact}
              />
            ) : confirmEndOpen && selected ? (
              <ConfirmEndModal
                contactName={selected.name}
                side
                onCancel={() => setConfirmEndOpen(false)}
                onConfirm={endCurrentConversation}
              />
            ) : transferOpen && selected ? (
              <TransferModal
                departments={currentOperator && /operador/i.test(currentOperator.role || '')
                  ? departments.filter((department) => (currentOperator.departmentIds || department.operatorIds || []).map(String).includes(String(department.id)) && (department.operatorIds || currentOperator.departmentIds || []).map(String).includes(String(currentOperator.id)))
                  : departments}
                operators={operators}
                side
                onClose={() => setTransferOpen(false)}
                onTransfer={transferCurrentConversation}
              />
            ) : showDetails ? (
              <>
                <div className="contact-panel-heading"><h3>Detalhes do contato</h3><button className="icon-button" onClick={() => setShowDetails(false)} aria-label="Fechar detalhes">×</button></div>
                {selected ? (
                  <>
                    <div className="contact-summary">
                      <Avatar name={selected.name} initials={selected.initials} color={selected.color} size="large" />
                      <strong>{selected.name}</strong>
                      {contactCompany && <span className="contact-tag company-label">{contactCompany}</span>}
                    </div>
                    <div className="detail-section">
                      <div className="detail-title">INFORMAÇÕES {!editingContactDetails && <button type="button" aria-label="Editar informações do contato" title="Editar informações" onClick={beginContactEdit}>✎</button>}</div>
                      {editingContactDetails ? (
                        <form className="contact-edit-form" onSubmit={saveContactDetails}>
                          <label className="form-field"><span>Nome</span><input required autoFocus value={contactForm.name} onChange={(event) => setContactForm({ ...contactForm, name: event.target.value })} /></label>
                          <label className="form-field"><span>Telefone / WhatsApp</span><input value={contact?.phone || ''} readOnly /></label>
                          <label className="form-field"><span>E-mail</span><input type="email" value={contactForm.email} onChange={(event) => setContactForm({ ...contactForm, email: event.target.value })} /></label>
                          <label className="form-field"><span>Empresa</span><input value={contactCompany} readOnly /></label>
                          <label className="form-field"><span>Origem do lead</span><select value={contactForm.origin} onChange={(event) => setContactForm({ ...contactForm, origin: event.target.value })}><option value="">Selecione</option><option value="Facebook">Facebook</option><option value="Instagram">Instagram</option><option value="Google">Google</option><option value="Influencer">Influencer</option><option value="Indicação">Indicação</option></select></label>
                          <div className="contact-edit-actions"><button type="button" className="secondary-button" onClick={() => setEditingContactDetails(false)}>Cancelar</button><button type="submit" className="primary-button">Salvar</button></div>
                        </form>
                      ) : (
                        <>
                          <div className="detail-field"><span>Telefone</span><strong>{contact?.phone || '—'}</strong></div>
                          <div className="detail-field"><span>E-mail</span><strong>{contact?.email || 'Não informado'}</strong></div>
                          <div className="detail-field"><span>Empresa</span><strong>{contactCompany && <span className="company-label">{contactCompany}</span>}</strong></div>
                          <div className="detail-field"><span>Origem do lead</span><strong>{leadOrigin}</strong></div>
                        </>
                      )}
                    </div>
                    <button className="view-contact" onClick={() => onNavigate('contacts')}>Ver perfil completo <Icon name="chevron" size={15} /></button>
                    <div className="contact-note"><Icon name="file" size={16} /><span><strong>Anotações</strong><small>Adicione uma nota sobre este contato</small></span><Icon name="plus" size={16} /></div>
                  </>
                ) : (
                  <p className="empty-contact-state">Os dados do contato serão exibidos quando uma conversa for selecionada.</p>
                )}
              </>
            ) : null}
          </aside>
        )}
      </div>
      {contactPickerOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setContactPickerOpen(false) }}>
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="inbox-start-title">
            <header className="modal-header">
              <div><span className="modal-icon"><Icon name="message" size={19} /></span><div><h2 id="inbox-start-title">Iniciar atendimento</h2><p>Selecione um contato para enviar um template.</p></div></div>
              <button className="icon-button close-modal" onClick={() => setContactPickerOpen(false)} aria-label="Fechar">×</button>
            </header>
            <div className="modal-fields">
              <label className="form-field"><span>Buscar contato</span><input autoFocus value={contactSearch} onChange={(event) => setContactSearch(event.target.value)} placeholder="Nome ou telefone" /></label>
              <div className="inbox-contact-options">
                {availableContacts.map((item) => (
                  <button type="button" key={item.id ?? item.phone} onClick={() => {
                    const conversation = allConversations.find((entry) => samePhone(entry.phone, item.phone))
                    if (conversation) {
                      setStandaloneContact(item)
                      setPreviewOnly(true)
                      setSelectedId(conversation.id)
                      setMobileChatOpen(true)
                      setFilter(conversation.status === 'Aguardando' ? 'Fila de espera' : 'Em andamento')
                    } else {
                      setStandaloneContact(item)
                      setPreviewOnly(true)
                      setSelectedId(null)
                      setMobileChatOpen(true)
                      setStartChatContact(null)
                    }
                    setContactPickerOpen(false)
                  }}>
                    <Avatar name={item.name} initials={item.initials} color={item.color} />
                    <span><strong>{item.name}</strong><small>{item.phone || 'Sem telefone cadastrado'}</small></span>
                    <Icon name="chevron" size={16} />
                  </button>
                ))}
                {availableContacts.length === 0 && <p className="no-results">Nenhum contato encontrado. Cadastre o contato primeiro.</p>}
              </div>
            </div>
            <footer className="modal-footer"><button type="button" className="secondary-button" onClick={() => setContactPickerOpen(false)}>Fechar</button></footer>
          </section>
        </div>
      )}
      {startChatContact && (
        <StartChatModal
          contact={startChatContact}
          templates={templates}
          departments={departments}
          operatorName={currentOperator?.name}
          onClose={() => setStartChatContact(null)}
          onManageTemplates={() => { setStartChatContact(null); onNavigate('templates') }}
          onSent={(snapshot) => {
            const phone = normalizePhone(startChatContact?.phone)
            const customerMessages = getMessagesForPhone(snapshot.messagesByPhone, phone)
              .filter((item) => item.from === 'customer')
            const latestIncoming = customerMessages[customerMessages.length - 1]
            const conversation = snapshot.conversations.find((item) => samePhone(item.phone, phone))
            setStartChatContact(null)
            setFilter('Em andamento')
            setSendFeedback('Template enviado. O chat será liberado quando o contato responder.')
            applyInboxSnapshot(snapshot)
            setTemplateReplyCheckpoint({
              phone,
              messageId: latestIncoming?.id ?? null,
              messageCount: customerMessages.length,
            })
            setPreviewOnly(false)
            setStandaloneContact(null)
            if (conversation) setSelectedId(conversation.id)
          }}
        />
      )}
    </div>
  )
}
