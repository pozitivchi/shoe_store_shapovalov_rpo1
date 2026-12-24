import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import axios from 'axios'
import Header from '../components/Header'
import OrderCard from '../components/OrderCard'
import MessageModal from '../components/MessageModal'
import './Orders.css'

export default function Orders() {
  const navigate = useNavigate()
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [modal, setModal] = useState({ open: false, type: 'info', title: '', message: '' })

  const role = (localStorage.getItem('role') || 'Гость').trim()
  const normalizedRole = role.toLowerCase()
  const isAdmin = normalizedRole.includes('админ') || normalizedRole.includes('admin')

  useEffect(() => {
    document.title = `Список заказов (${role}) — ООО «Обувь»`
  }, [role])

  const loadOrders = useCallback(async () => {
    setLoading(true)
    try {
      const token = localStorage.getItem('token')
      const res = await axios.get('/api/orders', {
        headers: { Authorization: `Bearer ${token}` },
      })
      setOrders(res.data)
    } catch (err) {
      setModal({
        open: true,
        type: 'error',
        title: 'Ошибка загрузки заказов',
        message:
          err.response?.data?.detail ||
          'Не удалось получить список заказов. Проверьте подключение к серверу.',
      })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadOrders()
  }, [loadOrders])

  const handleConfirmDelete = async () => {
    if (!deleteTarget) {
      return
    }
    const target = deleteTarget
    setDeleteTarget(null)

    try {
      const token = localStorage.getItem('token')
      const res = await axios.delete(`/api/orders/${target.order_number}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      setModal({
        open: true,
        type: 'info',
        title: 'Заказ удалён',
        message: res.data?.message || `Заказ № ${target.order_number} успешно удалён.`,
      })
      loadOrders()
    } catch (err) {
      setModal({
        open: true,
        type: 'error',
        title: 'Ошибка удаления',
        message: err.response?.data?.detail || 'Не удалось удалить заказ.',
      })
    }
  }

  return (
    <div className="orders-page">
      <Header title="Заказы" showBack onBack={() => navigate('/products')} />

      <main className="orders-content">
        <section className="orders-toolbar">
          <span className="orders-count">Всего заказов: {orders.length}</span>
          {isAdmin && (
            <button type="button" onClick={() => navigate('/orders/new')}>
              Добавить заказ
            </button>
          )}
        </section>

        {loading ? (
          <p className="orders-status-message">Загрузка заказов...</p>
        ) : orders.length === 0 ? (
          <p className="orders-status-message">Заказы отсутствуют.</p>
        ) : (
          <section className="orders-list">
            {orders.map((order) => (
              <OrderCard
                key={order.order_number}
                order={order}
                isAdmin={isAdmin}
                onEdit={(num) => navigate(`/orders/${num}/edit`)}
                onDeleteRequest={(item) => setDeleteTarget(item)}
              />
            ))}
          </section>
        )}
      </main>

      <MessageModal
        open={Boolean(deleteTarget)}
        type="confirm"
        title="Подтверждение удаления"
        message={
          deleteTarget
            ? `Вы действительно хотите безвозвратно удалить заказ № ${deleteTarget.order_number} (${deleteTarget.articles_display})?\n\nОперацию нельзя отменить.`
            : ''
        }
        confirmText="Удалить"
        cancelText="Отмена"
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />

      <MessageModal
        open={modal.open}
        type={modal.type}
        title={modal.title}
        message={modal.message}
        onClose={() => setModal((prev) => ({ ...prev, open: false }))}
      />
    </div>
  )
}
