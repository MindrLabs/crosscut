import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { createWebSocketClient } from './websocket-client.ts'

class FakeSocket {
  static OPEN = 1
  static latest: FakeSocket | null = null

  readyState = 0
  binaryType = 'blob'
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  onclose: (() => void) | null = null

  constructor() {
    FakeSocket.latest = this
    queueMicrotask(() => {
      this.readyState = FakeSocket.OPEN
      this.onopen?.()
    })
  }

  send(raw: string) {
    const message = JSON.parse(raw) as { type: string; id: string; data: { task_id: string } }

    if (message.type !== 'subscribe_task') return

    queueMicrotask(() =>
      this.receive({
        type: 'task_subscribed',
        id: message.id,
        data: { task_id: message.data.task_id },
      }),
    )
  }

  receive(message: unknown) {
    this.onmessage?.({ data: JSON.stringify(message) })
  }
}

beforeEach(() => {
  vi.stubGlobal('WebSocket', FakeSocket)
})

afterEach(() => {
  vi.unstubAllGlobals()
  FakeSocket.latest = null
})

it("delivers job events to the task's watchers", async () => {
  const client = createWebSocketClient('ws://localhost/api/ws')
  const onJobEvent = vi.fn()
  const event = {
    task_id: 'task-1',
    workflow_id: 'render-cut-edit',
    job_id: 'render-segments',
    event: 'started',
  }

  void client.watchTask('task-1', undefined, onJobEvent)
  await vi.waitFor(() => expect(FakeSocket.latest).not.toBeNull())
  await new Promise((resolve) => setTimeout(resolve, 0))

  FakeSocket.latest!.receive({ type: 'job_event', data: event })
  FakeSocket.latest!.receive({ type: 'job_event', data: { ...event, task_id: 'task-2' } })

  expect(onJobEvent).toHaveBeenCalledTimes(1)
  expect(onJobEvent).toHaveBeenCalledWith(event)
})
