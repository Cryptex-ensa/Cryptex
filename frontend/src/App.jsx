import { Routes, Route } from 'react-router-dom'
import Accueil from './pages/Accueil'
import Inscription from './pages/Inscription'
import Connexion from './pages/Connexion'
import Projets from './pages/Projets'
import ProjetDetail from './pages/ProjetDetail'
import ProjetMembres from './pages/ProjetMembres'
import Securite from './pages/Securite'
import ProjetJournal from './pages/ProjetJournal'
import ProtectedRoute from './components/ProtectedRoute'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Accueil />} />
      <Route path="/inscription" element={<Inscription />} />
      <Route path="/connexion" element={<Connexion />} />
      <Route
        path="/projets"
        element={
          <ProtectedRoute>
            <Projets />
          </ProtectedRoute>
        }
      />
      <Route
        path="/projets/:id"
        element={
          <ProtectedRoute>
            <ProjetDetail />
          </ProtectedRoute>
        }
      />
      <Route
        path="/securite"
        element={
          <ProtectedRoute>
            <Securite />
          </ProtectedRoute>
        }
      />
      <Route
        path="/projets/:id/membres"
        element={
          <ProtectedRoute>
            <ProjetMembres />
          </ProtectedRoute>
        }
      />
      <Route
        path="/projets/:id/journal"
        element={
          <ProtectedRoute>
            <ProjetJournal />
          </ProtectedRoute>
        }
      />
    </Routes>
  )
}
