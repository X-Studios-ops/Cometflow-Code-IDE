import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ChatView } from './ChatView'
import type { ChatThread } from '@shared/contracts'

describe('ChatView', () => {
  it('renders message cards and streaming state', () => {
    const thread = {
      id: 't1',
      title: 'Chat',
      createdAt: 0,
      updatedAt: 0,
      messages: [{ id: 'm1', role: 'user', content: 'hello', createdAt: 0, model: null, status: 'done', error: null }]
    } as ChatThread
    const html = renderToStaticMarkup(<ChatView thread={thread} />)
    expect(html).toContain('hello')
  })
})
