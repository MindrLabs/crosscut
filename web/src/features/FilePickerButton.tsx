import { useRef, type ReactNode } from 'react'

interface FilePickerButtonProps {
  accept: string
  multiple?: boolean
  className: string
  children: ReactNode
  onFiles: (files: File[]) => void
}

export function FilePickerButton({
  accept,
  multiple = false,
  className,
  children,
  onFiles,
}: FilePickerButtonProps) {
  const fileInput = useRef<HTMLInputElement>(null)

  return (
    <>
      <button type="button" className={className} onClick={() => fileInput.current?.click()}>
        {children}
      </button>
      <input
        ref={fileInput}
        className="bk-sr"
        type="file"
        accept={accept}
        multiple={multiple}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])

          event.target.value = ''

          if (files.length) onFiles(files)
        }}
      />
    </>
  )
}
