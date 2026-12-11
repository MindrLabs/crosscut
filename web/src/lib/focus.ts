export const FOCUS_MODES = ['auto', 'focus'] as const

export type FocusMode = (typeof FOCUS_MODES)[number]

export interface FocusImage {
  id: string
  name: string
  path: string | null
  previewUrl: string | null
}

export function uploadedPaths(images: readonly FocusImage[]): string[] {
  return images.flatMap((image) => (image.path ? [image.path] : []))
}
