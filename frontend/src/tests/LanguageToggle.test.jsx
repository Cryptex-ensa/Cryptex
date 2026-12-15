import { describe, it, expect, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { I18nextProvider } from 'react-i18next'
import i18n from '../i18n'
import LanguageToggle from '../components/LanguageToggle'

function renderToggle() {
  return render(
    <I18nextProvider i18n={i18n}>
      <LanguageToggle />
    </I18nextProvider>
  )
}

afterEach(async () => {
  await i18n.changeLanguage('fr')
  localStorage.clear()
})

describe('LanguageToggle', () => {
  it('affiche "FR" quand la langue active est le français', async () => {
    await i18n.changeLanguage('fr')
    renderToggle()
    expect(screen.getByRole('button')).toHaveTextContent('FR')
  })

  it('passe en anglais au clic et affiche "EN"', async () => {
    await i18n.changeLanguage('fr')
    renderToggle()
    const user = userEvent.setup()

    await user.click(screen.getByRole('button'))

    expect(i18n.language).toBe('en')
    expect(await screen.findByText('EN')).toBeInTheDocument()
  })

  it('repasse en français si on clique une seconde fois', async () => {
    await i18n.changeLanguage('fr')
    renderToggle()
    const user = userEvent.setup()

    await user.click(screen.getByRole('button'))
    await user.click(screen.getByRole('button'))

    expect(i18n.language).toBe('fr')
  })

  it('persiste la langue choisie en localStorage', async () => {
    await i18n.changeLanguage('fr')
    renderToggle()
    const user = userEvent.setup()

    await user.click(screen.getByRole('button'))

    expect(localStorage.getItem('cryptex-lang')).toBe('en')
  })
})