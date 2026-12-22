import { describe, expect, it } from 'vitest'
import type { ChatMessage } from './contracts'
import { historyFromMessages } from './workspace'

function message(role: ChatMessage['role'], content: string, status: ChatMessage['status'] = 'done'): ChatMessage {
  return {
    id: `${role}-${content}`,
    role,
    content,
    createdAt: 1,
    model: role === 'assistant' ? 'm' : null,
    status,
    error: null
  }
}

describe('historyFromMessages', () => {
  it('keeps earlier turns when the conversation continues on another model', () => {
    const turns = historyFromMessages([
      message('user', 'first question'),
      message('assistant', 'first answer'),
      message('user', 'second question')
    ])
    expect(turns).toEqual([
      { role: 'user', content: 'first question' },
      { role: 'assistant', content: 'first answer' },
      { role: 'user', content: 'second question' }
    ])
  })

  it('skips empty messages and failed replies but keeps the user turn', () => {
    const turns = historyFromMessages([
      message('user', 'question'),
      message('assistant', 'partial', 'error'),
      message('assistant', '   '),
      { ...message('assistant', 'new answer'), status: 'streaming' }
    ])
    expect(turns).toEqual([
      { role: 'user', content: 'question' },
      { role: 'assistant', content: 'new answer' }
    ])
    expect(
      historyFromMessages([message('user', 'question'), message('assistant', 'partial', 'stopped')])
    ).toHaveLength(2)
  })

  it('merges consecutive turns with the same role so providers keep the context', () => {
    const turns = historyFromMessages([
      message('user', 'first'),
      message('assistant', 'failed', 'error'),
      message('user', 'second')
    ])
    expect(turns).toEqual([{ role: 'user', content: 'first\n\nsecond' }])
  })
})
