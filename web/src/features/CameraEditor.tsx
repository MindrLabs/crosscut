import { FilePickerButton } from './FilePickerButton.tsx'
import { MINIMUM_CAMERA_COUNT, displayLabel, sourceText } from '../lib/camera.ts'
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
    ? '원본을 읽는 중이에요.'
    : camera.source
      ? '첫 장면을 가져오지 못했어요. 영상은 그대로 만들 수 있어요.'
      : '영상 링크를 넣거나 파일을 고르면 첫 장면이 여기 보여요.'

  return (
    <>
      <div className="editor-head">
        <h1 className="display-l ko editor-head__title">{displayLabel(camera, index)}</h1>
        {!removable && (
          <p className="small ko editor-head__note" id="camera-remove-note">
            카메라는 두 대 이상 있어야 해요.
          </p>
        )}
        <button
          type="button"
          className="bk-btn bk-btn--outline bk-btn--sm"
          disabled={!removable}
          aria-describedby={removable ? undefined : 'camera-remove-note'}
          onClick={() => removeCamera(camera.id)}
        >
          <span>삭제</span>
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
          원본
        </label>
        <div className="ledger-row__value ledger-row__value--source">
          <input
            className="bk-field__input body"
            id="camera-source"
            type="url"
            placeholder="영상 링크"
            value={sourceText(camera.source)}
            onChange={(event) => setLink(camera.id, event.target.value)}
          />
          <FilePickerButton
            accept="video/*"
            className="bk-btn bk-btn--outline bk-btn--md"
            onFiles={([file]) => void setFile(camera.id, file)}
          >
            <span>파일 고르기</span>
          </FilePickerButton>
        </div>
      </div>
      <div className="ledger-row">
        <label className="title ledger-row__name" htmlFor="camera-label">
          이름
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
