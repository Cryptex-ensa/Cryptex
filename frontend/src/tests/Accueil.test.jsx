import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { I18nextProvider } from 'react-i18next'
import i18n from '../i18n'
import Accueil from '../pages/Accueil'

function renderAccueil() {
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter>
        <Accueil />
      </MemoryRouter>
    </I18nextProvider>
  )
}

describe('Accueil', () => {
  it('affiche le titre principal', () => {
    renderAccueil()
    expect(screen.getByText(/vos secrets,/i)).toBeInTheDocument()
    expect(screen.getByText(/enfin maîtrisés/i)).toBeInTheDocument()
  })

  it('affiche les boutons d’action avec les bons liens', () => {
    renderAccueil()
    const createAccount = screen.getByRole('link', { name: /créer un compte/i })
    expect(createAccount).toHaveAttribute('href', '/inscription')
    expect(screen.getAllByRole('link', { name: /se connecter/i }).length).toBeGreaterThan(0)
  })

  it('affiche le bandeau défilant avec du contenu sur l’appli', () => {
    renderAccueil()
    // les items sont dupliqués pour la boucle infinie du marquee
    expect(screen.getAllByText(/historique complet des accès/i).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/chiffrement aes-256-gcm/i).length).toBeGreaterThan(0)
  })
})