const DATABASE_NAME = 'crosscut'
const DATABASE_VERSION = 1
const STORE_NAME = 'files'

let database: Promise<IDBDatabase> | null = null

function openDatabase(): Promise<IDBDatabase> {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)

    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME)
    request.onsuccess = () => {
      const opened = request.result

      opened.onversionchange = () => {
        opened.close()
        database = null
      }
      resolve(opened)
    }
    request.onerror = () => reject(request.error)
  }).catch((error: unknown) => {
    database = null
    throw error
  })

  return database
}

async function runRequest<Result>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<Result>,
): Promise<Result> {
  const opened = await openDatabase()

  return new Promise((resolve, reject) => {
    const transaction = opened.transaction(STORE_NAME, mode)
    const request = operation(transaction.objectStore(STORE_NAME))

    transaction.oncomplete = () => resolve(request.result)
    transaction.onabort = () => reject(transaction.error ?? request.error)
    transaction.onerror = () => reject(transaction.error ?? request.error)
  })
}

export async function readFileStorage(key: string): Promise<File | null> {
  try {
    const value: unknown = await runRequest('readonly', (store) => store.get(key))

    return value instanceof File ? value : null
  } catch {
    return null
  }
}

export async function writeFileStorage(key: string, file: File | null): Promise<void> {
  try {
    if (file) await runRequest('readwrite', (store) => store.put(file, key))
    else await runRequest('readwrite', (store) => store.delete(key))
  } catch {
    return
  }
}
