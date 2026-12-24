import { useState, useEffect, useRef } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import axios from 'axios'
import Header from '../components/Header'
import MessageModal from '../components/MessageModal'
import './OrderForm.css'

const LOCK_KEY = 'order_editor_lock'

function getTabId() {
  let tabId = sessionStorage.getItem('app_tab_id')
  if (!tabId) {
    tabId = `${Date.now()}_${Math.random().toString(36).slice(2)}`
    sessionStorage.setItem('app_tab_id', tabId)
  }
  return tabId
}

function getTodayIso() {
  return new Date().toISOString().slice(0, 10)
}

export default function OrderForm({ mode }) {
  const isEdit = mode === 'edit'
  const { orderNumber } = useParams()
  const navigate = useNavigate()

  const [references, setReferences] = useState({
    statuses: [],
    delivery_points: [],
    products: [],
    clients: [],
  })

  const [form, setForm] = useState({
    status_id: '',
    dp_id: '',
    order_date: getTodayIso(),
    delivery_date: '',
    client_id: '',
  })

  const [items, setItems] = useState([{ article: '', amount: 1 }])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [lockBlocked, setLockBlocked] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const [modal, setModal] = useState({
    open: false,
    type: 'info',
    title: '',
    message: '',
    redirectAfterClose: false,
  })

  const hasLockRef = useRef(false)

  useEffect(() => {
    document.title = isEdit
      ? `Редактирование заказа № ${orderNumber} — ООО «Обувь»`
      : 'Добавление заказа — ООО «Обувь»'
  }, [isEdit, orderNumber])

  // Блокировка одновременного открытия второго окна редактирования заказа в другой вкладке
  useEffect(() => {
    const tabId = getTabId()
    const rawLock = localStorage.getItem(LOCK_KEY)
    if (rawLock) {
      try {
        const parsed = JSON.parse(rawLock)
        const isStale = Date.now() - parsed.timestamp > 5 * 60 * 1000
        if (!isStale && parsed.tabId !== tabId) {
          setLockBlocked(true)
          setModal({
            open: true,
            type: 'warning',
            title: 'Окно редактирования заказа уже открыто',
            message:
              'Форма добавления или редактирования заказа уже открыта в другой вкладке браузера.\n\nЗакройте предыдущее окно, чтобы избежать конфликта изменений.',
            redirectAfterClose: true,
          })
          return
        }
      } catch {
        localStorage.removeItem(LOCK_KEY)
      }
    }

    const writeLock = () => {
      localStorage.setItem(LOCK_KEY, JSON.stringify({ tabId, timestamp: Date.now() }))
    }
    writeLock()
    hasLockRef.current = true

    const heartbeat = setInterval(writeLock, 30000)
    const releaseLock = () => {
      if (hasLockRef.current) {
        localStorage.removeItem(LOCK_KEY)
        hasLockRef.current = false
      }
    }

    window.addEventListener('beforeunload', releaseLock)
    return () => {
      clearInterval(heartbeat)
      window.removeEventListener('beforeunload', releaseLock)
      releaseLock()
    }
  }, [])

  useEffect(() => {
    if (lockBlocked) {
      return
    }

    let cancelled = false
    setLoading(true)

    const token = localStorage.getItem('token')
    const headers = { Authorization: `Bearer ${token}` }
    const requests = [axios.get('/api/orders/references', { headers })]
    if (isEdit && orderNumber) {
      requests.push(axios.get(`/api/orders/${orderNumber}`, { headers }))
    }

    Promise.all(requests)
      .then(([refsRes, orderRes]) => {
        if (cancelled) {
          return
        }
        const refs = refsRes.data
        setReferences(refs)

        if (isEdit && orderRes) {
          const orderData = orderRes.data
          setForm({
            status_id: String(orderData.status_id ?? ''),
            dp_id: orderData.dp_id ? String(orderData.dp_id) : '',
            order_date: orderData.order_date || getTodayIso(),
            delivery_date: orderData.delivery_date || '',
            client_id: String(orderData.client_id ?? ''),
          })
          setItems(
            orderData.items && orderData.items.length > 0
              ? orderData.items
              : [{ article: refs.products[0]?.article || '', amount: 1 }]
          )
        } else {
          setForm({
            status_id: refs.statuses[0] ? String(refs.statuses[0].id) : '',
            dp_id: refs.delivery_points[0] ? String(refs.delivery_points[0].id) : '',
            order_date: getTodayIso(),
            delivery_date: '',
            client_id: refs.clients[0] ? String(refs.clients[0].id) : '',
          })
          setItems([{ article: refs.products[0]?.article || '', amount: 1 }])
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setModal({
            open: true,
            type: 'error',
            title: 'Ошибка загрузки',
            message:
              err.response?.data?.detail ||
              'Не удалось загрузить данные заказа. Вернитесь к списку заказов и попробуйте снова.',
            redirectAfterClose: isEdit,
          })
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [isEdit, orderNumber, lockBlocked])

  const handleItemChange = (index, key, value) => {
    setItems((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [key]: value } : item))
    )
  }

  const handleAddItem = () => {
    const defaultArticle = references.products[0]?.article || ''
    setItems((prev) => [...prev, { article: defaultArticle, amount: 1 }])
  }

  const handleRemoveItem = (index) => {
    setItems((prev) => prev.filter((_, idx) => idx !== index))
  }

  const validateForm = () => {
    const errors = []
    if (!form.status_id) {
      errors.push('• Выберите статус заказа.')
    }
    if (!form.dp_id) {
      errors.push('• Выберите адрес пункта выдачи.')
    }
    if (!form.order_date) {
      errors.push('• Укажите дату заказа.')
    }
    if (form.delivery_date && form.order_date && form.delivery_date < form.order_date) {
      errors.push('• Дата выдачи не может быть раньше даты заказа.')
    }
    if (items.length === 0) {
      errors.push('• Добавьте хотя бы один артикул товара в заказ.')
    }
    for (const item of items) {
      const parsedAmount = Number(item.amount)
      if (!item.article) {
        errors.push('• Выберите артикул для каждой позиции заказа.')
        break
      }
      if (!Number.isInteger(parsedAmount) || parsedAmount < 1 || parsedAmount > 255) {
        errors.push('• Количество товара в заказе должно быть целым числом от 1 до 255.')
        break
      }
    }
    return errors
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const errors = validateForm()
    if (errors.length > 0) {
      setModal({
        open: true,
        type: 'warning',
        title: 'Проверьте данные заказа',
        message: `Исправьте следующие ошибки перед сохранением:\n\n${errors.join('\n')}`,
        redirectAfterClose: false,
      })
      return
    }

    setSaving(true)
    const payload = {
      status_id: Number(form.status_id),
      dp_id: form.dp_id ? Number(form.dp_id) : null,
      order_date: form.order_date,
      delivery_date: form.delivery_date || null,
      client_id: form.client_id ? Number(form.client_id) : null,
      items: items.map((it) => ({
        article: it.article,
        amount: Number(it.amount),
      })),
    }

    try {
      const token = localStorage.getItem('token')
      const config = { headers: { Authorization: `Bearer ${token}` } }
      const res = isEdit
        ? await axios.put(`/api/orders/${orderNumber}`, payload, config)
        : await axios.post('/api/orders', payload, config)

      setModal({
        open: true,
        type: 'info',
        title: isEdit ? 'Заказ обновлён' : 'Заказ добавлен',
        message: res.data?.message || 'Данные заказа успешно сохранены.',
        redirectAfterClose: true,
      })
    } catch (err) {
      setModal({
        open: true,
        type: 'error',
        title: 'Ошибка сохранения',
        message: err.response?.data?.detail || 'Не удалось сохранить заказ.',
        redirectAfterClose: false,
      })
    } finally {
      setSaving(false)
    }
  }

  const handleConfirmDelete = async () => {
    setConfirmDeleteOpen(false)
    try {
      const token = localStorage.getItem('token')
      const res = await axios.delete(`/api/orders/${orderNumber}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      setModal({
        open: true,
        type: 'info',
        title: 'Заказ удалён',
        message: res.data?.message || `Заказ № ${orderNumber} успешно удалён.`,
        redirectAfterClose: true,
      })
    } catch (err) {
      setModal({
        open: true,
        type: 'error',
        title: 'Ошибка удаления',
        message: err.response?.data?.detail || 'Не удалось удалить заказ.',
        redirectAfterClose: false,
      })
    }
  }

  const handleCloseModal = () => {
    const shouldRedirect = modal.redirectAfterClose
    setModal((prev) => ({ ...prev, open: false }))
    if (shouldRedirect) {
      navigate('/orders')
    }
  }

  return (
    <div className="order-form-page">
      <Header
        title={isEdit ? `Редактирование заказа № ${orderNumber}` : 'Добавление заказа'}
        showBack
        onBack={() => navigate('/orders')}
      />

      {!lockBlocked && (
        <main className="order-form-container">
          {loading ? (
            <p>Загрузка данных заказа...</p>
          ) : (
            <form onSubmit={handleSubmit} noValidate>
              <div className="order-form-fields">
                {isEdit && (
                  <div className="order-form-field">
                    <label htmlFor="order-number">Номер заказа</label>
                    <input
                      id="order-number"
                      type="text"
                      value={orderNumber}
                      readOnly
                      disabled
                      className="order-form-readonly"
                    />
                  </div>
                )}

                <div className="order-form-field">
                  <label>Артикул товара в заказе *</label>
                  <div className="order-items-block">
                    {items.map((item, idx) => (
                      <div key={idx} className="order-item-row">
                        <select
                          value={item.article}
                          onChange={(e) => handleItemChange(idx, 'article', e.target.value)}
                          aria-label="Артикул товара"
                        >
                          {references.products.map((p) => (
                            <option key={p.article} value={p.article}>
                              {p.article} — {p.name}
                            </option>
                          ))}
                        </select>

                        <input
                          type="number"
                          min="1"
                          max="255"
                          step="1"
                          value={item.amount}
                          onChange={(e) => handleItemChange(idx, 'amount', e.target.value)}
                          aria-label="Количество"
                          placeholder="Кол-во"
                        />

                        {items.length > 1 && (
                          <button
                            type="button"
                            className="order-item-remove-btn"
                            onClick={() => handleRemoveItem(idx)}
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    ))}
                    <button
                      type="button"
                      className="order-item-add-btn"
                      onClick={handleAddItem}
                    >
                      + Добавить ещё артикул
                    </button>
                  </div>
                </div>

                <div className="order-form-row">
                  <div className="order-form-field">
                    <label htmlFor="order-status">Статус заказа *</label>
                    <select
                      id="order-status"
                      value={form.status_id}
                      onChange={(e) => setForm((prev) => ({ ...prev, status_id: e.target.value }))}
                    >
                      {references.statuses.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="order-form-field">
                    <label htmlFor="order-client">Клиент *</label>
                    <select
                      id="order-client"
                      value={form.client_id}
                      onChange={(e) => setForm((prev) => ({ ...prev, client_id: e.target.value }))}
                    >
                      {references.clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.full_name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="order-form-field">
                  <label htmlFor="order-dp">Адрес пункта выдачи *</label>
                  <select
                    id="order-dp"
                    value={form.dp_id}
                    onChange={(e) => setForm((prev) => ({ ...prev, dp_id: e.target.value }))}
                  >
                    {references.delivery_points.map((dp) => (
                      <option key={dp.id} value={dp.id}>
                        {dp.address}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="order-form-row">
                  <div className="order-form-field">
                    <label htmlFor="order-date">Дата заказа *</label>
                    <input
                      id="order-date"
                      type="date"
                      value={form.order_date}
                      onChange={(e) => setForm((prev) => ({ ...prev, order_date: e.target.value }))}
                    />
                  </div>

                  <div className="order-form-field">
                    <label htmlFor="delivery-date">Дата выдачи</label>
                    <input
                      id="delivery-date"
                      type="date"
                      value={form.delivery_date}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, delivery_date: e.target.value }))
                      }
                    />
                  </div>
                </div>
              </div>

              <div className="order-form-actions">
                <div>
                  {isEdit && (
                    <button
                      type="button"
                      className="order-form-delete-btn"
                      onClick={() => setConfirmDeleteOpen(true)}
                    >
                      Удалить заказ
                    </button>
                  )}
                </div>

                <div className="order-form-actions-right">
                  <button
                    type="button"
                    className="order-form-cancel-btn"
                    onClick={() => navigate('/orders')}
                  >
                    Назад
                  </button>
                  <button type="submit" disabled={saving}>
                    {saving ? 'Сохранение...' : isEdit ? 'Сохранить изменения' : 'Добавить заказ'}
                  </button>
                </div>
              </div>
            </form>
          )}
        </main>
      )}

      <MessageModal
        open={confirmDeleteOpen}
        type="confirm"
        title="Подтверждение удаления"
        message={`Вы действительно хотите безвозвратно удалить заказ № ${orderNumber}?\n\nОперацию нельзя отменить.`}
        confirmText="Удалить"
        cancelText="Отмена"
        onClose={() => setConfirmDeleteOpen(false)}
        onConfirm={handleConfirmDelete}
      />

      <MessageModal
        open={modal.open}
        type={modal.type}
        title={modal.title}
        message={modal.message}
        onClose={handleCloseModal}
      />
    </div>
  )
}
