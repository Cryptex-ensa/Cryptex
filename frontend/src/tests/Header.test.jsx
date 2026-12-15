import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import Header from '../components/Header'

const mockNavigate = vi.fn()
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return { ...actual, useNavigate: () => mockNavigate }
})

describe('Header', () => {
  afterEach(() => {
    localStorage.clear()
    mockNavigate.mockClear()
  })

  it('affiche Connexion/Inscription si aucun token', () => {
    render(<MemoryRouter><Header /></MemoryRouter>)
    expect(screen.getByText(/se connecter|log in/i)).toBeInTheDocument()
    expect(screen.getByText(/s'inscrire|sign up/i)).toBeInTheDocument()
  })

  it('affiche Se déconnecter si un token est présent', () => {
    localStorage.setItem('cryptex-token', 'fake-jwt')
    render(<MemoryRouter><Header /></MemoryRouter>)
    expect(screen.getByRole('button', { name: /se déconnecter|log out/i })).toBeInTheDocument()
  })

  it('supprime le token et redirige vers /connexion au clic', () => {
    localStorage.setItem('cryptex-token', 'fake-jwt')
    render(<MemoryRouter><Header /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: /se déconnecter|log out/i }))
    expect(localStorage.getItem('cryptex-token')).toBeNull()
    expect(mockNavigate).toHaveBeenCalledWith('/connexion')
  })
})