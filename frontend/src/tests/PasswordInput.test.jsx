import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PasswordInput from '../components/PasswordInput'

describe('PasswordInput', () => {
  it('masque le mot de passe par défaut', () => {
    render(<PasswordInput id="pwd" name="pwd" value="secret123" onChange={() => {}} />)
    expect(screen.getByDisplayValue('secret123')).toHaveAttribute('type', 'password')
  })

  it('affiche le mot de passe en clair après clic sur l’œil', async () => {
    render(<PasswordInput id="pwd" name="pwd" value="secret123" onChange={() => {}} />)
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: /afficher le mot de passe/i }))

    expect(screen.getByDisplayValue('secret123')).toHaveAttribute('type', 'text')
  })

  it('re-masque le mot de passe après un second clic', async () => {
    render(<PasswordInput id="pwd" name="pwd" value="secret123" onChange={() => {}} />)
    const user = userEvent.setup()

    const toggle = screen.getByRole('button', { name: /afficher le mot de passe/i })
    await user.click(toggle)
    await user.click(screen.getByRole('button', { name: /masquer le mot de passe/i }))

    expect(screen.getByDisplayValue('secret123')).toHaveAttribute('type', 'password')
  })
})