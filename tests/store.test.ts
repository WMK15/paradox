import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { openStore } from '../server/store.ts'
import { currentProof } from '../src/story.ts'

test('commits once, rejects stale or reused confirmations and isolates rooms', () => {
  const store = openStore(':memory:')
  try {
    store.create('first')
    store.create('second')
    const first = store.confirm('first', 'proposal', 0, { kind: 'assignment', value: 'Annex' })
    assert.equal(first.kind, 'ok')
    assert.equal(first.changed, true)
    assert.equal(first.story.revision, 1)
    const retry = store.confirm('first', 'proposal', 0, { kind: 'assignment', value: 'Annex' })
    assert.equal(retry.kind, 'ok')
    assert.equal(retry.duplicate, true)
    assert.deepEqual(retry.story, first.story)
    assert.equal(store.confirm('first', 'proposal', 0, { kind: 'assignment', value: 'Annex' }, () => false).kind, 'ok')
    assert.equal(store.confirm('first', 'revoked', 1, { kind: 'seal', value: 'Release' }, () => false).kind, 'withdrawn')
    assert.equal(store.confirm('first', 'proposal', 0, { kind: 'test', value: 'Cancel' }).kind, 'conflict')
    assert.equal(store.confirm('first', 'stale', 0, { kind: 'test', value: 'Cancel' }).kind, 'stale')
    const noOp = store.confirm('first', 'same', 1, { kind: 'assignment', value: 'Annex' })
    assert.equal(noOp.kind, 'ok')
    assert.equal(noOp.changed, false)
    assert.equal(noOp.story.proof.length, 2)
    assert.equal(store.read('second')?.revision, 0)
    assert.equal(store.confirm('first', 'seal', 1, { kind: 'seal', value: 'Release' }).kind, 'ok')
    assert.equal(store.confirm('first', 'late', 1, { kind: 'test', value: 'Cancel' }).kind, 'sealed')
    assert.equal(store.confirm('first', 'seal', 1, { kind: 'seal', value: 'Release' }).kind, 'ok')
  } finally {
    store.close()
  }
})

test('restores the ending, proof and confirmation receipt after a process restart', () => {
  const directory = mkdtempSync(join(tmpdir(), 'paradox-store-'))
  const path = join(directory, 'story.sqlite')
  try {
    const before = openStore(path)
    try {
      before.create('shift')
      before.confirm('shift', 'cancel', 0, { kind: 'test', value: 'Cancel' })
      before.confirm('shift', 'hold', 1, { kind: 'seal', value: 'Hold' })
    } finally {
      before.close()
    }
    const after = openStore(path)
    try {
      const resumed = after.read('shift')
      assert.ok(resumed)
      assert.equal(resumed.ending?.title, 'Still on the Line')
      assert.equal(resumed.sequence, 2)
      assert.equal(resumed.proof[0].world.headline, 'Chamber incident')
      assert.equal(currentProof(resumed).world.headline, 'Test cancelled')
      const retry = after.confirm('shift', 'hold', 1, { kind: 'seal', value: 'Hold' })
      assert.equal(retry.kind, 'ok')
      assert.equal(retry.duplicate, true)
    } finally {
      after.close()
    }
  } finally {
    for (const suffix of ['', '-wal', '-shm']) rmSync(path + suffix, { force: true })
    rmdirSync(directory)
  }
})
