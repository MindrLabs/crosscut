import { uploadedPaths } from '../lib/focus.ts'
import { messages } from '../lib/i18n.ts'
import { useStore } from '../store/useStore.ts'

export function FocusRow() {
  const selection = useStore((state) => state.selection)
  const focusMode = useStore((state) => state.focusMode)
  const focusImages = useStore((state) => state.focusImages)
  const selectFocus = useStore((state) => state.selectFocus)
  const selected = selection?.kind === 'focus'
  const following = focusMode === 'focus'
  const imageCount = uploadedPaths(focusImages).length
  const hint = !following
    ? messages.focus.autoHint
    : imageCount === 0
      ? messages.focus.emptyHint
      : messages.focus.countHint(imageCount)
  const tag = selected
    ? messages.common.editing
    : following
      ? messages.focus.personTitle
      : messages.focus.autoTitle

  return (
    <button
      type="button"
      className="camera-row focus-row"
      aria-current={selected ? 'true' : undefined}
      onClick={selectFocus}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className="focus-row__icon">
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21c1-4.5 4.5-7 8-7s7 2.5 8 7" />
      </svg>
      <span className="focus-row__text">
        <span className="title ko camera-row__label">{messages.focus.title}</span>
        <span className="small ko focus-row__hint">{hint}</span>
      </span>
      <span className="bk-tag bk-tag--line label ko camera-row__tag">{tag}</span>
    </button>
  )
}
