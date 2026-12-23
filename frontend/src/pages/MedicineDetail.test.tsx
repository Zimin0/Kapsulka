import { screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { expect, it } from 'vitest'
import { server } from '../test/server'
import { medicine, renderApp } from '../test/utils'

it('Осталось, схема без повтора и личная заметка', async () => {
  const m = { ...medicine({ notes: 'Общее', personal_note: 'Моё', place_x: 0.2, place_y: 0.2, place_r: 0.1 }), packages: [] }
  const path = '/api/families/7/medicines/1'
  let body: unknown
  server.use(
    http.get(path, () => HttpResponse.json(m)),
    http.get('/api/families/7/intakes', () => HttpResponse.json([])),
    http.get('/api/families/7/shelf-plan', () => HttpResponse.json({ shelves: [{ id: 'a', name: 'Кухня', x: 0, y: 0, w: 1, h: 1 }] })),
    http.put(path + '/mark', async ({ request }) => {
      body = await request.json()
      return HttpResponse.json({ ...m, personal_note: 'Помогает' })
    }),
  )
  const { user } = renderApp('/medicines/1')
  expect(await screen.findByText('Осталось')).toBeVisible()
  expect(screen.getByText(/Годен до 31 мая 2027/)).toBeVisible()
  expect(await screen.findAllByText('Кухня')).toHaveLength(1)
  await user.click(screen.getByRole('button', { name: 'Моя заметка' }))
  const field = screen.getByRole('textbox', { name: 'Моя заметка' })
  expect(field).toHaveValue('Моё')
  await user.clear(field)
  await user.type(field, 'Помогает')
  await user.click(screen.getByRole('button', { name: 'Сохранить' }))
  await waitFor(() => expect(body).toEqual({ personal_note: 'Помогает' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(screen.queryByText('Помогает')).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Моя заметка' }))
  expect(screen.getByRole('textbox', { name: 'Моя заметка' })).toHaveValue('Помогает')
  expect(screen.getByText('Общее')).toBeVisible()
})
