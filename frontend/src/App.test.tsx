import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { App } from './App.tsx'
import { mockApi, page, task } from './test/mockApi.ts'

const LIST = 'GET /api/tasks'
const lastUrl = (urls: string[]) => urls[urls.length - 1]

async function renderApp(routes: Parameters<typeof mockApi>[0]) {
  const api = mockApi(routes)
  render(<App />)
  return api
}

describe('listing', () => {
  it('shows each task with its priority and due date', async () => {
    await renderApp({
      [LIST]: () => ({ body: page([task(1, 'Pay rent', { priority: 'high', due_date: '2099-01-31' }), task(2, 'Read', { done: true })]) }),
    })
    expect(await screen.findByText('Pay rent')).toBeTruthy()
    expect(screen.getByText('high')).toBeTruthy()
    expect(within(screen.getByRole('list')).getByText(/^Due /)).toBeTruthy()
    expect((screen.getByRole('checkbox', { name: 'Read' }) as HTMLInputElement).checked).toBe(true)
    expect((screen.getByRole('checkbox', { name: 'Pay rent' }) as HTMLInputElement).checked).toBe(false)
  })

  it('marks open tasks past their due date as overdue, but not finished ones', async () => {
    await renderApp({
      [LIST]: () => ({ body: page([task(1, 'Late', { due_date: '2000-01-01' }), task(2, 'Late but done', { due_date: '2000-01-01', done: true })]) }),
    })
    await screen.findByText('Late')
    const list = within(screen.getByRole('list'))
    expect(list.getAllByText(/Overdue:/)).toHaveLength(1)
    expect(list.getAllByText(/Due /)).toHaveLength(1)
  })

  it('says so when nothing matches, and hides the pager', async () => {
    await renderApp({ [LIST]: () => ({ body: page([]) }) })
    expect(await screen.findByText('No tasks match.')).toBeTruthy()
    expect(screen.queryByRole('navigation', { name: 'Pages' })).toBeNull()
  })

  it('shows the error when the list cannot be loaded', async () => {
    await renderApp({ [LIST]: () => ({ status: 500, body: {} }) })
    expect((await screen.findByRole('alert')).textContent).toBe('Request failed (500)')
  })

  it('clears an earlier error after a successful load', async () => {
    let fail = true
    await renderApp({
      [LIST]: () => (fail ? { status: 500, body: {} } : { body: page([task(1, 'ok')]) }),
      'PATCH /api/tasks/1': () => ({ body: task(1, 'ok', { done: true }) }),
    })
    await screen.findByRole('alert')
    fail = false
    await userEvent.type(screen.getByLabelText('Search tasks'), 'x')
    await screen.findByText('ok')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('ignores a slow answer that was overtaken by a newer request', async () => {
    let releaseFirst: (reply: { body: unknown }) => void = () => {}
    let calls = 0
    await renderApp({
      [LIST]: () => (++calls === 1 ? new Promise((resolve) => (releaseFirst = resolve)) : { body: page([task(2, 'fresh')]) }),
    })
    await userEvent.click(screen.getByRole('button', { name: 'Open' }))
    await screen.findByText('fresh')
    await act(async () => releaseFirst({ body: page([task(1, 'stale')]) }))
    expect(screen.queryByText('stale')).toBeNull()
    expect(screen.getByText('fresh')).toBeTruthy()
  })

  it('ignores a failure from a request that was overtaken', async () => {
    let rejectFirst: (reply: { status: number; body: unknown }) => void = () => {}
    let calls = 0
    await renderApp({
      [LIST]: () => (++calls === 1 ? new Promise((resolve) => (rejectFirst = resolve)) : { body: page([task(2, 'fresh')]) }),
    })
    await userEvent.click(screen.getByRole('button', { name: 'Done' }))
    await screen.findByText('fresh')
    await act(async () => rejectFirst({ status: 500, body: {} }))
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('creating', () => {
  it('sends the title, priority and due date, reloads the list and clears the form', async () => {
    const created: unknown[] = []
    const { calls } = await renderApp({
      [LIST]: () => ({ body: page(created.length ? [task(1, 'Buy milk', { priority: 'high', due_date: '2099-02-01' })] : []) }),
      'POST /api/tasks': (body) => {
        created.push(body)
        return { status: 201, body: task(1, 'Buy milk') }
      },
    })
    await screen.findByText('No tasks match.')
    await userEvent.type(screen.getByLabelText('New task'), '  Buy milk ')
    await userEvent.selectOptions(screen.getByLabelText('Priority'), 'high')
    fireEvent.change(screen.getByLabelText('Due date'), { target: { value: '2099-02-01' } })
    await userEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(await screen.findByText('Buy milk')).toBeTruthy()
    expect(created).toEqual([{ title: 'Buy milk', priority: 'high', due_date: '2099-02-01' }])
    expect((screen.getByLabelText('New task') as HTMLInputElement).value).toBe('')
    expect((screen.getByLabelText('Due date') as HTMLInputElement).value).toBe('')
    expect(calls.filter((c) => c.key === LIST)).toHaveLength(2)
  })

  it('keeps what was typed and shows the message when the server refuses', async () => {
    await renderApp({
      [LIST]: () => ({ body: page([]) }),
      'POST /api/tasks': () => ({ status: 422, body: { detail: 'title: too long' } }),
    })
    await screen.findByText('No tasks match.')
    await userEvent.type(screen.getByLabelText('New task'), 'Something')
    await userEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect((await screen.findByRole('alert')).textContent).toBe('title: too long')
    expect((screen.getByLabelText('New task') as HTMLInputElement).value).toBe('Something')
    expect((screen.getByRole('button', { name: 'Add' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('does not send blank titles and ignores a second submit while one is running', async () => {
    let release: (reply: { status: number; body: unknown }) => void = () => {}
    const { calls } = await renderApp({
      [LIST]: () => ({ body: page([]) }),
      'POST /api/tasks': () => new Promise((resolve) => (release = resolve)),
    })
    await screen.findByText('No tasks match.')
    const form = screen.getByLabelText('New task').closest('form')!
    fireEvent.submit(form)
    expect(calls.filter((c) => c.key === 'POST /api/tasks')).toHaveLength(0)
    await userEvent.type(screen.getByLabelText('New task'), 'One')
    fireEvent.submit(form)
    fireEvent.submit(form)
    expect(await screen.findByRole('button', { name: 'Adding...' })).toBeTruthy()
    expect(calls.filter((c) => c.key === 'POST /api/tasks')).toHaveLength(1)
    await act(async () => release({ status: 201, body: task(1, 'One') }))
    await screen.findByRole('button', { name: 'Add' })
  })

  it('disables Add until there is a title', async () => {
    await renderApp({ [LIST]: () => ({ body: page([]) }) })
    await screen.findByText('No tasks match.')
    expect((screen.getByRole('button', { name: 'Add' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('toggling and deleting', () => {
  it('toggling sends only the done flag and reloads', async () => {
    const { calls } = await renderApp({
      [LIST]: () => ({ body: page([task(1, 'Walk')]) }),
      'PATCH /api/tasks/1': () => ({ body: task(1, 'Walk', { done: true }) }),
    })
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Walk' }))
    await waitFor(() => expect(calls.filter((c) => c.key === LIST)).toHaveLength(2))
    expect(calls.find((c) => c.key === 'PATCH /api/tasks/1')?.body).toEqual({ done: true })
  })

  it('shows the message if toggling fails', async () => {
    await renderApp({
      [LIST]: () => ({ body: page([task(1, 'Walk')]) }),
      'PATCH /api/tasks/1': () => ({ status: 404, body: { detail: 'Task 1 not found' } }),
    })
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Walk' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Task 1 not found')
  })

  it('deleting removes the task and reloads', async () => {
    let gone = false
    const { calls } = await renderApp({
      [LIST]: () => ({ body: page(gone ? [] : [task(1, 'Walk')]) }),
      'DELETE /api/tasks/1': () => {
        gone = true
        return { status: 204, body: null }
      },
    })
    await userEvent.click(await screen.findByRole('button', { name: 'Delete "Walk"' }))
    await screen.findByText('No tasks match.')
    expect(calls.some((c) => c.key === 'DELETE /api/tasks/1')).toBe(true)
  })

  it('shows the message if deleting fails', async () => {
    await renderApp({
      [LIST]: () => ({ body: page([task(1, 'Walk')]) }),
      'DELETE /api/tasks/1': () => ({ status: 500, body: {} }),
    })
    await userEvent.click(await screen.findByRole('button', { name: 'Delete "Walk"' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Request failed (500)')
    expect(screen.getByText('Walk')).toBeTruthy()
  })
})

describe('renaming', () => {
  const routes = (patch: Parameters<typeof mockApi>[0][string] = () => ({ body: task(1, 'New name') })) => ({
    [LIST]: () => ({ body: page([task(1, 'Old name')]) }),
    'PATCH /api/tasks/1': patch,
  })

  async function startEditing() {
    const api = await renderApp(routes())
    await userEvent.click(await screen.findByRole('button', { name: 'Rename "Old name"' }))
    return { ...api, input: screen.getByRole('textbox', { name: 'Edit "Old name"' }) as HTMLInputElement }
  }

  it('Enter saves only the title', async () => {
    const { calls, input } = await startEditing()
    await userEvent.clear(input)
    await userEvent.type(input, '  New name {Enter}')
    await waitFor(() => expect(screen.queryByRole('textbox', { name: /Edit/ })).toBeNull())
    expect(calls.find((c) => c.key === 'PATCH /api/tasks/1')?.body).toEqual({ title: 'New name' })
  })

  it('the Save button saves too', async () => {
    const { calls, input } = await startEditing()
    await userEvent.clear(input)
    await userEvent.type(input, 'New name')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(calls.some((c) => c.key === 'PATCH /api/tasks/1')).toBe(true))
  })

  it('Escape and Cancel leave the title alone', async () => {
    const { calls, input } = await startEditing()
    await userEvent.type(input, 'xyz{Escape}')
    expect(screen.queryByRole('textbox', { name: /Edit/ })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Rename "Old name"' }))
    const again = screen.getByRole('textbox', { name: 'Edit "Old name"' }) as HTMLInputElement
    expect(again.value).toBe('Old name')
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('textbox', { name: /Edit/ })).toBeNull()
    expect(calls.some((c) => c.key === 'PATCH /api/tasks/1')).toBe(false)
  })

  it('a blank or unchanged title is not sent', async () => {
    const { calls, input } = await startEditing()
    await userEvent.type(input, '{Enter}')
    expect(screen.queryByRole('textbox', { name: /Edit/ })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Rename "Old name"' }))
    await userEvent.clear(screen.getByRole('textbox', { name: /Edit/ }))
    await userEvent.type(screen.getByRole('textbox', { name: /Edit/ }), '   {Enter}')
    expect(screen.queryByRole('textbox', { name: /Edit/ })).toBeNull()
    expect(calls.some((c) => c.key === 'PATCH /api/tasks/1')).toBe(false)
  })

  it('other keys do nothing special', async () => {
    const { input } = await startEditing()
    await userEvent.type(input, 'a')
    expect(screen.getByRole('textbox', { name: /Edit/ })).toBeTruthy()
  })

  it('stays in edit mode with the message when the server refuses', async () => {
    await renderApp(routes(() => ({ status: 422, body: { detail: 'title: too long' } })))
    await userEvent.click(await screen.findByRole('button', { name: 'Rename "Old name"' }))
    const input = screen.getByRole('textbox', { name: /Edit/ })
    await userEvent.type(input, ' more{Enter}')
    expect((await screen.findByRole('alert')).textContent).toBe('title: too long')
    expect((screen.getByRole('textbox', { name: /Edit/ }) as HTMLInputElement).value).toBe('Old name more')
  })
})

describe('filters, search and sorting', () => {
  const routes = () => ({ [LIST]: () => ({ body: page([task(1, 'a')]) }) })

  it('status buttons filter on the server and show which one is on', async () => {
    const { urls } = await renderApp(routes())
    await screen.findByText('a')
    const group = screen.getByRole('group', { name: 'Status' })
    expect(within(group).getByRole('button', { name: 'All' }).getAttribute('aria-pressed')).toBe('true')
    await userEvent.click(within(group).getByRole('button', { name: 'Done' }))
    await waitFor(() => expect(lastUrl(urls(LIST))).toContain('status=done'))
    expect(within(group).getByRole('button', { name: 'Done' }).getAttribute('aria-pressed')).toBe('true')
    await userEvent.click(within(group).getByRole('button', { name: 'Open' }))
    await waitFor(() => expect(lastUrl(urls(LIST))).toContain('status=open'))
    await userEvent.click(within(group).getByRole('button', { name: 'All' }))
    await waitFor(() => expect(lastUrl(urls(LIST))).not.toContain('status='))
  })

  it('priority filter and sort choices go to the server', async () => {
    const { urls } = await renderApp(routes())
    await screen.findByText('a')
    await userEvent.selectOptions(screen.getByLabelText('Filter by priority'), 'high')
    await waitFor(() => expect(lastUrl(urls(LIST))).toContain('priority=high'))
    await userEvent.selectOptions(screen.getByLabelText('Filter by priority'), '')
    await waitFor(() => expect(lastUrl(urls(LIST))).not.toContain('priority='))
    await userEvent.selectOptions(screen.getByLabelText('Sort by'), 'due')
    await waitFor(() => expect(lastUrl(urls(LIST))).toContain('sort=due&order=asc'))
  })

  it('search waits for typing to pause, then asks the server', async () => {
    const { urls } = await renderApp(routes())
    await screen.findByText('a')
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    fireEvent.change(screen.getByLabelText('Search tasks'), { target: { value: 'mi' } })
    fireEvent.change(screen.getByLabelText('Search tasks'), { target: { value: 'milk' } })
    expect(urls(LIST)).toHaveLength(1)
    await act(async () => void vi.advanceTimersByTime(300))
    vi.useRealTimers()
    await waitFor(() => expect(urls(LIST)).toHaveLength(2))
    expect(lastUrl(urls(LIST))).toContain('q=milk')
  })

  it('changing a filter goes back to the first page', async () => {
    const { urls } = await renderApp({ [LIST]: () => ({ body: page([task(1, 'a')], 25) }) })
    await userEvent.click(await screen.findByRole('button', { name: 'Next' }))
    await waitFor(() => expect(lastUrl(urls(LIST))).toContain('offset=10'))
    await userEvent.click(screen.getByRole('button', { name: 'Open' }))
    await waitFor(() => expect(lastUrl(urls(LIST))).toContain('offset=0'))
  })

  it('typing in search also goes back to the first page', async () => {
    const { urls } = await renderApp({ [LIST]: () => ({ body: page([task(1, 'a')], 25) }) })
    await userEvent.click(await screen.findByRole('button', { name: 'Next' }))
    await waitFor(() => expect(lastUrl(urls(LIST))).toContain('offset=10'))
    await userEvent.type(screen.getByLabelText('Search tasks'), 'z')
    await waitFor(() => expect(lastUrl(urls(LIST))).toContain('offset=0'))
  })
})

describe('paging', () => {
  it('shows the range and moves between pages', async () => {
    const { urls } = await renderApp({ [LIST]: () => ({ body: page([task(1, 'a')], 25) }) })
    const pager = await screen.findByRole('navigation', { name: 'Pages' })
    expect(pager.textContent).toContain('1–10 of 25')
    expect((within(pager).getByRole('button', { name: 'Previous' }) as HTMLButtonElement).disabled).toBe(true)
    await userEvent.click(within(pager).getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(screen.getByRole('navigation', { name: 'Pages' }).textContent).toContain('11–20 of 25'))
    await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(screen.getByRole('navigation', { name: 'Pages' }).textContent).toContain('21–25 of 25'))
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(true)
    await userEvent.click(screen.getByRole('button', { name: 'Previous' }))
    await waitFor(() => expect(lastUrl(urls(LIST))).toContain('offset=10'))
  })

  it('steps back when the current page has emptied (for example after deleting its last task)', async () => {
    let total = 11
    const { urls } = await renderApp({
      [LIST]: (_body, url) => {
        const offset = Number(new URL(url, 'http://x').searchParams.get('offset'))
        return { body: page(offset < total ? [task(offset + 1, 'row')] : [], total, offset) }
      },
      'DELETE /api/tasks/11': () => {
        total = 10
        return { status: 204, body: null }
      },
    })
    await userEvent.click(await screen.findByRole('button', { name: 'Next' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Delete "row"' }))
    await waitFor(() => expect(screen.queryByRole('navigation', { name: 'Pages' })).toBeNull())
    expect(urls(LIST).some((u) => u.includes('offset=10'))).toBe(true)
    expect(lastUrl(urls(LIST))).toContain('offset=0')
    expect(screen.getByText('row')).toBeTruthy()
  })
})
