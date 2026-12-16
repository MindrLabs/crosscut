import { useEffect, useRef, useState, type ReactNode } from 'react'

import { RENDER_MESSAGES, outputFileName, type RenderController } from './useRender.ts'
import { messages } from '../lib/i18n.ts'
import {
  elapsedText,
  progressLabel,
  type ProgressLine,
  type RenderProgress,
} from '../lib/progress.ts'
import { useStore } from '../store/useStore.ts'

const TICK_MILLISECONDS = 1000

const STATUS_PATHS: Record<Exclude<ProgressLine['status'], 'running'>, string> = {
  done: 'M5 12l5 5 9-10',
  failed: 'M6 6l12 12M18 6L6 18',
  stopped: 'M5 12h14',
}

function useNow(ticking: boolean): number {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!ticking) return

    const tick = () => setNow(Date.now())
    const first = setTimeout(tick, 0)
    const timer = setInterval(tick, TICK_MILLISECONDS)

    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [ticking])

  return now
}

function StatusMark({ status }: { status: ProgressLine['status'] }) {
  if (status === 'running') {
    return (
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="progress-log__mark progress-log__icon progress-log__dots"
      >
        <rect x="2.4" y="13.4" width="3.2" height="3.2" />
        <rect x="10.4" y="13.4" width="3.2" height="3.2" />
        <rect x="18.4" y="13.4" width="3.2" height="3.2" />
      </svg>
    )
  }

  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="progress-log__mark progress-log__icon">
      <path d={STATUS_PATHS[status]} />
    </svg>
  )
}

function Progress({ progress }: { progress: RenderProgress }) {
  const log = useRef<HTMLOListElement>(null)
  const { lines, reattached, pausedAt, resumedAt = 0 } = progress
  const paused = pausedAt !== undefined
  const ticked = useNow(!paused && lines.some((line) => line.status === 'running'))
  const now = pausedAt ?? Math.max(ticked, resumedAt)

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [lines])

  if (!lines.length && !reattached) return null

  return (
    <div className="render-progress" aria-live="off">
      <ol className={paused ? 'progress-log progress-log--paused' : 'progress-log'} ref={log}>
        {reattached && (
          <li className="small ko progress-log__note">{messages.render.reattached}</li>
        )}
        {lines.map((line) => (
          <li key={line.key} className="small ko progress-log__line" data-status={line.status}>
            <StatusMark status={line.status} />
            <span className="numeric">{progressLabel(progress, line)}</span>
            <span className="numeric progress-log__time">{elapsedText(line, now)}</span>
            {line.error && <span className="progress-log__error">{line.error}</span>}
          </li>
        ))}
      </ol>
    </div>
  )
}

function Actions({ children }: { children: ReactNode }) {
  return <div className="render-panel__actions">{children}</div>
}

function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="bk-btn bk-btn--outline bk-btn--sm" onClick={onClick}>
      <span>{messages.common.close}</span>
    </button>
  )
}

function Notice({ notice }: { notice: string | null }) {
  return notice && <p className="body ko render-panel__notice">{notice}</p>
}

export function RenderPanel({ render }: { render: RenderController }) {
  const notice = useStore((state) => state.notice)
  const { view } = render

  if (view.kind === 'hidden') {
    if (!notice) return null

    return (
      <div className="render-panel" role="status">
        <p className="body ko render-panel__message">{notice}</p>
      </div>
    )
  }

  if (view.kind === 'done') {
    const { url, path } = view.output

    return (
      <div className="render-panel" role="status">
        <Notice notice={notice} />
        {url && <video className="render-panel__video" src={url} controls />}
        <Actions>
          <p className="body ko render-panel__message">
            {url || !path ? RENDER_MESSAGES.done : messages.render.doneAt(path)}
          </p>
          {url && (
            <a
              className="bk-btn bk-btn--solid bk-btn--sm"
              href={url}
              download={outputFileName(view.output)}
            >
              <span>{messages.render.download}</span>
            </a>
          )}
          <CloseButton onClick={render.close} />
        </Actions>
      </div>
    )
  }

  const message = RENDER_MESSAGES[view.kind]
  const closable =
    view.kind === 'cancelled' || view.kind === 'failed' || view.kind === 'disconnected'

  return (
    <div className="render-panel" role="status">
      <Notice notice={notice} />
      <Progress progress={render.progress} />
      <Actions>
        <p className="body ko render-panel__message">{message}</p>
        {view.kind === 'waiting' && (
          <button type="button" className="bk-btn bk-btn--solid bk-btn--sm" onClick={render.resume}>
            <span>{messages.render.resume}</span>
          </button>
        )}
        {(view.kind === 'running' || view.kind === 'waiting' || view.kind === 'resuming') && (
          <button
            type="button"
            className="bk-btn bk-btn--outline bk-btn--sm"
            onClick={render.cancel}
          >
            <span>{messages.common.cancel}</span>
          </button>
        )}
        {closable && <CloseButton onClick={render.close} />}
      </Actions>
    </div>
  )
}
