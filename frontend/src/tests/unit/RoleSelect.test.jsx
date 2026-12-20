import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '../../i18n'
import RoleSelect from '../../components/RoleSelect'
import QuitterAdminModal from '../../components/QuitterAdminModal'

const member = { id: 'u2', nom: 'Salma', email: 'salma@test.loc', role: 'DEVELOPPEUR' }

function renderSelect(props = {}) {
  const onChange = vi.fn()
  render(<RoleSelect member={member} saving={false} disabled={false} lastAdmin={false} onChange={onChange} {...props} />)
  return onChange
}

beforeEach(async () => {
  await i18n.changeLanguage('fr')
})

describe('RoleSelect', () => {
  it('affiche le rôle actuel et propose les trois rôles', () => {
    renderSelect()
    expect(screen.getByRole('combobox', { name: 'Rôle de Salma' })).toHaveValue('DEVELOPPEUR')
    expect(screen.getAllByRole('option').map((o) => o.value)).toEqual(['ADMIN', 'DEVELOPPEUR', 'LECTEUR'])
  })

  it('transmet le rôle choisi', async () => {
    const onChange = renderSelect()
    await userEvent.selectOptions(screen.getByRole('combobox'), 'LECTEUR')
    expect(onChange).toHaveBeenCalledWith('LECTEUR')
  })

  it('est verrouillé, avec une explication, pour le dernier ADMIN', () => {
    renderSelect({ member: { ...member, role: 'ADMIN' }, lastAdmin: true })
    const select = screen.getByRole('combobox')
    expect(select).toBeDisabled()
    expect(select).toHaveAccessibleDescription(/au moins un Admin/i)
  })

  it("est désactivé et l'indique pendant l'enregistrement", () => {
    renderSelect({ saving: true, disabled: true })
    expect(screen.getByRole('combobox')).toBeDisabled()
    expect(screen.getByText(/enregistrement/i)).toBeInTheDocument()
  })
})

describe('QuitterAdminModal', () => {
  it('explique la conséquence, avec Annuler sélectionné par défaut', async () => {
    const onClose = vi.fn()
    const onConfirm = vi.fn()
    render(<QuitterAdminModal role="LECTEUR" busy={false} onClose={onClose} onConfirm={onConfirm} />)

    expect(screen.getByRole('alertdialog', { name: /abandonner votre rôle/i })).toHaveTextContent(/LECTEUR/)
    expect(screen.getByRole('button', { name: 'Annuler' })).toHaveFocus()

    await userEvent.click(screen.getByRole('button', { name: 'Changer mon rôle' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(onClose).not.toHaveBeenCalled()
  })
})
