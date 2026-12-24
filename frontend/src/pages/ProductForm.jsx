import { useState, useEffect, useRef } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import axios from 'axios'
import Header from '../components/Header'
import MessageModal from '../components/MessageModal'
import placeholder from '../assets/picture.png'
import './ProductForm.css'

const LOCK_KEY = 'product_editor_lock'

function getTabId() {
  let tabId = sessionStorage.getItem('app_tab_id')
  if (!tabId) {
    tabId = `${Date.now()}_${Math.random().toString(36).slice(2)}`
    sessionStorage.setItem('app_tab_id', tabId)
  }
  return tabId
}

export default function ProductForm({ mode }) {
  const isEdit = mode === 'edit'
  const { article } = useParams()
  const navigate = useNavigate()

  const [references, setReferences] = useState({
    categories: [],
    producers: [],
    suppliers: [],
    units: [],
  })

  const [form, setForm] = useState({
    name: '',
    category_id: '',
    description: '',
    producer_id: '',
    supplier_id: '',
    price: '',
    unit_id: '',
    amount: '0',
    discount: '0',
  })

  const [currentImage, setCurrentImage] = useState(null)
  const [selectedFile, setSelectedFile] = useState(null)
  const [previewUrl, setPreviewUrl] = useState(null)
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
      ? `Редактирование товара ${article} — ООО «Обувь»`
      : 'Добавление товара — ООО «Обувь»'
  }, [isEdit, article])

  // Блокировка одновременного открытия второго окна редактирования/добавления в другой вкладке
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
            title: 'Окно редактирования уже открыто',
            message:
              'Форма добавления или редактирования товара уже открыта в другой вкладке браузера.\n\nЗакройте предыдущее окно редактирования, чтобы избежать конфликта изменений.',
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

    const requests = [axios.get('/api/products/references')]
    if (isEdit && article) {
      requests.push(axios.get(`/api/products/${encodeURIComponent(article)}`))
    }

    Promise.all(requests)
      .then(([refsRes, productRes]) => {
        if (cancelled) {
          return
        }
        const refs = refsRes.data
        setReferences(refs)

        if (isEdit && productRes) {
          const item = productRes.data
          setForm({
            name: item.name || '',
            category_id: String(item.category_id ?? ''),
            description: item.description || '',
            producer_id: String(item.producer_id ?? ''),
            supplier_id: String(item.supplier_id ?? ''),
            price: String(item.price ?? ''),
            unit_id: String(item.unit_id ?? ''),
            amount: String(item.amount ?? '0'),
            discount: String(item.discount ?? '0'),
          })
          setCurrentImage(item.image || null)
        } else {
          setForm((prev) => ({
            ...prev,
            category_id: refs.categories[0] ? String(refs.categories[0].id) : '',
            producer_id: refs.producers[0] ? String(refs.producers[0].id) : '',
            supplier_id: refs.suppliers[0] ? String(refs.suppliers[0].id) : '',
            unit_id: refs.units[0] ? String(refs.units[0].id) : '',
          }))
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
              'Не удалось загрузить данные формы. Вернитесь к списку товаров и попробуйте снова.',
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
  }, [isEdit, article, lockBlocked])

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl)
      }
    }
  }, [previewUrl])

  const handleFieldChange = (fieldName, value) => {
    setForm((prev) => ({ ...prev, [fieldName]: value }))
  }

  const handleFileChange = (e) => {
    const file = e.target.files?.[0]
    if (!file) {
      return
    }
    if (!file.type.startsWith('image/')) {
      setModal({
        open: true,
        type: 'error',
        title: 'Неверный формат файла',
        message: 'Можно загружать только изображения (JPG, PNG). Выберите другой файл.',
        redirectAfterClose: false,
      })
      e.target.value = ''
      return
    }
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl)
    }
    setSelectedFile(file)
    setPreviewUrl(URL.createObjectURL(file))
  }

  const validateForm = () => {
    const errors = []
    if (!form.name.trim()) {
      errors.push('• Укажите наименование товара (до 50 символов).')
    }
    if (!form.description.trim()) {
      errors.push('• Заполните описание товара (до 100 символов).')
    } else if (form.description.trim().length > 100) {
      errors.push('• Описание товара не должно превышать 100 символов.')
    }

    const parsedPrice = Number(String(form.price).replace(',', '.'))
    if (form.price === '' || Number.isNaN(parsedPrice) || parsedPrice < 0) {
      errors.push('• Укажите корректную неотрицательную цену (например, 4590.50).')
    }

    const parsedAmount = Number(form.amount)
    if (
      form.amount === '' ||
      !Number.isInteger(parsedAmount) ||
      parsedAmount < 0 ||
      parsedAmount > 255
    ) {
      errors.push('• Количество на складе должно быть целым числом от 0 до 255.')
    }

    const parsedDiscount = Number(form.discount)
    if (
      form.discount === '' ||
      !Number.isInteger(parsedDiscount) ||
      parsedDiscount < 0 ||
      parsedDiscount > 100
    ) {
      errors.push('• Скидка должна быть целым числом от 0 до 100%.')
    }

    if (!form.category_id || !form.producer_id || !form.supplier_id || !form.unit_id) {
      errors.push('• Выберите категорию, производителя, поставщика и единицу измерения.')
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
        title: 'Проверьте введённые данные',
        message: `Исправьте следующие ошибки перед сохранением:\n\n${errors.join('\n')}`,
        redirectAfterClose: false,
      })
      return
    }

    setSaving(true)
    const payload = new FormData()
    payload.append('name', form.name.trim())
    payload.append('category_id', form.category_id)
    payload.append('description', form.description.trim())
    payload.append('producer_id', form.producer_id)
    payload.append('supplier_id', form.supplier_id)
    payload.append('price', String(form.price).replace(',', '.'))
    payload.append('unit_id', form.unit_id)
    payload.append('amount', form.amount)
    payload.append('discount', form.discount)
    if (selectedFile) {
      payload.append('image_file', selectedFile)
    }

    try {
      const token = localStorage.getItem('token')
      const config = {
        headers: { Authorization: `Bearer ${token}` },
      }
      const res = isEdit
        ? await axios.put(`/api/products/${encodeURIComponent(article)}`, payload, config)
        : await axios.post('/api/products', payload, config)

      setModal({
        open: true,
        type: 'info',
        title: isEdit ? 'Товар обновлён' : 'Товар добавлен',
        message: res.data?.message || 'Данные успешно сохранены в базе данных.',
        redirectAfterClose: true,
      })
    } catch (err) {
      setModal({
        open: true,
        type: 'error',
        title: 'Ошибка сохранения',
        message:
          err.response?.data?.detail ||
          'Не удалось сохранить товар. Проверьте поля формы и повторите попытку.',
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
      const res = await axios.delete(`/api/products/${encodeURIComponent(article)}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      setModal({
        open: true,
        type: 'info',
        title: 'Товар удалён',
        message: res.data?.message || 'Товар успешно удалён.',
        redirectAfterClose: true,
      })
    } catch (err) {
      setModal({
        open: true,
        type: 'error',
        title: 'Удаление невозможно',
        message: err.response?.data?.detail || 'Не удалось удалить товар.',
        redirectAfterClose: false,
      })
    }
  }

  const handleCloseModal = () => {
    const shouldRedirect = modal.redirectAfterClose
    setModal((prev) => ({ ...prev, open: false }))
    if (shouldRedirect) {
      navigate('/products')
    }
  }

  const imageSrc = previewUrl
    ? previewUrl
    : currentImage
      ? `/api/images/${currentImage}`
      : placeholder

  return (
    <div className="product-form-page">
      <Header
        title={isEdit ? 'Редактирование товара' : 'Добавление товара'}
        showBack
        onBack={() => navigate('/products')}
      />

      {!lockBlocked && (
        <main className="product-form-container">
          {loading ? (
            <p>Загрузка данных товара...</p>
          ) : (
            <form onSubmit={handleSubmit} noValidate>
              <div className="product-form-grid">
                <div className="product-form-photo-block">
                  <div className="product-form-preview-box">
                    <img
                      src={imageSrc}
                      alt="Предпросмотр товара"
                      className="product-form-preview"
                      onError={(e) => {
                        e.currentTarget.src = placeholder
                      }}
                    />
                  </div>
                  <input
                    type="file"
                    accept="image/jpeg,image/png"
                    onChange={handleFileChange}
                  />
                  <span className="product-form-hint">
                    JPG или PNG, автоматически масштабируется до 300×200 пикс.
                  </span>
                </div>

                <div className="product-form-fields">
                  {isEdit && (
                    <div className="product-form-field">
                      <label htmlFor="product-id">ID товара (Артикул)</label>
                      <input
                        id="product-id"
                        type="text"
                        value={article}
                        readOnly
                        disabled
                        className="product-form-readonly"
                      />
                    </div>
                  )}

                  <div className="product-form-field">
                    <label htmlFor="product-name">Наименование товара *</label>
                    <input
                      id="product-name"
                      type="text"
                      maxLength={50}
                      placeholder="Например: Кроссовки"
                      value={form.name}
                      onChange={(e) => handleFieldChange('name', e.target.value)}
                    />
                  </div>

                  <div className="product-form-row">
                    <div className="product-form-field">
                      <label htmlFor="product-category">Категория товара *</label>
                      <select
                        id="product-category"
                        value={form.category_id}
                        onChange={(e) => handleFieldChange('category_id', e.target.value)}
                      >
                        {references.categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="product-form-field">
                      <label htmlFor="product-producer">Производитель *</label>
                      <select
                        id="product-producer"
                        value={form.producer_id}
                        onChange={(e) => handleFieldChange('producer_id', e.target.value)}
                      >
                        {references.producers.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="product-form-row">
                    <div className="product-form-field">
                      <label htmlFor="product-supplier">Поставщик *</label>
                      <select
                        id="product-supplier"
                        value={form.supplier_id}
                        onChange={(e) => handleFieldChange('supplier_id', e.target.value)}
                      >
                        {references.suppliers.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="product-form-field">
                      <label htmlFor="product-unit">Единица измерения *</label>
                      <select
                        id="product-unit"
                        value={form.unit_id}
                        onChange={(e) => handleFieldChange('unit_id', e.target.value)}
                      >
                        {references.units.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="product-form-field">
                    <label htmlFor="product-description">Описание товара *</label>
                    <textarea
                      id="product-description"
                      maxLength={100}
                      placeholder="Краткое описание модели, размера и цвета (до 100 символов)"
                      value={form.description}
                      onChange={(e) => handleFieldChange('description', e.target.value)}
                    />
                    <span className="product-form-hint">
                      Осталось символов: {100 - form.description.length}
                    </span>
                  </div>

                  <div className="product-form-row">
                    <div className="product-form-field">
                      <label htmlFor="product-price">Цена (руб.) *</label>
                      <input
                        id="product-price"
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="0.00"
                        value={form.price}
                        onChange={(e) => handleFieldChange('price', e.target.value)}
                      />
                      <span className="product-form-hint">Неотрицательное число, до сотых долей</span>
                    </div>

                    <div className="product-form-field">
                      <label htmlFor="product-amount">Количество на складе *</label>
                      <input
                        id="product-amount"
                        type="number"
                        step="1"
                        min="0"
                        max="255"
                        value={form.amount}
                        onChange={(e) => handleFieldChange('amount', e.target.value)}
                      />
                      <span className="product-form-hint">Целое число от 0 до 255</span>
                    </div>
                  </div>

                  <div className="product-form-field">
                    <label htmlFor="product-discount">Действующая скидка (%)</label>
                    <input
                      id="product-discount"
                      type="number"
                      step="1"
                      min="0"
                      max="100"
                      value={form.discount}
                      onChange={(e) => handleFieldChange('discount', e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div className="product-form-actions">
                <div>
                  {isEdit && (
                    <button
                      type="button"
                      className="product-form-delete-btn"
                      onClick={() => setConfirmDeleteOpen(true)}
                    >
                      Удалить товар
                    </button>
                  )}
                </div>

                <div className="product-form-actions-right">
                  <button
                    type="button"
                    className="product-form-cancel-btn"
                    onClick={() => navigate('/products')}
                  >
                    Назад
                  </button>
                  <button type="submit" disabled={saving}>
                    {saving ? 'Сохранение...' : isEdit ? 'Сохранить изменения' : 'Добавить товар'}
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
        message={`Вы действительно хотите безвозвратно удалить товар «${form.name}» (ID: ${article})?\n\nОперацию нельзя отменить.`}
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
