import { emptyMapAnnotations, validMapAnnotations, type MapAnnotations, type MapNotesRecord } from './mapAnnotations'
import { subjectStorageKey } from '../core/storage'

const databaseName = 'law-study-platform.map-notes.v1'
const storeName = 'lectures'
let database: Promise<IDBDatabase> | undefined
function openDatabase() {
  if (!database) database = new Promise<IDBDatabase>((resolve, reject) => {
    if (!globalThis.indexedDB) { reject(new Error('浏览器不支持笔记存储。')); return }
    const request = indexedDB.open(databaseName, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(storeName)
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => { db.close(); database = undefined }
      resolve(db)
    }
    request.onerror = () => { database = undefined; reject(request.error) }
    request.onblocked = () => { database = undefined; reject(new Error('笔记数据库正被其他页面占用，请关闭旧页面后重试。')) }
  })
  return database
}

export const mapNotesKey = (subjectId: string, lectureId: string) => subjectStorageKey(subjectId, `map-notes.${lectureId}`)
function validate(record: unknown): MapNotesRecord {
  const r = record as MapNotesRecord
  if (!r || r.version !== 1 || !Number.isInteger(r.revision) || r.revision < 1 || !validMapAnnotations(r.data)) {
    throw new Error('已保存笔记的格式无法识别，原始记录已保留，未覆盖。')
  }
  return r
}

export async function loadMapNotes(key: string): Promise<MapNotesRecord> {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly')
    const request = tx.objectStore(storeName).get(key)
    request.onsuccess = () => {
      try { resolve(request.result === undefined ? { version: 1, revision: 0, data: emptyMapAnnotations(), updatedAt: '' } : validate(request.result)) }
      catch (error) { reject(error) }
    }
    request.onerror = () => reject(request.error)
    tx.onabort = () => reject(tx.error)
  })
}

/** Atomic revision check prevents silent overwrites from a second tab. */
export async function saveMapNotes(key: string, data: MapAnnotations, revision: number): Promise<number> {
  if (!validMapAnnotations(data)) throw new Error('笔记数据异常，未写入存储。')
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite')
    const store = tx.objectStore(storeName)
    const request = store.get(key)
    let reason: Error | undefined
    request.onsuccess = () => {
      try {
        const current = request.result === undefined ? 0 : validate(request.result).revision
        if (current !== revision) throw new Error('其他标签页已更新本讲笔记。请先导出当前笔记备份，再重新载入；为避免覆盖，已暂停保存。')
        store.put({ version: 1, revision: revision + 1, updatedAt: new Date().toISOString(), data } satisfies MapNotesRecord, key)
      } catch (error) { reason = error instanceof Error ? error : new Error('无法保存笔记。'); tx.abort() }
    }
    tx.oncomplete = () => resolve(revision + 1)
    tx.onerror = () => reject(reason ?? tx.error ?? new Error('笔记保存失败。'))
    tx.onabort = () => reject(reason ?? tx.error ?? new Error('笔记保存失败。'))
  })
}
