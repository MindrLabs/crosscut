import { FilePickerButton } from './FilePickerButton.tsx'
import type { FocusMode } from '../lib/focus.ts'
import { useStore } from '../store/useStore.ts'

const MODE_OPTIONS: readonly { mode: FocusMode; title: string; body: string }[] = [
  {
    mode: 'auto',
    title: '자동',
    body: '컷이 바뀔 때 앞 영상의 얼굴과 같은 사람을 다음 영상에서 찾아 이어요.',
  },
  {
    mode: 'focus',
    title: '한 사람',
    body: '컷마다 얼굴 사진을 올린 사람부터 찾아 따라가요.',
  },
]

function FocusImages() {
  const focusImages = useStore((state) => state.focusImages)
  const addFocusImages = useStore((state) => state.addFocusImages)
  const removeFocusImage = useStore((state) => state.removeFocusImage)

  return (
    <div className="focus-images">
      <div className="focus-images__head">
        <h2 className="heading ko focus-images__title">얼굴 사진</h2>
        <p className="small ko focus-images__hint">
          한 사람만 나온 정면 사진 2–3장이 가장 정확해요.
        </p>
      </div>
      <ul className="focus-images__grid">
        {focusImages.map((image) => {
          const pending = !image.path

          return (
            <li key={image.id} className="focus-image" aria-busy={pending}>
              {image.previewUrl ? (
                <img className="focus-image__preview" src={image.previewUrl} alt={image.name} />
              ) : (
                <p className="small ko focus-image__message">{image.name}</p>
              )}
              {pending && <p className="label ko focus-image__pending">올리는 중이에요</p>}
              <button
                type="button"
                className="bk-btn bk-btn--outline bk-btn--sm focus-image__remove"
                aria-label={`${image.name} 삭제`}
                onClick={() => removeFocusImage(image.id)}
              >
                <span>삭제</span>
              </button>
            </li>
          )
        })}
        <li className="focus-images__add-item">
          <FilePickerButton
            accept="image/*"
            multiple
            className="title ko focus-image focus-image--add"
            onFiles={(files) => void addFocusImages(files)}
          >
            + 사진 올리기
          </FilePickerButton>
        </li>
      </ul>
      <div className="bk-notice focus-images__notice">
        <span className="bk-notice__status label ko">참고</span>
        <div className="bk-notice__content">
          <p className="body ko bk-notice__body">
            이 사람이 안 보이는 컷은 자동 방식으로 이어요. 그것도 못 찾으면 그 컷은 확대 없이 전체
            화면으로 시작해요.
          </p>
        </div>
      </div>
    </div>
  )
}

function FocusAuto() {
  return (
    <div className="focus-auto">
      <p className="body-l ko focus-auto__lead">
        입력할 것이 없어요. 앞 영상의 마지막 프레임에서 가장 큰 얼굴을 고르고, 다음 영상의 첫
        프레임에서 같은 사람을 찾아 그 자리에서 확대를 풀어요.
      </p>
      <p className="body ko focus-auto__note">
        같은 사람이 없으면 그 컷은 확대 없이 전체 화면으로 시작해요.
      </p>
    </div>
  )
}

export function FocusEditor() {
  const focusMode = useStore((state) => state.focusMode)
  const setFocusMode = useStore((state) => state.setFocusMode)

  return (
    <>
      <div className="editor-head">
        <h1 className="display-l ko editor-head__title">따라갈 사람</h1>
      </div>
      <div className="focus-mode" role="radiogroup" aria-label="따라갈 방식">
        {MODE_OPTIONS.map((option) => (
          <label key={option.mode} className="focus-mode__option">
            <input
              type="radio"
              className="bk-sr"
              name="focus-mode"
              value={option.mode}
              checked={option.mode === focusMode}
              onChange={() => setFocusMode(option.mode)}
            />
            <span className="title ko">{option.title}</span>
            <span className="body ko focus-mode__body">{option.body}</span>
          </label>
        ))}
      </div>
      {focusMode === 'focus' ? <FocusImages /> : <FocusAuto />}
    </>
  )
}
