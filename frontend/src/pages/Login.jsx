import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import axios from 'axios'
import logo from '../assets/Icon.png'
import MessageModal from '../components/MessageModal'
import './Login.css'

export default function Login() {
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [modal, setModal] = useState({ open: false, type: 'error', title: '', message: '' })
  const navigate = useNavigate()

  useEffect(() => {
    document.title = 'Авторизация — ООО «Обувь»'
  }, [])

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!login.trim() || !password.trim()) {
      setModal({
        open: true,
        type: 'warning',
        title: 'Не заполнены поля',
        message: 'Введите логин и пароль, затем нажмите кнопку «Войти».',
      })
      return
    }

    try {
      const res = await axios.post('/api/auth', { login: login.trim(), password })
      localStorage.setItem('token', res.data.token)
      localStorage.setItem('role', res.data.role)
      localStorage.setItem('roleId', String(res.data.role_id))
      localStorage.setItem('fullName', res.data.full_name)
      navigate('/products')
    } catch (err) {
      const detail =
        err.response?.data?.detail ||
        'Не удалось связаться с сервером. Убедитесь, что бэкенд запущен, и повторите попытку.'
      setModal({
        open: true,
        type: 'error',
        title: 'Ошибка авторизации',
        message: detail,
      })
    }
  }

  const handleGuestLogin = () => {
    localStorage.removeItem('token')
    localStorage.setItem('role', 'Гость')
    localStorage.setItem('roleId', '0')
    localStorage.setItem('fullName', 'Гость')
    navigate('/products')
  }

  return (
    <main className="login-page">
      <div className="login-card">
        <div className="login-card-header">
          <img
            src={logo}
            alt="Логотип ООО «Обувь»"
            className="login-logo"
            onError={(e) => {
              e.currentTarget.style.display = 'none'
            }}
          />
          <h2>Авторизация</h2>
        </div>

        <form className="login-form" onSubmit={handleSubmit}>
          <label className="login-field">
            <span>Логин</span>
            <input
              type="text"
              placeholder="Введите логин"
              value={login}
              onChange={(e) => setLogin(e.target.value)}
            />
          </label>

          <label className="login-field">
            <span>Пароль</span>
            <input
              type="password"
              placeholder="Введите пароль"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>

          <div className="login-actions">
            <button type="submit" className="login-submit-btn">
              Войти
            </button>
            <button
              type="button"
              className="login-guest-btn"
              onClick={handleGuestLogin}
            >
              Войти как гость
            </button>
          </div>
        </form>
      </div>

      <MessageModal
        open={modal.open}
        type={modal.type}
        title={modal.title}
        message={modal.message}
        onClose={() => setModal((prev) => ({ ...prev, open: false }))}
      />
    </main>
  )
}
