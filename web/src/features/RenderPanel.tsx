import type { ReactNode } from 'react'

import { RENDER_MESSAGES, outputFileName, type RenderController } from './useRender.ts'
import { useStore } from '../store/useStore.ts'

function Actions({ children }: { children: ReactNode }) {
  return <div className="render-panel__actions">{children}</div>
}

function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="bk-btn bk-btn--outline bk-btn--sm" onClick={onClick}>
      <span>닫기</span>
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
            {url || !path
              ? RENDER_MESSAGES.done
              : `${RENDER_MESSAGES.done} 서버의 ${path}에 저장했어요.`}
          </p>
          {url && (
            <a
              className="bk-btn bk-btn--solid bk-btn--sm"
              href={url}
              download={outputFileName(view.output)}
            >
              <span>내려받기</span>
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
      <Actions>
        <p className="body ko render-panel__message">{message}</p>
        {view.kind === 'waiting' && (
          <button type="button" className="bk-btn bk-btn--solid bk-btn--sm" onClick={render.resume}>
            <span>이어서 만들기</span>
          </button>
        )}
        {(view.kind === 'running' || view.kind === 'waiting' || view.kind === 'resuming') && (
          <button
            type="button"
            className="bk-btn bk-btn--outline bk-btn--sm"
            onClick={render.cancel}
          >
            <span>취소</span>
          </button>
        )}
        {closable && <CloseButton onClick={render.close} />}
      </Actions>
    </div>
  )
}
