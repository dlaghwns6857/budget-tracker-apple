import React from 'react'
import ReactDOM from 'react-dom/client'
import BudgetTracker from './BudgetTracker.jsx'
import AuthGate from './components/AuthGate.jsx'
import './styles/layout.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AuthGate>
      <BudgetTracker />
    </AuthGate>
  </React.StrictMode>,
)
