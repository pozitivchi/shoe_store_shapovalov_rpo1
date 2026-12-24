import './MessageModal.css'

const DEFAULT_TITLES = {
  error: 'Ошибка',
  warning: 'Предупреждение',
  info: 'Информация',
  confirm: 'Подтверждение действия',
}

function ModalIcon({ type }) {
  if (type === 'error') {
    return (
      <svg className="modal-icon" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="10" fill="#D32F2F" />
        <path d="M8 8L16 16M16 8L8 16" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    )
  }

  if (type === 'warning' || type === 'confirm') {
    return (
      <svg className="modal-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 2L22 20H2L12 2Z" fill="#F9A825" stroke="#333333" strokeWidth="1.2" />
        <path d="M12 8.5V13.5" stroke="#000000" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="12" cy="17" r="1.3" fill="#000000" />
      </svg>
    )
  }

  return (
    <svg className="modal-icon" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="#1976D2" />
      <circle cx="12" cy="7.5" r="1.3" fill="#FFFFFF" />
      <path d="M12 10.5V16.5" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  )
}

export default function MessageModal({
  open,
  type = 'info',
  title,
  message,
  confirmText = 'Подтвердить',
  cancelText = 'Отмена',
  onClose,
  onConfirm,
}) {
  if (!open) {
    return null
  }

  const resolvedTitle = title || DEFAULT_TITLES[type] || 'Сообщение'

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div className="modal-window">
        <div className="modal-header">
          <ModalIcon type={type} />
          <h2 id="modal-title" className="modal-title">
            {resolvedTitle}
          </h2>
        </div>

        <div className="modal-body">{message}</div>

        <div className="modal-footer">
          {type === 'confirm' ? (
            <>
              <button type="button" className="modal-btn-secondary" onClick={onClose}>
                {cancelText}
              </button>
              <button type="button" className="modal-btn-danger" onClick={onConfirm}>
                {confirmText}
              </button>
            </>
          ) : (
            <button type="button" onClick={onClose}>
              Понятно
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
