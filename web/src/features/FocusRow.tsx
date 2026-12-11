import { uploadedPaths } from '../lib/focus.ts'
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
    ? '컷마다 같은 사람을 자동으로 이어요'
    : imageCount === 0
      ? '얼굴 사진을 올려야 따라갈 수 있어요'
      : `사진 ${imageCount}장으로 한 사람만 따라가요`
  const tag = selected ? '편집 중' : following ? '한 사람' : '자동'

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
        <span className="title ko camera-row__label">따라갈 사람</span>
        <span className="small ko focus-row__hint">{hint}</span>
      </span>
      <span className="bk-tag bk-tag--line label ko camera-row__tag">{tag}</span>
    </button>
  )
}
