const LOCK_NAME = 'crosscut/interrupted-work'

let claimed: Promise<boolean> | null = null

export function claimInterruptedWork(): Promise<boolean> {
  claimed ??= new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.locks) {
      resolve(true)
      return
    }

    navigator.locks
      .request(LOCK_NAME, { ifAvailable: true }, (lock) => {
        resolve(lock !== null)

        return lock ? new Promise<never>(() => {}) : undefined
      })
      .catch(() => resolve(true))
  })

  return claimed
}
