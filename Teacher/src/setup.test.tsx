import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'

it('renders a component in the test environment', () => {
  render(<p>Test environment ready</p>)

  expect(screen.getByText('Test environment ready')).toBeTruthy()
})
