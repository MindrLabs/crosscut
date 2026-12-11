import { cameraNumber, chosenLabel } from '../lib/camera.ts'
import { messages } from '../lib/i18n.ts'
import { useStore } from '../store/useStore.ts'

export function CameraList() {
  const cameras = useStore((state) => state.cameras)
  const selection = useStore((state) => state.selection)
  const selectCamera = useStore((state) => state.selectCamera)
  const addCamera = useStore((state) => state.addCamera)
  const selectedId = selection?.kind === 'camera' ? selection.id : null

  return (
    <>
      <ol className="camera-list">
        {cameras.map((camera, index) => {
          const selected = camera.id === selectedId

          return (
            <li key={camera.id}>
              <button
                type="button"
                className="camera-row"
                aria-current={selected ? 'true' : undefined}
                onClick={() => selectCamera(camera.id)}
              >
                <span className="title numeric camera-row__number">{cameraNumber(index)}</span>
                <span className="title ko camera-row__label">
                  {chosenLabel(camera) ?? messages.camera.unnamed}
                </span>
                {selected && (
                  <span className="bk-tag bk-tag--line label ko camera-row__tag">
                    {messages.common.editing}
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </ol>
      <button type="button" className="add-camera title ko" onClick={addCamera}>
        <span className="nav add-camera__mark" aria-hidden="true">
          +
        </span>
        {messages.camera.add}
      </button>
    </>
  )
}
