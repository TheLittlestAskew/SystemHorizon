import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { READING_GOAL, READING_PROMPTS, READING_STATUSES, READING_STATUS_LABELS, READING_YEAR, buildBoard, buildReadingEntry, localIsoDate, readingFromRow, readingProgress, readingToRow } from './readingBoard'
import './Reading.css'

// Self-contained on purpose: this view loads and writes its own table, so it can
// be moved or removed without touching App.jsx's data layer.

const EMPTY_FORM = { title: '', author: '', status: 'planned', finishedOn: '' }

function GoalMeter({ progress, known }) {
  const slots = Array.from({ length: progress.goal }, (_, index) => index < progress.read)
  return (
    <div className="reading-meter" role="img" aria-label={known ? `${progress.read} of ${progress.goal} books read` : 'Progress not loaded'}>
      {slots.map((filled, index) => (
        <i key={index} className={filled ? 'filled' : ''} />
      ))}
    </div>
  )
}

function TileEditor({ prompt, entry, saving, error, onSave, onRemove, onClose }) {
  const [form, setForm] = useState(
    entry
      ? {
          title: entry.title,
          author: entry.author ?? '',
          status: entry.status,
          finishedOn: entry.finishedOn ?? '',
        }
      : EMPTY_FORM,
  )
  const [confirmingRemove, setConfirmingRemove] = useState(false)

  function setStatus(status) {
    // Picking "Read" pre-fills today so the common case is one tap, not a date hunt.
    setForm((current) => ({
      ...current,
      status,
      finishedOn: status === 'read' ? current.finishedOn || localIsoDate() : '',
    }))
  }

  function submit(event) {
    event.preventDefault()
    onSave({ ...form, promptId: prompt.id })
  }

  return (
    <form className="reading-editor" onSubmit={submit} aria-label={`Book for ${prompt.label}`}>
      <div className="reading-editor-head">
        <div>
          <strong>{prompt.label}</strong>
          <small>{prompt.hint}</small>
        </div>
        <button type="button" className="reading-close" onClick={onClose} aria-label="Close without saving">
          Close
        </button>
      </div>
      <label>
        <span>Title</span>
        <input value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} placeholder="Book title" maxLength={300} autoFocus />
      </label>
      <label>
        <span>Author</span>
        <input value={form.author} onChange={(event) => setForm((current) => ({ ...current, author: event.target.value }))} placeholder="Optional" maxLength={200} />
      </label>
      <fieldset className="reading-status-picker">
        <legend>Status</legend>
        {READING_STATUSES.map((status) => (
          <button key={status} type="button" className={`reading-status-option ${status}${form.status === status ? ' active' : ''}`} aria-pressed={form.status === status} onClick={() => setStatus(status)}>
            {READING_STATUS_LABELS[status]}
          </button>
        ))}
      </fieldset>
      {form.status === 'read' && (
        <label>
          <span>Finished</span>
          <input
            type="date"
            value={form.finishedOn}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                finishedOn: event.target.value,
              }))
            }
          />
        </label>
      )}
      {error && (
        <p className="reading-error" role="alert">
          {error}
        </p>
      )}
      <div className="reading-editor-actions">
        <button type="submit" className="button coral" disabled={saving}>
          {saving ? 'Saving' : 'Save'}
        </button>
        {entry && !confirmingRemove && (
          <button type="button" className="button quiet" disabled={saving} onClick={() => setConfirmingRemove(true)}>
            Remove book
          </button>
        )}
        {entry && confirmingRemove && (
          <button type="button" className="button quiet reading-danger" disabled={saving} onClick={() => onRemove(entry)}>
            Yes, clear this tile
          </button>
        )}
      </div>
    </form>
  )
}

function Tile({ prompt, entry, disabled, onOpen }) {
  const status = entry?.status ?? 'open'
  return (
    <button type="button" className={`reading-tile ${status}`} disabled={disabled} onClick={() => onOpen(prompt.id)}>
      {entry ? (
        <>
          <span className="reading-tile-prompt">{prompt.label}</span>
          <strong>{entry.title}</strong>
          {entry.author && <small>{entry.author}</small>}
          <em className={`reading-badge ${entry.status}`}>
            {READING_STATUS_LABELS[entry.status]}
            {entry.status === 'read' && entry.finishedOn ? ` \u00b7 ${entry.finishedOn}` : ''}
          </em>
        </>
      ) : (
        <>
          <strong>{prompt.label}</strong>
          <small>{prompt.hint}</small>
        </>
      )}
    </button>
  )
}

export default function ReadingView() {
  const [entries, setEntries] = useState([])
  const [loadState, setLoadState] = useState('loading')
  const [loadError, setLoadError] = useState('')
  const [openPromptId, setOpenPromptId] = useState(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')

  useEffect(() => {
    let cancelled = false
    supabase
      .from('horizon_reading')
      .select('*')
      .eq('year', READING_YEAR)
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) {
          setLoadError(error.message || 'Unknown error')
          setLoadState('error')
          return
        }
        setEntries((data ?? []).map(readingFromRow))
        setLoadState('ready')
      })
    return () => {
      cancelled = true
    }
  }, [])

  function openTile(promptId) {
    setSaveError('')
    setOpenPromptId(promptId)
  }

  async function saveEntry(form) {
    const built = buildReadingEntry(form)
    if (!built.ok) {
      setSaveError(built.error)
      return
    }
    const existing = entries.find((entry) => entry.promptId === built.entry.promptId)
    setSaving(true)
    const row = readingToRow(built.entry)
    const query = existing ? supabase.from('horizon_reading').update(row).eq('id', existing.id).select().single() : supabase.from('horizon_reading').insert(row).select().single()
    const { data, error } = await query
    setSaving(false)
    // The editor stays open with the typed text intact on failure.
    if (error) {
      setSaveError(error.message || 'The book could not be saved.')
      return
    }
    const saved = readingFromRow(data)
    setEntries((current) => [...current.filter((entry) => entry.id !== saved.id), saved])
    setSaveError('')
    setOpenPromptId(null)
  }

  async function removeEntry(entry) {
    setSaving(true)
    const { error } = await supabase.from('horizon_reading').delete().eq('id', entry.id)
    setSaving(false)
    if (error) {
      setSaveError(error.message || 'The book could not be removed.')
      return
    }
    setEntries((current) => current.filter((candidate) => candidate.id !== entry.id))
    setSaveError('')
    setOpenPromptId(null)
  }

  const progress = readingProgress(entries)
  const board = buildBoard(entries)
  const canEdit = loadState === 'ready'

  return (
    <section className="reading-view" aria-labelledby="reading-heading">
      <header className="view-header">
        <div>
          <p className="eyebrow">Side quest / Reading</p>
          <h2 id="reading-heading">{READING_YEAR} reading board</h2>
          <p>
            {READING_PROMPTS.length} prompts, {READING_GOAL} books. Pick any tile, drop a book on it, mark it read when you finish.
          </p>
        </div>
      </header>

      {loadState === 'error' && (
        <p className="reading-error reading-load-error" role="alert">
          The board could not load, so tiles are read-only for now: {loadError}. If that names a missing table, the horizon_reading migration has not been applied yet.
        </p>
      )}

      <div className="reading-progress">
        <p className="reading-count">
          {/* No count is shown until the rows are actually loaded: a 0 that nothing measured would read as a real zero. */}
          <b>{canEdit ? progress.read : '\u2013'}</b>
          <i>/ {progress.goal}</i>
        </p>
        <div className="reading-progress-detail">
          <GoalMeter progress={progress} known={canEdit} />
          <p>
            {loadState === 'loading'
              ? 'Loading the board.'
              : loadState === 'error'
                ? 'Progress is unknown until the board loads.'
                : progress.met
                  ? `Goal met${progress.bonus ? `, plus ${progress.bonus} bonus` : ''}. Everything from here is extra credit.`
                  : `${progress.remaining} to go.`}
            {progress.reading > 0 && ` ${progress.reading} in progress.`}
            {progress.planned > 0 && ` ${progress.planned} planned.`}
          </p>
        </div>
      </div>

      {board.sections.map(({ group, tiles, read }) => (
        <section key={group.id} className="reading-section" aria-label={group.label}>
          <div className="instrument-heading">
            <span>{group.label}</span>
            <b>{canEdit ? `${read} of ${tiles.length} read` : `${tiles.length} prompts`}</b>
          </div>
          <ul className="reading-grid">
            {tiles.map(({ prompt, entry }) =>
              openPromptId === prompt.id ? (
                <li key={prompt.id} className="reading-cell open">
                  <TileEditor prompt={prompt} entry={entry} saving={saving} error={saveError} onSave={saveEntry} onRemove={removeEntry} onClose={() => setOpenPromptId(null)} />
                </li>
              ) : (
                <li key={prompt.id} className="reading-cell">
                  <Tile prompt={prompt} entry={entry} disabled={!canEdit} onOpen={openTile} />
                </li>
              ),
            )}
          </ul>
        </section>
      ))}

      {board.orphans.length > 0 && (
        <section className="reading-section" aria-label="Books under retired prompts">
          <div className="instrument-heading">
            <span>Retired prompts</span>
            <b>{board.orphans.length} still counted</b>
          </div>
          <ul className="reading-orphans">
            {board.orphans.map((entry) => (
              <li key={entry.id}>
                <strong>{entry.title}</strong>
                <small>
                  {entry.author ? `${entry.author} \u00b7 ` : ''}
                  {READING_STATUS_LABELS[entry.status] ?? entry.status} · filed under {entry.promptId}
                </small>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  )
}
