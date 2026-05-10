/**
 * Lippid App root
 * WelcomeModal is shown on every page visit (no persistence).
 */
import React, { useState } from 'react'
import Home         from './pages/Home.jsx'
import WelcomeModal from './components/WelcomeModal.jsx'
import './styles/global.css'

export default function App() {
  const [showWelcome, setShowWelcome] = useState(true)

  return (
    <>
      <Home />
      {showWelcome && (
        <WelcomeModal
          onClose={() => setShowWelcome(false)}
          onStart={() => setShowWelcome(false)}
        />
      )}
    </>
  )
}
