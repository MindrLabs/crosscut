import { FilePickerButton } from './FilePickerButton.tsx'
import type { FocusMode } from '../lib/focus.ts'
import { messages } from '../lib/i18n.ts'
import { useStore } from '../store/useStore.ts'

const MODE_OPTIONS: readonly { mode: FocusMode; title: string; body: string }[] = [
  {
    mode: 'auto',
    title: messages.focus.autoTitle,
    body: messages.focus.autoBody,
  },
  {
    mode: 'focus',
    title: messages.focus.personTitle,
    body: messages.focus.personBody,
  },
]

function FocusImages() {
  const focusImages = useStore((state) => state.focusImages)
  const addFocusImages = useStore((state) => state.addFocusImages)
  const removeFocusImage = useStore((state) => state.removeFocusImage)

  return (
    <div className="focus-images">
      <div className="focus-images__head">
        <h2 className="title ko focus-images__title">{messages.focus.photos}</h2>
        <p className="small ko focus-images__hint">{messages.focus.photosHint}</p>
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
              {pending && (
                <p className="label ko focus-image__pending">{messages.focus.uploading}</p>
              )}
              <button
                type="button"
                className="bk-btn bk-btn--outline bk-btn--sm focus-image__remove"
                aria-label={messages.focus.removePhoto(image.name)}
                onClick={() => removeFocusImage(image.id)}
              >
                <span>{messages.common.remove}</span>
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
            {messages.focus.addPhotos}
          </FilePickerButton>
        </li>
      </ul>
      <div className="bk-notice focus-images__notice">
        <span className="bk-notice__status label ko">{messages.focus.noteStatus}</span>
        <div className="bk-notice__content">
          <p className="body ko bk-notice__body">{messages.focus.noteBody}</p>
        </div>
      </div>
    </div>
  )
}

function FocusAuto() {
  return (
    <div className="focus-auto">
      <p className="body-l ko focus-auto__lead">{messages.focus.autoLead}</p>
      <p className="body ko focus-auto__note">{messages.focus.autoNote}</p>
    </div>
  )
}

export function FocusEditor() {
  const focusMode = useStore((state) => state.focusMode)
  const setFocusMode = useStore((state) => state.setFocusMode)

  return (
    <>
      <div className="editor-head">
        <h1 className="heading ko editor-head__title">{messages.focus.title}</h1>
      </div>
      <div className="focus-mode" role="radiogroup" aria-label={messages.focus.modeGroup}>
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
