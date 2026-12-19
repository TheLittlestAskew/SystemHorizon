import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  READING_GOAL,
  READING_GROUPS,
  READING_PROMPTS,
  READING_STATUSES,
  READING_STATUS_LABELS,
  READING_YEAR,
  buildBoard,
  buildReadingEntry,
  localIsoDate,
  readingFromRow,
  readingProgress,
  readingToRow,
} from './readingBoard.js'

const entry = (promptId, status = 'read', extra = {}) => ({ id: promptId, year: READING_YEAR, promptId, title: `Book for ${promptId}`, author: null, status, finishedOn: null, ...extra })

// --- the board itself -------------------------------------------------------

test('the board offers more prompts than the goal, so there is always a choice', () => {
  assert.equal(READING_GOAL, 20)
  assert.ok(READING_PROMPTS.length > READING_GOAL, `${READING_PROMPTS.length} prompts cannot beat a goal of ${READING_GOAL}`)
})

test('prompt ids are unique, and every prompt sits in a real group', () => {
  const ids = READING_PROMPTS.map((prompt) => prompt.id)
  assert.equal(new Set(ids).size, ids.length)
  const groups = new Set(READING_GROUPS.map((group) => group.id))
  for (const prompt of READING_PROMPTS) assert.ok(groups.has(prompt.group), `${prompt.id} points at missing group ${prompt.group}`)
})

test('every group has prompts, and every prompt has a label and a hint', () => {
  for (const group of READING_GROUPS)
    assert.ok(
      READING_PROMPTS.some((prompt) => prompt.group === group.id),
      `${group.label} is empty`,
    )
  for (const prompt of READING_PROMPTS) {
    assert.ok(prompt.label.trim(), `${prompt.id} has no label`)
    assert.ok(prompt.hint.trim(), `${prompt.id} has no hint`)
  }
})

test('the four requested genres, the flashbacks, and both named fun prompts are on the board', () => {
  for (const group of ['fantasy', 'scifi', 'horror', 'mystery', 'flashback'])
    assert.ok(
      READING_GROUPS.some((candidate) => candidate.id === group),
      `${group} missing`,
    )
  for (const id of ['wild-recommended', 'wild-favorite-author', 'flashback-reread'])
    assert.ok(
      READING_PROMPTS.some((prompt) => prompt.id === id),
      `${id} missing`,
    )
})

test('every status has a label', () => {
  assert.deepEqual(Object.keys(READING_STATUS_LABELS).sort(), [...READING_STATUSES].sort())
})

// --- the migration and the code agree ---------------------------------------

test('the migration allows exactly the statuses the code can write, and prompt ids fit its length check', () => {
  const dir = fileURLToPath(new URL('../supabase/migrations/', import.meta.url))
  const file = readdirSync(dir).find((name) => name.endsWith('_create_horizon_reading.sql'))
  assert.ok(file, 'the horizon_reading migration file is missing')
  const sql = readFileSync(dir + file, 'utf8')
  const match = sql.match(/status in \(([^)]*)\)/)
  assert.ok(match, 'no status CHECK found in the migration')
  const allowed = match[1].split(',').map((value) => value.trim().replace(/'/g, ''))
  assert.deepEqual(allowed, READING_STATUSES)
  const limit = Number(sql.match(/char_length\(trim\(prompt_id\)\) between 1 and (\d+)/)?.[1])
  assert.ok(limit > 0, 'no prompt_id length CHECK found in the migration')
  for (const prompt of READING_PROMPTS) assert.ok(prompt.id.length <= limit, `${prompt.id} is longer than the column allows`)
})

// --- buildReadingEntry ------------------------------------------------------

test('a valid form becomes a trimmed entry for the board year', () => {
  const result = buildReadingEntry({ promptId: 'wild-free', title: '  Piranesi  ', author: ' Susanna Clarke ', status: 'read', finishedOn: '2027-02-28' })
  assert.deepEqual(result, { ok: true, entry: { year: 2027, promptId: 'wild-free', title: 'Piranesi', author: 'Susanna Clarke', status: 'read', finishedOn: '2027-02-28' } })
})

test('status defaults to planned, and a blank author becomes null', () => {
  const result = buildReadingEntry({ promptId: 'wild-free', title: 'X', author: '   ' })
  assert.equal(result.entry.status, 'planned')
  assert.equal(result.entry.author, null)
})

test('empty and whitespace-only titles are rejected with a reason', () => {
  for (const title of ['', '   ', undefined, null]) {
    const result = buildReadingEntry({ promptId: 'wild-free', title })
    assert.equal(result.ok, false)
    assert.match(result.error, /title/i)
  }
})

test('over-limit title and author are rejected, at-limit ones pass', () => {
  assert.equal(buildReadingEntry({ promptId: 'wild-free', title: 'a'.repeat(300) }).ok, true)
  assert.equal(buildReadingEntry({ promptId: 'wild-free', title: 'a'.repeat(301) }).ok, false)
  assert.equal(buildReadingEntry({ promptId: 'wild-free', title: 'a', author: 'b'.repeat(200) }).ok, true)
  assert.equal(buildReadingEntry({ promptId: 'wild-free', title: 'a', author: 'b'.repeat(201) }).ok, false)
})

test('an unknown prompt, an unknown status, and a missing form are all rejected', () => {
  assert.equal(buildReadingEntry({ promptId: 'not-a-prompt', title: 'X' }).ok, false)
  assert.equal(buildReadingEntry({ promptId: 'wild-free', title: 'X', status: 'abandoned' }).ok, false)
  assert.equal(buildReadingEntry(null).ok, false)
  assert.equal(buildReadingEntry(undefined).ok, false)
})

test('impossible and malformed finish dates are rejected', () => {
  for (const finishedOn of ['2027-02-30', '2027-13-01', '02/28/2027', '2027-2-8', 'soon']) {
    const result = buildReadingEntry({ promptId: 'wild-free', title: 'X', status: 'read', finishedOn })
    assert.equal(result.ok, false, `${finishedOn} should not pass`)
  }
  assert.equal(buildReadingEntry({ promptId: 'wild-free', title: 'X', status: 'read', finishedOn: '2028-02-29' }).ok, true, 'leap day is real')
})

test('a finish date is kept only on a read book, matching the database constraint', () => {
  for (const status of ['planned', 'reading']) {
    assert.equal(buildReadingEntry({ promptId: 'wild-free', title: 'X', status, finishedOn: '2027-03-01' }).entry.finishedOn, null)
  }
  assert.equal(buildReadingEntry({ promptId: 'wild-free', title: 'X', status: 'read' }).entry.finishedOn, null, 'read without a date is allowed')
})

// --- row mapping ------------------------------------------------------------

test('an entry survives the round trip to a row and back', () => {
  const original = { year: 2027, promptId: 'horror-folk', title: 'Harvest Home', author: 'Thomas Tryon', status: 'read', finishedOn: '2027-10-31' }
  const row = readingToRow(original)
  assert.deepEqual(row, { year: 2027, prompt_id: 'horror-folk', title: 'Harvest Home', author: 'Thomas Tryon', status: 'read', finished_on: '2027-10-31' })
  assert.deepEqual(readingFromRow({ id: 'abc', ...row }), { id: 'abc', ...original })
})

test('readingToRow never sends id or owner: the database assigns both', () => {
  const row = readingToRow({ id: 'x', owner: 'y', year: 2027, promptId: 'wild-free', title: 'T', status: 'planned' })
  assert.ok(!('id' in row) && !('owner' in row))
  assert.equal(row.author, null)
  assert.equal(row.finished_on, null)
})

// --- buildBoard -------------------------------------------------------------

test('an empty board has every prompt open, in group order, and no orphans', () => {
  const board = buildBoard([])
  assert.deepEqual(
    board.sections.map((section) => section.group.id),
    READING_GROUPS.map((group) => group.id),
  )
  assert.equal(board.sections.flatMap((section) => section.tiles).length, READING_PROMPTS.length)
  assert.ok(board.sections.every((section) => section.read === 0 && section.tiles.every((tile) => tile.entry === null)))
  assert.deepEqual(board.orphans, [])
})

test('an entry lands on its own tile, and only read books count toward a section', () => {
  const board = buildBoard([entry('horror-folk', 'read'), entry('horror-gothic', 'reading'), entry('wild-free', 'planned')])
  const horror = board.sections.find((section) => section.group.id === 'horror')
  assert.equal(horror.read, 1)
  assert.equal(horror.tiles.find((tile) => tile.prompt.id === 'horror-folk').entry.status, 'read')
  assert.equal(horror.tiles.find((tile) => tile.prompt.id === 'horror-house').entry, null)
  assert.equal(board.sections.find((section) => section.group.id === 'wild').read, 0)
})

test('an entry under a retired prompt is surfaced as an orphan, never dropped', () => {
  const board = buildBoard([entry('retired-prompt', 'read')])
  assert.equal(board.orphans.length, 1)
  assert.equal(board.orphans[0].promptId, 'retired-prompt')
})

// --- readingProgress --------------------------------------------------------

test('no entries: zero read, the whole goal remaining, not met', () => {
  assert.deepEqual(readingProgress([]), { read: 0, reading: 0, planned: 0, goal: 20, remaining: 20, bonus: 0, met: false })
  assert.deepEqual(readingProgress(), readingProgress([]))
})

test('only read books move the count; planned and reading are tallied separately', () => {
  const progress = readingProgress([entry('a', 'read'), entry('b', 'read'), entry('c', 'reading'), entry('d', 'planned'), entry('e', 'planned')])
  assert.deepEqual({ read: progress.read, reading: progress.reading, planned: progress.planned, remaining: progress.remaining }, { read: 2, reading: 1, planned: 2, remaining: 18 })
})

test('exactly at goal is met with no bonus; past it, remaining stays zero and bonus counts the extras', () => {
  const books = (count) => Array.from({ length: count }, (_, index) => entry(`p${index}`, 'read'))
  assert.deepEqual(readingProgress(books(19)).met, false)
  const atGoal = readingProgress(books(20))
  assert.deepEqual({ met: atGoal.met, remaining: atGoal.remaining, bonus: atGoal.bonus }, { met: true, remaining: 0, bonus: 0 })
  const past = readingProgress(books(23))
  assert.deepEqual({ met: past.met, remaining: past.remaining, bonus: past.bonus }, { met: true, remaining: 0, bonus: 3 })
})

test('a book read under a retired prompt still counts toward the goal', () => {
  assert.equal(readingProgress([entry('retired-prompt', 'read')]).read, 1)
})

test('a nonsense goal reports zero and never claims the goal is met', () => {
  for (const goal of [0, -5, 2.5, NaN, null, '20']) {
    const progress = readingProgress([entry('a', 'read')], goal)
    assert.equal(progress.goal, 0)
    assert.equal(progress.met, false)
  }
})

// --- localIsoDate -----------------------------------------------------------

test('localIsoDate uses local calendar fields and zero-pads them', () => {
  assert.equal(localIsoDate(new Date(2027, 0, 5, 23, 59)), '2027-01-05')
  assert.equal(localIsoDate(new Date(2027, 11, 31, 0, 0)), '2027-12-31')
  assert.match(localIsoDate(), /^\d{4}-\d{2}-\d{2}$/)
})
