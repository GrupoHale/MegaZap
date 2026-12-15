import Icon from './Icon.jsx'

export default function ChatPanelHeader({ icon, title, description, titleId, onClose }) {
  return (
    <header className="chat-panel-header">
      <span className="chat-panel-icon"><Icon name={icon} size={18} /></span>
      <div className="chat-panel-heading-copy">
        <h2 id={titleId}>{title}</h2>
        <p>{description}</p>
      </div>
      <button type="button" className="chat-panel-close" onClick={onClose} aria-label="Fechar">×</button>
    </header>
  )
}
