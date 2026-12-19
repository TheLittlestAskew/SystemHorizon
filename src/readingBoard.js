// The 2027 reading board: a fixed set of prompts, a goal smaller than the set,
// and one book per prompt. Plain data and pure functions (no JSX, no React, no
// Supabase import) so the board rules are assertable from node:test.
//
// Boundary, per docs/NORTH_STAR.md section 5: StoryGraph owns reading HISTORY.
// This board owns only which book Taylor chose to fill which prompt. It is a
// challenge card, not a second reading log.

export const READING_YEAR = 2027
export const READING_GOAL = 20

// Ordered worst-to-best so a status can be compared, and so the CHECK
// constraint in the migration and this list can be diffed by eye.
export const READING_STATUSES = ['planned', 'reading', 'read']

export const READING_STATUS_LABELS = {
  planned: 'Planned',
  reading: 'Reading',
  read: 'Read',
}

export const READING_GROUPS = [
  { id: 'fantasy', label: 'Fantasy' },
  { id: 'scifi', label: 'Sci-fi' },
  { id: 'horror', label: 'Horror' },
  { id: 'mystery', label: 'Mystery' },
  { id: 'flashback', label: 'Flashbacks' },
  { id: 'wild', label: 'Wild cards' },
]

// Prompt ids are stored in the database, so they are permanent: reword a label
// freely, but never rename or reuse an id once a book has been filed under it.
export const READING_PROMPTS = [
  {
    id: 'fantasy-epic',
    group: 'fantasy',
    label: 'A doorstopper epic',
    hint: 'Maps in the front, appendix in the back.',
  },
  {
    id: 'fantasy-cozy',
    group: 'fantasy',
    label: 'Cozy fantasy',
    hint: 'Low stakes, good tea.',
  },
  {
    id: 'fantasy-heist',
    group: 'fantasy',
    label: 'A heist or a crew of thieves',
    hint: 'Somebody has a plan. It will not survive chapter ten.',
  },
  {
    id: 'fantasy-retelling',
    group: 'fantasy',
    label: 'Myth or fairy tale retold',
    hint: 'An old story told by someone it was never about.',
  },
  {
    id: 'fantasy-school',
    group: 'fantasy',
    label: 'A magic school or dark academia',
    hint: 'Tuition is paid in secrets.',
  },

  {
    id: 'scifi-space-opera',
    group: 'scifi',
    label: 'Space opera',
    hint: 'Big ships, bigger feelings.',
  },
  {
    id: 'scifi-first-contact',
    group: 'scifi',
    label: 'First contact',
    hint: 'We are not alone, and it is awkward.',
  },
  {
    id: 'scifi-time',
    group: 'scifi',
    label: 'Time travel or a time loop',
    hint: 'Read it twice. Technically you already have.',
  },
  {
    id: 'scifi-ai',
    group: 'scifi',
    label: 'Robots or AI',
    hint: 'The narrator may be one.',
  },
  {
    id: 'scifi-after',
    group: 'scifi',
    label: 'After the end of the world',
    hint: 'Dystopia or post-apocalypse.',
  },

  {
    id: 'horror-house',
    group: 'horror',
    label: 'A haunted house',
    hint: 'The house always has an opinion.',
  },
  {
    id: 'horror-gothic',
    group: 'horror',
    label: 'Gothic',
    hint: 'A manor, a secret, weather.',
  },
  {
    id: 'horror-folk',
    group: 'horror',
    label: 'Folk horror',
    hint: 'The village is very welcoming.',
  },
  {
    id: 'horror-short',
    group: 'horror',
    label: 'A novella under 200 pages',
    hint: 'One sitting, lights on.',
  },
  {
    id: 'horror-classic',
    group: 'horror',
    label: 'A horror classic you skipped',
    hint: 'The one everybody assumes you have read.',
  },

  {
    id: 'mystery-locked-room',
    group: 'mystery',
    label: 'Locked room or closed circle',
    hint: 'Nobody in, nobody out.',
  },
  {
    id: 'mystery-cozy',
    group: 'mystery',
    label: 'Cozy mystery',
    hint: 'A body, a bakery, a cat.',
  },
  {
    id: 'mystery-series',
    group: 'mystery',
    label: 'Book one of a detective series',
    hint: 'Meet the detective before the baggage.',
  },
  {
    id: 'mystery-golden-age',
    group: 'mystery',
    label: 'A Golden Age classic',
    hint: 'Christie, Sayers, and company.',
  },
  {
    id: 'mystery-crossover',
    group: 'mystery',
    label: 'A mystery wearing another genre',
    hint: 'A detective in space, a murder with magic.',
  },

  {
    id: 'flashback-reread',
    group: 'flashback',
    label: 'Reread a childhood favorite',
    hint: 'See if it holds up. See if you do.',
  },
  {
    id: 'flashback-series',
    group: 'flashback',
    label: 'Back into a series you loved as a kid',
    hint: 'Any book in it counts.',
  },
  {
    id: 'flashback-author',
    group: 'flashback',
    label: 'A childhood author, a book you missed',
    hint: 'Same voice, new story.',
  },
  {
    id: 'flashback-school',
    group: 'flashback',
    label: 'Assigned in school, second chance',
    hint: 'No essay due this time.',
  },
  {
    id: 'flashback-library',
    group: 'flashback',
    label: 'The one you kept checking out',
    hint: 'The library card remembers.',
  },

  {
    id: 'wild-recommended',
    group: 'wild',
    label: 'Somebody else picked it',
    hint: 'A recommendation you actually take.',
  },
  {
    id: 'wild-favorite-author',
    group: 'wild',
    label: 'New book by a favorite author',
    hint: 'Preorder energy.',
  },
  {
    id: 'wild-cover',
    group: 'wild',
    label: 'Judged by its cover',
    hint: 'On purpose.',
  },
  {
    id: 'wild-oldest-tbr',
    group: 'wild',
    label: 'Longest on the to-read pile',
    hint: 'It has waited long enough.',
  },
  {
    id: 'wild-adaptation',
    group: 'wild',
    label: 'Read it, then watch it',
    hint: 'A book with a movie or show attached.',
  },
  {
    id: 'wild-award',
    group: 'wild',
    label: 'An award winner in one of your four',
    hint: 'Hugo, Nebula, Bram Stoker, or Edgar.',
  },
  {
    id: 'wild-debut',
    group: 'wild',
    label: 'A debut',
    hint: 'Somebody\u2019s first book.',
  },
  {
    id: 'wild-2027',
    group: 'wild',
    label: 'Published in 2027',
    hint: 'Fresh off the press.',
  },
  {
    id: 'wild-campaign',
    group: 'wild',
    label: 'Would make a great campaign',
    hint: 'You can already see the session zero.',
  },
  {
    id: 'wild-free',
    group: 'wild',
    label: 'Free space',
    hint: 'Anything. No justification required.',
  },
]

const TITLE_MAX = 300
const AUTHOR_MAX = 200
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

function isRealIsoDate(value) {
  if (!ISO_DATE.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

// Turns raw form input into an entry, or says exactly why it cannot.
// Returns { ok: true, entry } or { ok: false, error }.
export function buildReadingEntry(form, prompts = READING_PROMPTS, year = READING_YEAR) {
  if (!form || typeof form !== 'object') return { ok: false, error: 'Nothing to save.' }
  if (!prompts.some((prompt) => prompt.id === form.promptId)) return { ok: false, error: 'That prompt is not on this board.' }
  const title = String(form.title ?? '').trim()
  if (!title) return { ok: false, error: 'Give the book a title first.' }
  if (title.length > TITLE_MAX)
    return {
      ok: false,
      error: `Title is too long (limit ${TITLE_MAX} characters).`,
    }
  const author = String(form.author ?? '').trim()
  if (author.length > AUTHOR_MAX)
    return {
      ok: false,
      error: `Author is too long (limit ${AUTHOR_MAX} characters).`,
    }
  const status = form.status ?? 'planned'
  if (!READING_STATUSES.includes(status)) return { ok: false, error: 'Pick planned, reading, or read.' }
  const finishedRaw = String(form.finishedOn ?? '').trim()
  if (finishedRaw && !isRealIsoDate(finishedRaw)) return { ok: false, error: 'The finished date is not a real date.' }
  // A finish date only means something on a finished book. Dropping it here
  // (rather than rejecting) lets "Read" flip back to "Reading" in one tap.
  const finishedOn = status === 'read' && finishedRaw ? finishedRaw : null
  return {
    ok: true,
    entry: {
      year,
      promptId: form.promptId,
      title,
      author: author || null,
      status,
      finishedOn,
    },
  }
}

export function readingToRow(entry) {
  return {
    year: entry.year,
    prompt_id: entry.promptId,
    title: entry.title,
    author: entry.author ?? null,
    status: entry.status,
    finished_on: entry.finishedOn ?? null,
  }
}

export function readingFromRow(row) {
  return {
    id: row.id,
    year: row.year,
    promptId: row.prompt_id,
    title: row.title,
    author: row.author ?? null,
    status: row.status,
    finishedOn: row.finished_on ?? null,
  }
}

// Joins the fixed prompts to the saved entries. An entry whose prompt id is no
// longer on the board is returned in `orphans` instead of being dropped, so a
// retired prompt can never silently hide a book that was read.
export function buildBoard(entries = [], prompts = READING_PROMPTS, groups = READING_GROUPS) {
  const byPrompt = new Map()
  for (const entry of entries) byPrompt.set(entry.promptId, entry)
  const known = new Set(prompts.map((prompt) => prompt.id))
  const sections = groups.map((group) => {
    const tiles = prompts.filter((prompt) => prompt.group === group.id).map((prompt) => ({ prompt, entry: byPrompt.get(prompt.id) ?? null }))
    return {
      group,
      tiles,
      read: tiles.filter((tile) => tile.entry?.status === 'read').length,
    }
  })
  return {
    sections,
    orphans: entries.filter((entry) => !known.has(entry.promptId)),
  }
}

// Counts every saved entry, orphans included: a book read under a retired
// prompt was still read.
export function readingProgress(entries = [], goal = READING_GOAL) {
  const count = (status) => entries.filter((entry) => entry.status === status).length
  const read = count('read')
  const safeGoal = Number.isInteger(goal) && goal > 0 ? goal : 0
  return {
    read,
    reading: count('reading'),
    planned: count('planned'),
    goal: safeGoal,
    remaining: Math.max(safeGoal - read, 0),
    bonus: Math.max(read - safeGoal, 0),
    met: safeGoal > 0 && read >= safeGoal,
  }
}

// Today's date in the reader's own time zone. `toISOString()` reports UTC, so a
// book finished at 9pm Eastern would be stamped with tomorrow's date.
export function localIsoDate(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}
