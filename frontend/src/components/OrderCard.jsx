import './OrderCard.css'

function formatDate(dateStr) {
  if (!dateStr) {
    return 'Не назначена'
  }
  const parts = String(dateStr).split('-')
  if (parts.length === 3) {
    return `${parts[2]}.${parts[1]}.${parts[0]}`
  }
  return dateStr
}

export default function OrderCard({ order, isAdmin = false, onEdit, onDeleteRequest }) {
  const handleCardClick = () => {
    if (isAdmin && onEdit) {
      onEdit(order.order_number)
    }
  }

  return (
    <article
      className={isAdmin ? 'order-card order-card-editable' : 'order-card'}
      onClick={handleCardClick}
      title={isAdmin ? 'Нажмите, чтобы редактировать заказ' : undefined}
    >
      <div className="order-card-info">
        <p className="order-card-title">
          Артикул заказа (№ {order.order_number}): {order.articles_display}
        </p>
        <p>Статус заказа: {order.status_name}</p>
        <p>Адрес пункта выдачи: {order.delivery_address}</p>
        <p>Дата заказа: {formatDate(order.order_date)}</p>
        {order.client_name && <p>Клиент: {order.client_name}</p>}

        {isAdmin && (
          <div className="order-card-actions">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onEdit?.(order.order_number)
              }}
            >
              Редактировать
            </button>
            <button
              type="button"
              className="order-card-delete-btn"
              onClick={(e) => {
                e.stopPropagation()
                onDeleteRequest?.(order)
              }}
            >
              Удалить
            </button>
          </div>
        )}
      </div>

      <div className="order-card-delivery">
        <p className="order-card-delivery-label">Дата доставки</p>
        <p className="order-card-delivery-date">{formatDate(order.delivery_date)}</p>
      </div>
    </article>
  )
}
