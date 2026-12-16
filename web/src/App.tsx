import { useEffect } from 'react'

import { CameraEditor } from './features/CameraEditor.tsx'
import { CameraList } from './features/CameraList.tsx'
import { RenderPanel } from './features/RenderPanel.tsx'
import { isRenderBusy, useRender, type RenderController } from './features/useRender.ts'
import type { Api } from './lib/api.ts'
import { RATIOS, RESOLUTIONS, RESOLUTION_LABELS } from './lib/camera.ts'
import {
  CUT_SPEEDS,
  CUT_SPEED_PRESETS,
  DISSOLVE_LABELS,
  DISSOLVE_LEVELS,
  GLOW_LABELS,
  GLOW_LEVELS,
} from './lib/cut.ts'
import { messages } from './lib/i18n.ts'
import { StoreContext, createAppStore, useStore, type AppStore } from './store/useStore.ts'

const storesByApi = new WeakMap<Api, AppStore>()

function storeFor(api: Api): AppStore {
  let store = storesByApi.get(api)

  if (!store) {
    store = createAppStore(api)
    storesByApi.set(api, store)
  }

  return store
}

interface ChoiceGroupProps<Value extends string | number> {
  label: string
  name: string
  options: readonly { value: Value; label: string }[]
  selected: Value
  labelClassName: string
  onSelect: (value: Value) => void
}

function ChoiceGroup<Value extends string | number>({
  label,
  name,
  options,
  selected,
  labelClassName,
  onSelect,
}: ChoiceGroupProps<Value>) {
  const labelId = `${name}-label`

  return (
    <div className="choice-group">
      <p className="label ko" id={labelId}>
        {label}
      </p>
      <div className="choice" role="radiogroup" aria-labelledby={labelId}>
        {options.map((option) => (
          <label key={option.value} className="choice__option">
            <input
              type="radio"
              className="bk-tabs__input"
              name={name}
              value={option.value}
              checked={option.value === selected}
              onChange={() => onSelect(option.value)}
            />
            <span className={`title ${labelClassName} choice__label`}>{option.label}</span>
          </label>
        ))}
      </div>
    </div>
  )
}

const CUT_SPEED_OPTIONS = CUT_SPEEDS.map((value) => ({
  value,
  label: CUT_SPEED_PRESETS[value].label,
}))

const GLOW_OPTIONS = GLOW_LEVELS.map((value) => ({ value, label: GLOW_LABELS[value] }))

const DISSOLVE_OPTIONS = DISSOLVE_LEVELS.map((value) => ({
  value,
  label: DISSOLVE_LABELS[value],
}))

const RATIO_OPTIONS = RATIOS.map((value) => ({ value, label: value }))

const RESOLUTION_OPTIONS = RESOLUTIONS.map((value) => ({ value, label: RESOLUTION_LABELS[value] }))

export function RenderControls({ render }: { render: RenderController }) {
  const ratio = useStore((state) => state.ratio)
  const setRatio = useStore((state) => state.setRatio)
  const resolution = useStore((state) => state.resolution)
  const setResolution = useStore((state) => state.setResolution)
  const cutSpeed = useStore((state) => state.cutSpeed)
  const setCutSpeed = useStore((state) => state.setCutSpeed)
  const glowLevel = useStore((state) => state.glowLevel)
  const setGlowLevel = useStore((state) => state.setGlowLevel)
  const dissolveLevel = useStore((state) => state.dissolveLevel)
  const setDissolveLevel = useStore((state) => state.setDissolveLevel)
  const prepareRender = useStore((state) => state.prepareRender)
  const busy = isRenderBusy(render.view)

  return (
    <div className="render-controls">
      <ChoiceGroup
        label={messages.app.cutSpeed}
        name="cut-speed"
        options={CUT_SPEED_OPTIONS}
        selected={cutSpeed}
        labelClassName="ko"
        onSelect={setCutSpeed}
      />
      <ChoiceGroup
        label={messages.app.glow}
        name="glow"
        options={GLOW_OPTIONS}
        selected={glowLevel}
        labelClassName="ko"
        onSelect={setGlowLevel}
      />
      <ChoiceGroup
        label={messages.app.dissolve}
        name="dissolve"
        options={DISSOLVE_OPTIONS}
        selected={dissolveLevel}
        labelClassName="ko"
        onSelect={setDissolveLevel}
      />
      <ChoiceGroup
        label={messages.app.ratio}
        name="ratio"
        options={RATIO_OPTIONS}
        selected={ratio}
        labelClassName="numeric"
        onSelect={setRatio}
      />
      <ChoiceGroup
        label={messages.app.resolution}
        name="resolution"
        options={RESOLUTION_OPTIONS}
        selected={resolution}
        labelClassName="numeric"
        onSelect={setResolution}
      />
      <button
        type="button"
        className="bk-btn bk-btn--signal bk-btn--md bk-signal-yellow render-controls__start"
        disabled={busy}
        onClick={() => {
          const input = prepareRender()

          if (input) void render.start(input)
        }}
      >
        <span>{messages.app.start}</span>
        <svg viewBox="0 0 24 24" aria-hidden="true" className="bk-arrow">
          <path d="M4 12h15M13 6l6 6-6 6" />
        </svg>
      </button>
    </div>
  )
}

function Workspace({ api }: { api: Api }) {
  const render = useRender({ api })
  const { reattach } = render

  useEffect(() => {
    void reattach()
  }, [reattach])

  return (
    <div className="ledger">
      <aside className="ledger__list" aria-label={messages.app.composition}>
        <div className="heading brand">Crosscut</div>
        <CameraList />
        <RenderControls render={render} />
      </aside>
      <section className="ledger__editor" aria-label={messages.app.cameraEditor}>
        <CameraEditor />
        <RenderPanel render={render} />
      </section>
    </div>
  )
}

export function App({ api }: { api: Api }) {
  return (
    <StoreContext.Provider value={storeFor(api)}>
      <Workspace api={api} />
    </StoreContext.Provider>
  )
}
