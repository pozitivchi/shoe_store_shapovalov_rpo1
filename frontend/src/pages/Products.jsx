import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import axios from 'axios'
import Header from '../components/Header'
import ProductCard from '../components/ProductCard'
import MessageModal from '../components/MessageModal'
import './Products.css'

export default function Products() {
  const navigate = useNavigate()
  const [products, setProducts] = useState([])
  const [suppliers, setSuppliers] = useState([])
  const [sort, setSort] = useState('amount_asc')
  const [search, setSearch] = useState('')
  const [supplierId, setSupplierId] = useState('')
  const [loading, setLoading] = useState(true)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [modal, setModal] = useState({ open: false, type: 'info', title: '', message: '' })

  const role = (localStorage.getItem('role') || 'Гость').trim()
  const normalizedRole = role.toLowerCase()
  const isAdmin = normalizedRole.includes('админ') || normalizedRole.includes('admin')
  const isManager = normalizedRole.includes('менедж') || normalizedRole.includes('manager')
  const canFilterAndSort = isAdmin || isManager
  const canViewOrders = isAdmin || isManager

  const [field, order] = sort.split('_')

  useEffect(() => {
    document.title = `Каталог товаров (${role}) — ООО «Обувь»`
  }, [role])

  useEffect(() => {
    if (!canFilterAndSort) {
      return
    }
    axios
      .get('/api/products/filters')
      .then((res) => setSuppliers(res.data.suppliers || []))
      .catch(() => setSuppliers([]))
  }, [canFilterAndSort])

  const loadProducts = useCallback(async () => {
    setLoading(true)
    const params = canFilterAndSort
      ? {
          field,
          order,
          ...(search.trim() ? { search: search.trim() } : {}),
          ...(supplierId ? { supplier_id: Number(supplierId) } : {}),
        }
      : { field: 'name', order: 'asc' }

    try {
      const res = await axios.get('/api/products', { params })
      setProducts(res.data)
    } catch {
      setModal({
        open: true,
        type: 'error',
        title: 'Ошибка загрузки данных',
        message: 'Не удалось получить список товаров. Проверьте подключение к серверу и базе данных.',
      })
    } finally {
      setLoading(false)
    }
  }, [field, order, search, supplierId, canFilterAndSort])

  useEffect(() => {
    loadProducts()
  }, [loadProducts])

  const handleConfirmDelete = async () => {
    if (!deleteTarget) {
      return
    }
    const target = deleteTarget
    setDeleteTarget(null)

    try {
      const token = localStorage.getItem('token')
      const res = await axios.delete(`/api/products/${encodeURIComponent(target.article)}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      setModal({
        open: true,
        type: 'info',
        title: 'Товар удалён',
        message: res.data?.message || `Товар «${target.name}» успешно удалён.`,
      })
      loadProducts()
    } catch (err) {
      const detail =
        err.response?.data?.detail ||
        'Не удалось удалить товар. Повторите попытку позже.'
      setModal({
        open: true,
        type: 'error',
        title: 'Удаление невозможно',
        message: detail,
      })
    }
  }

  return (
    <div className="products-page">
      <Header title="Каталог товаров" />

      <main className="products-content">
        {(canFilterAndSort || canViewOrders) && (
          <section className="products-toolbar">
            {canFilterAndSort && (
              <div className="products-filters">
                <input
                  type="text"
                  placeholder="Поиск по всем текстовым полям..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />

                <select
                  value={supplierId}
                  onChange={(e) => setSupplierId(e.target.value)}
                  aria-label="Фильтр по поставщику"
                >
                  <option value="">Все поставщики</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>

                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                  aria-label="Сортировка"
                >
                  <option value="amount_asc">Количество на складе (по возрастанию)</option>
                  <option value="amount_desc">Количество на складе (по убыванию)</option>
                  <option value="name_asc">Название (А–Я)</option>
                  <option value="name_desc">Название (Я–А)</option>
                  <option value="price_asc">Цена (по возрастанию)</option>
                  <option value="price_desc">Цена (по убыванию)</option>
                </select>
              </div>
            )}

            <div className="products-role-actions">
              {canViewOrders && (
                <button type="button" onClick={() => navigate('/orders')}>
                  Заказы
                </button>
              )}
              {isAdmin && (
                <button type="button" onClick={() => navigate('/products/new')}>
                  Добавить товар
                </button>
              )}
            </div>
          </section>
        )}

        {loading ? (
          <p className="products-status-message">Загрузка товаров...</p>
        ) : products.length === 0 ? (
          <p className="products-status-message">Товары по заданным параметрам не найдены.</p>
        ) : (
          <section className="products-list">
            {products.map((product) => (
              <ProductCard
                key={product.article}
                product={product}
                isAdmin={isAdmin}
                onEdit={(article) => navigate(`/products/${encodeURIComponent(article)}/edit`)}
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
            ? `Вы действительно хотите безвозвратно удалить товар «${deleteTarget.name}» (ID: ${deleteTarget.article})?\n\nОперацию нельзя отменить.`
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
