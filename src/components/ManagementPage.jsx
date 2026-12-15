import { useMemo, useState } from 'react'
import Avatar from './Avatar.jsx'
import Icon from './Icon.jsx'

const pageIcons = {
  contacts: 'users',
  companies: 'building',
  queues: 'layers',
  departments: 'grid',
  operators: 'users',
  quickReplies: 'message',
  templates: 'file',
}

function initials(name = '') {
  return name.split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()
}

function RecordCard({ page, record, companyName, menuOpen, onToggleMenu, onCloseMenu, onStartChat, onEditContact, onDeleteContact, onContactHistory, onEditCompany, onEditDepartment, onDeleteDepartment, onEditOperator, onDeleteOperator, onResetOperatorPassword, onEditTemplate, onEditQuickReply, onDeleteQuickReply }) {
  if (page === 'companies') {
    return (
      <div className="record-card group-card">
        <span className="group-icon group-blue"><Icon name="building" size={19} /></span>
        <div className="record-main"><strong>{record.name}</strong><span>{record.description || 'Empresa cadastrada'}</span></div>
        <div className="group-stat"><strong>{record.contactCount || 0}</strong><span>{record.contactCount === 1 ? 'contato associado' : 'contatos associados'}</span></div>
        <button type="button" className="icon-button" aria-label={`Editar ${record.name}`} title="Editar empresa" onClick={() => onEditCompany(record)}><Icon name="more" size={18} /></button>
      </div>
    )
  }
  if (page === 'contacts' || page === 'operators') {
    return (
      <div className={`record-card person-card ${menuOpen ? 'menu-open' : ''}`}>
        <Avatar name={record.name} initials={record.initials || initials(record.name)} color={record.color || 'blue'} />
        <div className="record-main"><strong>{record.name}</strong><span>{page === 'contacts' ? record.phone : record.email}</span></div>
        <div className="record-extra">{page === 'contacts' ? ((companyName || record.company) && <span className="company-label">{companyName || record.company}</span>) : record.department}</div>
        <span className="role-pill">{page === 'contacts' ? 'Contato' : record.role || 'Operador'}</span>
        {page === 'contacts' ? <>
          <button type="button" className="icon-button start-chat-button" aria-label={`Iniciar chat com ${record.name}`} title="Iniciar chat" onClick={() => onStartChat(record)}><Icon name="message" size={18} /></button>
          <div className="record-menu-wrap">
            <button type="button" className="icon-button" aria-label={`Opções de ${record.name}`} aria-haspopup="menu" aria-expanded={menuOpen} onClick={onToggleMenu}><Icon name="more" size={18} /></button>
            {menuOpen && <div className="record-actions-menu" role="menu">
              <button type="button" role="menuitem" onClick={() => { onCloseMenu(); onEditContact(record) }}>Editar</button>
              <button type="button" role="menuitem" onClick={() => { onCloseMenu(); onDeleteContact(record) }}>Excluir</button>
              <button type="button" role="menuitem" onClick={() => { onCloseMenu(); onContactHistory(record) }}>Histórico de conversa</button>
            </div>}
          </div>
        </> : <div className="record-menu-wrap">
          <button type="button" className="icon-button" aria-label={`Opções de ${record.name}`} aria-haspopup="menu" aria-expanded={menuOpen} onClick={onToggleMenu}><Icon name="more" size={18} /></button>
          {menuOpen && <div className="record-actions-menu operator-actions-menu" role="menu">
            <button type="button" role="menuitem" onClick={() => { onCloseMenu(); onEditOperator(record) }}>Editar</button>
            <button type="button" role="menuitem" onClick={() => { onCloseMenu(); onResetOperatorPassword(record) }}>Redefinir senha</button>
            <button type="button" role="menuitem" onClick={() => { onCloseMenu(); onDeleteOperator(record) }}>Excluir</button>
          </div>}
        </div>}
      </div>
    )
  }
  if (page === 'queues' || page === 'departments') {
    if (page === 'departments') {
      return (
        <div className={`record-card group-card ${menuOpen ? 'menu-open' : ''}`}>
          <span className={`group-icon group-${record.color || 'blue'}`}><Icon name="grid" size={19} /></span>
          <div className="record-main"><strong>{record.name}</strong><span>{record.description || 'Setor cadastrado'}</span></div>
          <div className="group-stat"><strong>{record.operatorIds?.length || 0}</strong><span>operadores</span></div>
          <div className="record-menu-wrap">
          <button type="button" className="icon-button" aria-label={`Opções de ${record.name}`} aria-haspopup="menu" aria-expanded={menuOpen} onClick={onToggleMenu}><Icon name="more" size={18} /></button>
            {menuOpen && <div className="record-actions-menu" role="menu">
              <button type="button" role="menuitem" onClick={() => { onCloseMenu(); onEditDepartment(record) }}>Editar</button>
              <button type="button" role="menuitem" onClick={() => { onCloseMenu(); onDeleteDepartment(record) }}>Excluir</button>
            </div>}
          </div>
        </div>
      )
    }
    return (
      <div className="record-card group-card">
        <span className={`group-icon group-${record.color || 'blue'}`}><Icon name="layers" size={19} /></span>
        <div className="record-main"><strong>{record.name}</strong><span>{record.description}</span></div>
        <div className="group-stat"><strong>{record.active || 0}</strong><span>conversas ativas</span></div>
        <div className="group-stat"><strong>{record.operators || 0}</strong><span>operadores</span></div>
        <button className="icon-button" aria-label="Mais opções"><Icon name="more" size={18} /></button>
      </div>
    )
  }
  if (page === 'quickReplies') {
    return (
      <div className={`record-card reply-card ${menuOpen ? 'menu-open' : ''}`}>
        <span className="shortcut">{record.shortcut}</span>
        <div className="record-main"><strong>{record.title}</strong><span>{record.message}</span></div>
        <div className="record-menu-wrap">
          <button type="button" className="icon-button" aria-label={`Opções de ${record.title}`} aria-haspopup="menu" aria-expanded={menuOpen} onClick={onToggleMenu}><Icon name="more" size={18} /></button>
          {menuOpen && <div className="record-actions-menu" role="menu">
            <button type="button" role="menuitem" onClick={() => { onCloseMenu(); onEditQuickReply(record) }}>Editar</button>
            <button type="button" role="menuitem" onClick={() => { onCloseMenu(); onDeleteQuickReply(record) }}>Excluir</button>
          </div>}
        </div>
      </div>
    )
  }
  return (
    <div className={`record-card template-card ${menuOpen ? 'menu-open' : ''}`}>
      <span className="template-icon"><Icon name="file" size={18} /></span>
      <div className="record-main"><strong>{record.name}</strong><span>{record.message}</span></div>
      <span className="template-category">{record.category || 'UTILITY'}</span>
      <span className="template-language">{record.language || 'Português (BR)'}</span>
      <span className={`draft-pill ${record.status === 'Aprovado' ? 'approved-template-pill' : ''}`}>{record.status || 'Rascunho'}</span>
      {record.gupshupId && <span className="template-language">ID: {record.gupshupId}</span>}
      <div className="record-menu-wrap">
        <button type="button" className="icon-button" aria-label={`Opções de ${record.name}`} aria-haspopup="menu" aria-expanded={menuOpen} onClick={onToggleMenu}><Icon name="more" size={18} /></button>
        {menuOpen && <div className="record-actions-menu" role="menu"><button type="button" role="menuitem" onClick={() => { onCloseMenu(); onEditTemplate(record) }}>Editar</button></div>}
      </div>
    </div>
  )
}

export default function ManagementPage({ page, config, records, contacts = [], companies = [], onAdd, onStartChat, onEditContact, onDeleteContact, onContactHistory, onEditCompany, onEditDepartment, onDeleteDepartment, onEditOperator, onDeleteOperator, onResetOperatorPassword, onEditTemplate, onEditQuickReply, onDeleteQuickReply }) {
  const [search, setSearch] = useState('')
  const [openMenuId, setOpenMenuId] = useState(null)
  const companyById = new Map(companies.map((company) => [String(company.id), company]))
  const recordsWithCompanyData = page === 'companies'
    ? records.map((company) => ({ ...company, contactCount: contacts.filter((contact) => String(contact.companyId) === String(company.id)).length }))
    : records
  const visibleRecords = useMemo(() => recordsWithCompanyData.filter((record) =>
    Object.values(record).some((value) => String(value).toLowerCase().includes(search.toLowerCase())),
  ), [recordsWithCompanyData, search])

  return (
    <div className="management-page">
      <section className="management-content">
        <div className="management-intro">
          <div className="management-description"><span className="page-icon"><Icon name={pageIcons[page]} size={20} /></span><div><h2>{config.title}</h2><p>{config.subtitle}</p></div></div>
          <button className="primary-button" onClick={onAdd}><Icon name="plus" size={17} />{config.addLabel}</button>
        </div>
        <div className="management-toolbar">
          <label className="search-field management-search"><Icon name="search" size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={`Buscar ${config.title.toLowerCase()}...`} /></label>
          <button className="secondary-button"><Icon name="filter" size={16} /> Filtros</button>
          <span className="record-total">{records.length} {records.length === 1 ? 'registro' : 'registros'}</span>
        </div>
        {visibleRecords.length ? (
          <div className="records-list">
            {visibleRecords.map((record) => <RecordCard key={record.id} page={page} record={record} menuOpen={openMenuId === record.id} onToggleMenu={() => setOpenMenuId((current) => current === record.id ? null : record.id)} onCloseMenu={() => setOpenMenuId(null)} companyName={companyById.get(String(record.companyId))?.name} onStartChat={onStartChat} onEditContact={onEditContact} onDeleteContact={onDeleteContact} onContactHistory={onContactHistory} onEditCompany={onEditCompany} onEditDepartment={onEditDepartment} onDeleteDepartment={onDeleteDepartment} onEditOperator={onEditOperator} onDeleteOperator={onDeleteOperator} onResetOperatorPassword={onResetOperatorPassword} onEditTemplate={onEditTemplate} onEditQuickReply={onEditQuickReply} onDeleteQuickReply={onDeleteQuickReply} />)}
          </div>
        ) : (
          <div className="empty-management"><span className="empty-icon"><Icon name={pageIcons[page]} size={22} /></span><strong>{search ? 'Nenhum resultado encontrado' : 'Tudo pronto para começar'}</strong><p>{search ? 'Tente buscar por outro termo.' : 'Adicione seu primeiro registro para organizar melhor sua operação.'}</p>{!search && <button className="primary-button" onClick={onAdd}><Icon name="plus" size={17} />{config.addLabel}</button>}</div>
        )}
        {page === 'templates' && <div className="template-hint"><Icon name="sparkle" size={17} /><span><strong>Templates para iniciar conversas</strong> Cadastre o ID e marque como aprovado somente após a aprovação na Gupshup. Apenas templates aprovados ficam disponíveis no botão de iniciar chat.</span></div>}
      </section>
    </div>
  )
}
