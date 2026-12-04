import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { applyAction, initialState } from '../src/story.ts'
import type { Action, State } from '../src/story.ts'

type StoredRoom = { story: string }
type StoredReceipt = { request: string; changed: number }

export type CommitResult =
  | { kind: 'ok'; story: State; changed: boolean; duplicate: boolean }
  | { kind: 'missing' }
  | { kind: 'stale' | 'sealed' | 'conflict' | 'full' | 'withdrawn'; story: State }

const roomLifetime = 48 * 60 * 60 * 1000
const maximumRooms = 2000
const maximumActions = 200

export function openStore(path: string) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS rooms (
      id TEXT PRIMARY KEY, story TEXT NOT NULL, touched INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS receipts (
      room TEXT REFERENCES rooms(id) ON DELETE CASCADE,
      id TEXT NOT NULL, request TEXT NOT NULL, changed INTEGER NOT NULL,
      PRIMARY KEY (room, id)
    );
  `)
  const read = db.prepare('SELECT story FROM rooms WHERE id = ?')
  const insert = db.prepare('INSERT INTO rooms VALUES (?, ?, ?)')
  const touch = db.prepare('UPDATE rooms SET touched = ? WHERE id = ?')
  const save = db.prepare('UPDATE rooms SET story = ?, touched = ? WHERE id = ?')
  const getReceipt = db.prepare('SELECT request, changed FROM receipts WHERE room = ? AND id = ?')
  const putReceipt = db.prepare('INSERT INTO receipts VALUES (?, ?, ?, ?)')
  const countReceipts = db.prepare('SELECT count(*) AS total FROM receipts WHERE room = ?')
  const countRooms = db.prepare('SELECT count(*) AS total FROM rooms')
  const prune = db.prepare('DELETE FROM rooms WHERE touched < ?')

  function readStory(id: string): State | null {
    const row = read.get(id) as StoredRoom | undefined
    return row ? JSON.parse(row.story) as State : null
  }

  return {
    read: readStory,
    touch(id: string) { touch.run(Date.now(), id) },
    prune() { prune.run(Date.now() - roomLifetime) },
    close() { db.close() },
    create(id: string): State | null {
      if (Number(countRooms.get()?.total) >= maximumRooms) return null
      const story = initialState()
      insert.run(id, JSON.stringify(story), Date.now())
      return story
    },
    confirm(room: string, id: string, revision: number, action: Action, canConfirm?: () => boolean): CommitResult {
      db.exec('BEGIN IMMEDIATE')
      try {
        const story = readStory(room)
        const request = JSON.stringify([revision, action.kind, action.value])
        const receipt = getReceipt.get(room, id) as StoredReceipt | undefined
        let result: CommitResult
        if (!story) {
          result = { kind: 'missing' }
        } else if (receipt) {
          result = receipt.request === request
            ? { kind: 'ok', story, changed: Boolean(receipt.changed), duplicate: true }
            : { kind: 'conflict', story }
        } else if (story.ending) {
          result = { kind: 'sealed', story }
        } else if (story.revision !== revision) {
          result = { kind: 'stale', story }
        } else if (canConfirm && !canConfirm()) {
          result = { kind: 'withdrawn', story }
        } else if (action.kind !== 'seal' && story.revision >= maximumActions) {
          result = { kind: 'full', story }
        } else if (action.kind !== 'seal' && Number(countReceipts.get(room)?.total) >= maximumActions * 2) {
          result = { kind: 'full', story }
        } else {
          const next = applyAction(story, action)
          const changed = next !== story
          if (changed) save.run(JSON.stringify(next), Date.now(), room)
          putReceipt.run(room, id, request, Number(changed))
          result = { kind: 'ok', story: next, changed, duplicate: false }
        }
        db.exec('COMMIT')
        return result
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    }
  }
}
