import {
  createWebSocketClient,
  normalizeStatus,
  socketUrlFor,
  type JobEventListener,
  type StartedTask,
  type StateListener,
  type TaskState,
} from './websocket-client.ts'

export const PLAN_WORKFLOW_ID = 'plan-crosscut'

export const RENDER_WORKFLOW_ID = 'render-cut-edit'

const DEFAULT_BASE_URL = '/api'

const FILE_EXTENSION_PATTERN = /\.([A-Za-z0-9]+)$/

export interface Thumbnail {
  path?: string
  url?: string
}

export interface LinkDefaults {
  label?: string | null
  thumbnail?: Thumbnail | null
}

export interface FileDefaults {
  path: string
  thumbnail?: Thumbnail | null
}

export interface Api {
  linkDefaults: (url: string) => Promise<LinkDefaults>
  fileDefaults: (file: File) => Promise<FileDefaults>
  uploadFile: (file: File) => Promise<string>
  startPlan: (input: unknown) => Promise<StartedTask>
  startRender: (input: unknown) => Promise<StartedTask>
  watchTask: (
    taskId: string,
    onState?: StateListener,
    onJobEvent?: JobEventListener,
  ) => Promise<TaskState>
  resumeTask: (taskId: string) => Promise<Record<string, unknown>>
  cancelTask: (taskId: string) => Promise<void>
}

export function fileExtension(fileName: string | null | undefined): string | null {
  const match = FILE_EXTENSION_PATTERN.exec(String(fileName ?? ''))

  return match ? match[1].toLowerCase() : null
}

export function fileStem(fileName: string): string {
  return fileName.replace(FILE_EXTENSION_PATTERN, '')
}

async function readError(response: Response): Promise<string> {
  const text = await response.text()

  try {
    const detail = (JSON.parse(text) as { detail?: unknown }).detail

    if (detail == null) return text

    return typeof detail === 'string' ? detail : JSON.stringify(detail)
  } catch {
    return text || `HTTP ${response.status}`
  }
}

export function createApi(baseUrl?: string): Api {
  const apiUrl = baseUrl || DEFAULT_BASE_URL
  const socket = createWebSocketClient(socketUrlFor(apiUrl))

  async function runToCompletion(workflowId: string, input: unknown): Promise<unknown> {
    const started = await socket.runWorkflow(workflowId, input)
    const final = await socket.watchTask(started.task_id)

    if (normalizeStatus(final.status) !== 'completed') {
      throw new Error(final.error || 'The workflow did not complete.')
    }

    return final.output
  }

  async function resolveFile(file: File, withThumbnail: boolean): Promise<FileDefaults> {
    const opaque = new File([file], file.name, { type: 'application/octet-stream' })
    const output = await runToCompletion('resolve-file-defaults', {
      file: socket.streamFile(opaque),
      format: fileExtension(file.name),
      with_thumbnail: withThumbnail,
    })

    return output as FileDefaults
  }

  return {
    linkDefaults: async (url) =>
      (await runToCompletion('resolve-link-defaults', { url })) as LinkDefaults,

    fileDefaults: (file) => resolveFile(file, true),

    uploadFile: async (file) => (await resolveFile(file, false)).path,

    startPlan: (input) => socket.runWorkflow(PLAN_WORKFLOW_ID, input),

    startRender: (input) => socket.runWorkflow(RENDER_WORKFLOW_ID, input),

    watchTask: (taskId, onState, onJobEvent) => socket.watchTask(taskId, onState, onJobEvent),

    resumeTask: (taskId) => socket.resumeTask(taskId),

    cancelTask: async (taskId) => {
      const response = await fetch(`${apiUrl}/tasks/${taskId}/cancel`, { method: 'POST' })

      if (!response.ok) throw new Error(await readError(response))
    },
  }
}
