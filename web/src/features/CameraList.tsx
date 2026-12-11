import { cameraNumber, chosenLabel } from '../lib/camera.ts'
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
                  {chosenLabel(camera) ?? '카메라'}
                </span>
                {selected && (
                  <span className="bk-tag bk-tag--line label ko camera-row__tag">편집 중</span>
                )}
              </button>
            </li>
          )
        })}
      </ol>
      <button type="button" className="add-camera title ko" onClick={addCamera}>
        <span className="display-l add-camera__mark" aria-hidden="true">
          +
        </span>
        카메라 추가
      </button>
    </>
  )
}
