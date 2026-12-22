import { screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { expect, it } from 'vitest'
import { server } from '../test/server'
import { medicine, renderApp } from '../test/utils'

it('плитки на главной ведут в аптечку с нужным фильтром', async () => {
  server.use(
    http.get('/api/families/7/overview', () => HttpResponse.json({
      total_medicines: 3, total_packages: 4, expired: [medicine({ id: 2, name: 'Аспирин' })], expiring: [], low: [],
      favorites: [], helps_me: [], expiring_soon_days: 30,
    })),
    http.get('/api/families/7/categories', () => HttpResponse.json([])),
    http.get('/api/families/7/medicines', () => HttpResponse.json([])),
  )
  const { user } = renderApp('/')
  const tile = await screen.findByRole('link', { name: /Лекарств\s*3/ })
  expect(tile).toHaveAttribute('href', '/medicines')
  expect(screen.getByRole('link', { name: /Упаковок\s*4/ })).toHaveAttribute('href', '/medicines')
  expect(screen.getByRole('link', { name: /Скоро истекают/ })).toHaveAttribute('href', '/medicines?filter=attention')
  expect(screen.getByRole('link', { name: /Просрочено\s*1/ })).toHaveAttribute('href', '/medicines?filter=expired')

  await user.click(tile)
  expect(await screen.findByRole('heading', { name: 'Аптечка' })).toBeInTheDocument()
  expect(screen.getByTestId('location').textContent).toBe('/medicines')
})

it('правка остатка не отмечает приём', async () => {
  const m = medicine()
  const path = '/api/families/7/medicines/1'
  const patches: unknown[] = []
  let consumed = 0
  server.use(
    http.get('/api/families/7/overview', () => HttpResponse.json({
      total_medicines: 1, total_packages: 1, expired: [], expiring: [], low: [], favorites: [m], helps_me: [],
    })),
    http.get(path, () => HttpResponse.json({ ...m, packages: [{ id: 42, quantity: 12, expired: false }] })),
    http.post(path + '/consume', () => { consumed++; return HttpResponse.json(m) }),
    http.patch(path + '/packages/42', async ({ request }) => {
      patches.push(await request.json())
      return HttpResponse.json(m)
    }),
  )
  const { user } = renderApp('/')
  await user.click(await screen.findByRole('button', { name: /Исправить остаток/ }))
  const field = await screen.findByRole('spinbutton')
  await user.clear(field)
  await user.type(field, '7')
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(await screen.findByText('Остаток обновлён')).toBeVisible()
  expect(patches).toEqual([{ quantity: 7 }])
  expect(consumed).toBe(0)
  expect(screen.getByTestId('location')).toHaveTextContent('/')
})
