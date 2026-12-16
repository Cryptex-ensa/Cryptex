import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import ProtectedRoute from '../../components/ProtectedRoute'

function renderAt(path) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/connexion" element={<p>Page connexion</p>} />
        <Route
          path="/projets"
          element={
            <ProtectedRoute>
              <p>Contenu protégé</p>
            </ProtectedRoute>
          }
        />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
  localStorage.clear()
})

describe('ProtectedRoute', () => {
  it("redirige vers /connexion si l'utilisateur n'est pas connecté", () => {
    renderAt('/projets')
    expect(screen.getByText('Page connexion')).toBeInTheDocument()
    expect(screen.queryByText('Contenu protégé')).not.toBeInTheDocument()
  })

  it("affiche la page si l'utilisateur a un jeton", () => {
    localStorage.setItem('cryptex-token', 'jwt')
    renderAt('/projets')
    expect(screen.getByText('Contenu protégé')).toBeInTheDocument()
  })
})
