import { useState, useEffect } from 'react'
import './ProductCard.css'
import placeholder from '../assets/picture.png'

export default function ProductCard({
  product,
  isAdmin = false,
  onEdit,
  onDeleteRequest,
}) {
  const {
    article,
    category,
    name,
    description,
    producer,
    supplier,
    price,
    unit,
    amount,
    image,
    discount,
  } = product

  const [imgFailed, setImgFailed] = useState(false)

  const imageUrl = image ? `/api/images/${image}` : null
  const src = !imageUrl || imgFailed ? placeholder : imageUrl

  useEffect(() => {
    setImgFailed(false)
  }, [imageUrl])

  const handleError = (e) => {
    if (e.currentTarget.src === new URL(placeholder, window.location.href).href) {
      e.currentTarget.onerror = null
      return
    }
    setImgFailed(true)
  }

  const numericPrice = Number(price)
  const numericDiscount = Number(discount)
  const numericAmount = Number(amount)

  const isOutOfStock = numericAmount === 0
  const isBigDiscount = numericDiscount > 15
  const hasDiscount = numericDiscount > 0
  const finalPrice = hasDiscount
    ? (numericPrice * (1 - numericDiscount / 100)).toFixed(2)
    : numericPrice.toFixed(2)

  let cardClassName = 'product-card'
  if (isAdmin) {
    cardClassName += ' product-card-editable'
  }
  if (isOutOfStock) {
    cardClassName += ' product-card-out-of-stock'
  } else if (isBigDiscount) {
    cardClassName += ' product-card-big-discount'
  }

  const handleCardClick = () => {
    if (isAdmin && onEdit) {
      onEdit(article)
    }
  }

  return (
    <article
      className={cardClassName}
      onClick={handleCardClick}
      title={isAdmin ? 'Нажмите, чтобы редактировать товар' : undefined}
    >
      <div className="product-card-photo">
        <img
          src={src}
          alt={name || 'Фото товара'}
          className="product-card-image"
          onError={handleError}
        />
      </div>

      <div className="product-card-info">
        <p className="product-card-title">
          {category} | {name}
        </p>
        <p>Описание товара: {description}</p>
        <p>Производитель: {producer}</p>
        <p>Поставщик: {supplier}</p>
        {hasDiscount ? (
          <p>
            Цена:{' '}
            <span className="product-price-old">{numericPrice.toFixed(2)} руб.</span>
            <span className="product-price-final">{finalPrice} руб.</span>
          </p>
        ) : (
          <p>Цена: {numericPrice.toFixed(2)} руб.</p>
        )}
        <p>Единица измерения: {unit}</p>
        <p>Количество на складе: {numericAmount}</p>

        {isAdmin && (
          <div className="product-card-admin-actions">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onEdit?.(article)
              }}
            >
              Редактировать
            </button>
            <button
              type="button"
              className="product-card-delete-btn"
              onClick={(e) => {
                e.stopPropagation()
                onDeleteRequest?.(product)
              }}
            >
              Удалить
            </button>
          </div>
        )}
      </div>

      <div className="product-card-discount">
        <p>Действующая скидка</p>
        <p className="product-card-discount-value">{numericDiscount}%</p>
      </div>
    </article>
  )
}
