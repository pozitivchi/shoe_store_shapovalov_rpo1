import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import Login from './pages/Login'
import Products from './pages/Products'
import ProductForm from './pages/ProductForm'
import Orders from './pages/Orders'
import OrderForm from './pages/OrderForm'

function AccessRoute({ children }) {
  const token = localStorage.getItem('token')
  const role = localStorage.getItem('role')
  const hasSession = Boolean(token) || role === 'Гость'
  return hasSession ? children : <Navigate to="/login" replace />
}

function ManagerOrAdminRoute({ children }) {
  const token = localStorage.getItem('token')
  const role = (localStorage.getItem('role') || '').toLowerCase()
  const isAllowed =
    Boolean(token) &&
    (role.includes('админ') ||
      role.includes('admin') ||
      role.includes('менедж') ||
      role.includes('manager'))
  return isAllowed ? children : <Navigate to="/products" replace />
}

function AdminRoute({ children }) {
  const token = localStorage.getItem('token')
  const role = (localStorage.getItem('role') || '').toLowerCase()
  const isAdmin = Boolean(token) && (role.includes('админ') || role.includes('admin'))
  return isAdmin ? children : <Navigate to="/products" replace />
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route
          path="/products"
          element={
            <AccessRoute>
              <Products />
            </AccessRoute>
          }
        />
        <Route
          path="/products/new"
          element={
            <AdminRoute>
              <ProductForm mode="create" />
            </AdminRoute>
          }
        />
        <Route
          path="/products/:article/edit"
          element={
            <AdminRoute>
              <ProductForm mode="edit" />
            </AdminRoute>
          }
        />
        <Route
          path="/orders"
          element={
            <ManagerOrAdminRoute>
              <Orders />
            </ManagerOrAdminRoute>
          }
        />
        <Route
          path="/orders/new"
          element={
            <AdminRoute>
              <OrderForm mode="create" />
            </AdminRoute>
          }
        />
        <Route
          path="/orders/:orderNumber/edit"
          element={
            <AdminRoute>
              <OrderForm mode="edit" />
            </AdminRoute>
          }
        />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
