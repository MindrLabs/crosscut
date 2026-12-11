import { useEffect, useRef, type ReactNode } from 'react'

import { RENDER_MESSAGES, outputFileName, type RenderController } from './useRender.ts'
import { messages } from '../lib/i18n.ts'
import { progressLabel, type ProgressLine, type RenderProgress } from '../lib/progress.ts'
import { useStore } from '../store/useStore.ts'

const MIN_NUMBERED_SHARE = 0.04

const STATUS_MARKS: Record<ProgressLine['status'], string> = {
  running: '…',
  done: '✓',
  failed: '✗',
}

function elapsedText(seconds: number): string {
  const total = Math.max(1, Math.round(seconds))
  const minutes = Math.floor(total / 60)

  return minutes
    ? messages.render.elapsedMinutes(minutes, total % 60)
    : messages.render.elapsedSeconds(total)
}

function Progress({ progress }: { progress: RenderProgress }) {
  const log = useRef<HTMLOListElement>(null)
  const { lines, segments, renderedCount, reattached } = progress
  const totalDuration = segments.reduce((total, segment) => total + segment.duration, 0)

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [lines])

  if (!lines.length && !segments.length && !reattached) return null

  return (
    <div className="render-progress" aria-live="off">
      <ol className="progress-log" ref={log}>
        {reattached && (
          <li className="small ko progress-log__note">{messages.render.reattached}</li>
        )}
        {lines.map((line) => (
          <li key={line.key} className="small ko progress-log__line" data-status={line.status}>
            <span className="progress-log__mark" aria-hidden="true">
              {STATUS_MARKS[line.status]}
            </span>
            <span className="numeric">{progressLabel(progress, line)}</span>
            {line.status === 'done' && line.elapsed != null && (
              <span className="numeric progress-log__time">{elapsedText(line.elapsed)}</span>
            )}
            {line.error && <span className="progress-log__error">{line.error}</span>}
          </li>
        ))}
      </ol>
      {segments.length > 0 && (
        <ol className="segment-timeline" aria-label={messages.render.timeline}>
          {segments.map((segment, index) => (
            <li
              key={index}
              className="label numeric segment-timeline__segment"
              style={{ flexGrow: segment.duration }}
              data-rendered={index < renderedCount ? 'true' : 'false'}
              aria-label={messages.camera.numbered(segment.cameraNumber)}
            >
              {segment.duration >= totalDuration * MIN_NUMBERED_SHARE && (
                <span aria-hidden="true">{segment.cameraNumber}</span>
              )}
            </li>
          ))}
        </ol>
      )}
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
