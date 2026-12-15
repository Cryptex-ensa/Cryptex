import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { I18nextProvider } from 'react-i18next'
import i18n from '../i18n'
import App from '../App'

function renderAt(path) {
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </I18nextProvider>
  )
}

describe('App routing', () => {
  it('affiche la page d’accueil sur /', () => {
    renderAt('/')
    expect(screen.getByText(/enfin maîtrisés/i)).toBeInTheDocument()
  })

  it('affiche la page d’inscription sur /inscription', () => {
    renderAt('/inscription')
    expect(screen.getByRole('button', { name: /créer mon compte/i })).toBeInTheDocument()
  })

  it('affiche la page de connexion sur /connexion', () => {
    renderAt('/connexion')
    expect(screen.getByRole('button', { name: /déverrouiller/i })).toBeInTheDocument()
  })
})