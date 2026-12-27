import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import {
  cleanCode, disableTwoFactor, enableTwoFactor, fetchTwoFactorStatus, setupTwoFactor, verifyTwoFactor,
} from '../../services/twoFactor'
import CodeInput from '../../components/CodeInput'

function jsonResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
  localStorage.setItem('cryptex-token', 'jwt-123')
})

describe('services/twoFactor', () => {
  it.each([
    ['fetchTwoFactorStatus', () => fetchTwoFactorStatus(), '/auth/2fa/status', 'GET', undefined],
    ['setupTwoFactor', () => setupTwoFactor(), '/auth/2fa/setup', 'POST', undefined],
    ['enableTwoFactor', () => enableTwoFactor('123456'), '/auth/2fa/enable', 'POST', { code: '123456' }],
    ['disableTwoFactor', () => disableTwoFactor('654321'), '/auth/2fa/disable', 'POST', { code: '654321' }],
    ['verifyTwoFactor', () => verifyTwoFactor('tmp', '111111'), '/auth/2fa/verify', 'POST', { jetonTemporaire: 'tmp', code: '111111' }],
  ])('%s appelle %s', async (_name, call, path, method, body) => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse(200, {}))
    await call()
    const [url, options] = globalThis.fetch.mock.calls[0]
    expect(url).toMatch(new RegExp(`${path}$`))
    expect(options.method ?? 'GET').toBe(method)
    expect(options.body ? JSON.parse(options.body) : undefined).toEqual(body)
  })

  it('cleanCode ne garde que 6 chiffres', () => {
    expect(cleanCode('123 456')).toBe('123456')
    expect(cleanCode('12a3-45678')).toBe('123456')
    expect(cleanCode('abc')).toBe('')
  })
})

describe('CodeInput', () => {
  function Harness() {
    const [value, setValue] = useState('')
    return (
      <>
        <label htmlFor="c">Code</label>
        <CodeInput id="c" value={value} onChange={setValue} />
      </>
    )
  }

  it('accepte un code collé avec espaces et refuse les lettres', async () => {
    render(<Harness />)
    const input = screen.getByLabelText('Code')
    expect(input).toHaveAttribute('inputmode', 'numeric')
    expect(input).toHaveAttribute('autocomplete', 'one-time-code')
    await userEvent.type(input, '12a 34-5678')
    expect(input).toHaveValue('123456')
  })
})
