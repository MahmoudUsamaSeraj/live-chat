import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { AdminPage } from './admin/AdminPage'
import './styles.css'
import { VisitorPage } from './visitor/VisitorPage'

const isAdmin = /^\/admin\/?$/.test(location.pathname)

createRoot(document.getElementById('root')!).render(<StrictMode>{isAdmin ? <AdminPage /> : <VisitorPage />}</StrictMode>)
