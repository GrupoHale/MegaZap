const avatarColors = new Set(['blue', 'navy', 'lilac', 'peach', 'mint', 'pink', 'yellow'])
const avatarColorAliases = new Map([['orange', 'peach'], ['purple', 'lilac']])

export default function Avatar({ name, initials, color = 'blue', size = 'normal', online = false, className = '' }) {
  const normalizedColor = avatarColorAliases.get(color) || (avatarColors.has(color) ? color : 'blue')
  return (
    <span className={`avatar avatar-${normalizedColor} avatar-${size} ${className}`.trim()}>
      {initials || name?.split(' ').map((part) => part[0]).slice(0, 2).join('')}
      {online && <i className="online-indicator" />}
    </span>
  )
}
