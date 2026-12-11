import { FilePickerButton } from './FilePickerButton.tsx'
import { MINIMUM_CAMERA_COUNT, displayLabel, sourceText } from '../lib/camera.ts'
import { messages } from '../lib/i18n.ts'
import { useStore } from '../store/useStore.ts'

export function CameraEditor() {
  const cameras = useStore((state) => state.cameras)
  const selection = useStore((state) => state.selection)
  const pendingIds = useStore((state) => state.pendingIds)
  const setLink = useStore((state) => state.setLink)
  const setFile = useStore((state) => state.setFile)
  const setLabel = useStore((state) => state.setLabel)
  const removeCamera = useStore((state) => state.removeCamera)

  const selectedId = selection?.kind === 'camera' ? selection.id : null
  const index = cameras.findIndex((camera) => camera.id === selectedId)
  const camera = cameras[index]

  if (!camera) return null

  const pending = pendingIds.includes(camera.id)
  const removable = cameras.length > MINIMUM_CAMERA_COUNT
  const placeholder = pending
    ? messages.camera.reading
    : camera.source
      ? messages.camera.noThumbnail
      : messages.camera.empty

  return (
    <>
      <div className="editor-head">
        <h1 className="heading ko editor-head__title">{displayLabel(camera, index)}</h1>
        {!removable && (
          <p className="small ko editor-head__note" id="camera-remove-note">
            {messages.camera.minimum}
          </p>
        )}
        <button
          type="button"
          className="bk-btn bk-btn--outline bk-btn--sm"
          disabled={!removable}
          aria-describedby={removable ? undefined : 'camera-remove-note'}
          onClick={() => removeCamera(camera.id)}
        >
          <span>{messages.common.remove}</span>
        </button>
      </div>
      <div className="thumbnail" aria-busy={pending}>
        {camera.thumbnailUrl ? (
          <img className="thumbnail__image" src={camera.thumbnailUrl} alt="" />
        ) : (
          <p className="body ko thumbnail__message">{placeholder}</p>
        )}
      </div>
      <div className="ledger-row">
        <label className="title ledger-row__name" htmlFor="camera-source">
          {messages.camera.source}
        </label>
        <div className="ledger-row__value ledger-row__value--source">
          <input
            className="bk-field__input body"
            id="camera-source"
            type="url"
            placeholder={messages.camera.link}
            value={sourceText(camera.source)}
            onChange={(event) => setLink(camera.id, event.target.value)}
          />
          <FilePickerButton
            accept="video/*"
            className="bk-btn bk-btn--outline bk-btn--md"
            onFiles={([file]) => void setFile(camera.id, file)}
          >
            <span>{messages.camera.chooseFile}</span>
          </FilePickerButton>
        </div>
      </div>
      <div className="ledger-row">
        <label className="title ledger-row__name" htmlFor="camera-label">
          {messages.camera.name}
        </label>
        <div className="ledger-row__value">
          <input
            className="bk-field__input body"
            id="camera-label"
            type="text"
            placeholder={camera.defaultLabel ?? ''}
            value={camera.label}
            onChange={(event) => setLabel(camera.id, event.target.value)}
          />
        </div>
      </div>
    </>
  )
}
