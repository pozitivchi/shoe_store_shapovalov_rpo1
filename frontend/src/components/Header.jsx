import { useNavigate } from 'react-router-dom'
import logo from '../assets/Icon.png'
import './Header.css'

export default function Header({ title, showBack = false, onBack }) {
  const navigate = useNavigate()
  const fullName = localStorage.getItem('fullName') || 'Гость'
  const role = localStorage.getItem('role') || 'Гость'

  const handleLogout = () => {
    localStorage.removeItem('token')
    localStorage.removeItem('role')
    localStorage.removeItem('roleId')
    localStorage.removeItem('fullName')
    localStorage.removeItem('product_editor_lock')
    navigate('/login')
  }

  const handleBack = () => {
    if (onBack) {
      onBack()
      return
    }
    navigate(-1)
  }

  return (
    <header className="app-header">
      <div className="app-header-brand">
        {showBack && (
          <button type="button" className="app-header-back" onClick={handleBack}>
            ← Назад
          </button>
        )}
        <img
          src={logo}
          alt="Логотип компании"
          className="app-header-logo"
          onError={(e) => {
            e.currentTarget.style.display = 'none'
          }}
        />
        <h1 className="app-header-title">{title}</h1>
      </div>

      <div className="app-header-user">
        <div className="app-header-user-info">
          <span className="app-header-fullname">{fullName}</span>
          <span className="app-header-role">Роль: {role}</span>
        </div>
        <button type="button" className="app-header-logout" onClick={handleLogout}>
          Выйти
        </button>
      </div>
    </header>
  )
}
