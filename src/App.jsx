import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './supabase'
import { jobPipeline } from './jobPipeline'
import { JOB_ACCESS, jobAccessState } from './jobAccess'
import { NO_PROJECT, isProjectChange, normalizeProjectSelection, taskProjectOptions } from './taskProject'
import { PROMOTION, canTogglePromotion, nextPromotionState, promotionLabel } from './promotion'
import { SOURCE_GOOGLE, describeSync, reconcileGoogleEvents } from './googleCalendar'
import { fetchGoogleEvents, requestAccessToken } from './googleSync'
import { navGroups, navUtilityItems, defaultOpenNavGroups } from './navConfig'
import { CAPACITY_OPTIONS, capacityAgeLabel, capacityToRow, captureBodyError, captureFromRow, captureToRow, nowFromRow, nowToRow, pendingCaptures, resolveCapacity, resolveNow, routeCapturePatch } from './homeState'
import { A_RATED_STATUS, SEVERITY, UNREPORTED_STATUS, buildNeedsAttention, gdolWeekEnding, gdolWeekWindow, inGdolWindow, repoStatusFlags, shiftDays, systemStatus } from './needsAttention'
import { buildTimeline, compareEvents } from './timeline'
import { cycleReading } from './cycle'
import { syncStatus } from './syncStatus'
import { ARCHIVE_REPOS, filterArchive, parseHandoffEntries, sortArchive } from './archive'
import { rankActiveWork } from './activeWork'
import { buildFieldStatus } from './fieldStatus'
import { AREA_ORDER } from './areas'
import { activityFromRow, calendarSyncedActivity, captureAddedActivity, eventAddedActivity, projectAddedActivity, registryResyncedActivity, taskCreatedActivity, taskDeletedActivity, taskFlaggedActivity, taskLinkedActivity, taskStatusActivity } from './activityLog'
import WarRoomView from './WarRoomView'
import ReadingView from './ReadingView'
import PulseView from './PulseView'
import './App.css'

// Minimal line icons, hand-drawn in a thin-stroke/rounded-terminal style (not
// copied from any licensed set) - one per nav item, 24x24 viewBox, currentColor
// stroke so they pick up the existing nav-item/active color rules for free.
const navIcons = {
  Horizon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="11" r="5" /><line x1="3" y1="18" x2="21" y2="18" /></svg>,
  Projects: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" /></svg>,
  Flow: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="4" height="14" rx="1" /><rect x="10" y="5" width="4" height="9" rx="1" /><rect x="17" y="5" width="4" height="12" rx="1" /></svg>,
  // A pulse trace: what has moved, and what has flatlined.
  Pulse: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12h4l3-7 4 14 3-7h6" /></svg>,
  Calendar: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="16" rx="2" /><line x1="3" y1="10" x2="21" y2="10" /><line x1="8" y1="3" x2="8" y2="7" /><line x1="16" y1="3" x2="16" y2="7" /></svg>,
  Career: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="8" width="18" height="12" rx="2" /><path d="M8 8V6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /><line x1="3" y1="13" x2="21" y2="13" /></svg>,
  Mirrors: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 11a8 8 0 0 0-14.9-3.5" /><path d="M4 5v4h4" /><path d="M4 13a8 8 0 0 0 14.9 3.5" /><path d="M20 19v-4h-4" /></svg>,
  Archive: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M3 8l3-4h12l3 4" /><rect x="3" y="8" width="18" height="12" rx="1" /><line x1="3" y1="8" x2="21" y2="8" /></svg>,
  Swift: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="7" cy="18" r="2.4" /><circle cx="17" cy="16" r="2.4" /><path d="M9.4 18V6l10-2v12" /></svg>,
  Travel: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M22 2L11 13" /><path d="M22 2l-7 20-4-9-9-4 20-7z" /></svg>,
  'War Room': <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6l8-4z" /></svg>,
  // An open book, same thin-stroke vocabulary as the rest.
  Reading: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 6c-2-1.4-5-2-8-2v14c3 0 6 .6 8 2 2-1.4 5-2 8-2V4c-3 0-6 .6-8 2z" /><line x1="12" y1="6" x2="12" y2="20" /></svg>,
}

// One nav button, shared by the pinned Calendar utility and every area group so
// the two render paths can never drift apart.
function NavItem({ label, activeView, onSelect }) {
  const active = activeView === label || (activeView === 'ProjectDetail' && label === 'Projects')
  return <button className={active ? 'nav-item active' : 'nav-item'} type="button" aria-current={active ? 'page' : undefined} onClick={() => onSelect(label)}><span className="nav-icon" aria-hidden="true">{navIcons[label]}</span><b>{label}</b></button>
}

// Section order for the registry: the machine, the live Aftermath stack, the
// campaign vaults underneath it, the just-for-fun stuff, the job hunt, then
// raw skill-building. AREA_ORDER below drives the actual grouping.
const initialProjects = [
  { id: 'system-horizon', repoNames: ['SystemHorizon'], name: 'System Horizon', area: 'Ops & Infra', kind: 'app', status: 'Active', health: 'Green', tone: 'cyan', metric: '10/10 nav views live', signal: 90, summary: 'The cross-device control panel for projects, return points, tasks, and the next true thing — full dark canvas across every view.', nextAction: 'Set up the changedetection.io flight-price watch for Travel (see HANDOFF) — not urgent until early November.', details: ['Full-dark visual rollout shipped across all 10 nav views.', 'War Room (Fantasy Football draft board) merged in as nav item 10.', 'Calendar rebuilt to a 3-column Agenda layout plus a Month grid toggle.', 'Mirror-freshness and Swiftwatch sync scripts verified end-to-end via Task Scheduler.', 'Backlog ideas from Codex, none built yet: grocery price comparison page, desktop brain-dump capture widget, private prescription/refill tracker, family gift-idea notes.'] },
  { id: 'septentrion', repoNames: ['septentrion'], name: 'Septentrion / Observatory', area: 'Ops & Infra', kind: 'app + vault', status: 'Active', health: 'Green', tone: 'cyan', metric: '5 panels · daily 07:30 task', signal: 88, summary: 'The mind palace: a Return Point that stays current from every repo handoff.', nextAction: 'Choose the jobs-Supabase connection and finish the HTML Embed path.', details: ['5 operational panels are shipped.', 'Daily generator task is scheduled for 07:30.', 'Repo feeds need a freshness check on the eventual live page.'] },
  { id: 'rectrix-caedere', repoNames: ['rectrixcaedere'], name: 'Rectrix Caedere', area: 'Aftermath', kind: 'app + content', status: 'Active', health: 'Green', tone: 'cyan', metric: 'Live site + roll dashboard', signal: 86, summary: 'Campaign, public brand system, and the flagship creative-data product at rectrixcaedere.com.', nextAction: 'Confirm the latest roll-sync health and surface its freshness.', details: ['Oracle-deck product concept and brand assets belong here.', 'The historic prop-types black-screen bug is resolved.', 'Canonical name: campaign + brand + public site.'] },
  { id: 'aftermath-meridian', repoNames: ['aftermath-atlas'], name: 'Aftermath Meridian', area: 'Aftermath', parentName: 'Rectrix Caedere', kind: 'app', status: 'Active', health: 'Yellow', tone: 'coral', metric: 'Spread · Court · Orrery', signal: 42, summary: 'The live roll-analytics website behind Rectrix Caedere and Dimension 20 data.', nextAction: 'Reconcile the diverged branch and six orphaned remote migrations.', details: ['Open: seed.sql line-30 quoting bug.', 'Browser extension is part of the product.', 'Aftermath Atlas is the Supabase data layer, not a duplicate project.'] },
  { id: 'dimension-20', name: 'Dimension 20 pipeline', area: 'Aftermath', kind: 'automation + archive', status: 'Active', health: 'Yellow', tone: 'coral', metric: 'Episode 1 proven · 2–17 pending', signal: 39, summary: 'A high-volume transcript-to-session-note pipeline feeding the Aftermath Atlas data layer.', nextAction: 'Process Episodes 2–17, then establish the campaign progress matrix.', details: ['24 campaigns and 225 transcripts are imported.', 'Reconciliation policy needs visible source notes.', 'Writes to Aftermath Atlas.'] },
  // skitl_vault, not sitl_vault: renamed in the 2026-10-02 SKITL rename. The
  // mirror-freshness collector has written `skitl_vault` daily since its config
  // was repointed on 2026-10-01. A `sitl_vault` row frozen at 2026-08-24 may
  // still sit in horizon_repo_health: the collector upserts and never prunes,
  // so a renamed repo leaves its old row behind. It is an orphan, not a sign
  // the collector stopped.
  { id: 'sitl', repoNames: ['skitl_vault'], name: 'Sky Is The Limit', area: 'Undercroft', kind: 'automation + archive', status: 'Active', health: 'Green', tone: 'cyan', metric: 'mp3 → note → approve', signal: 91, summary: 'The transcription pipeline that turns campaign audio into approved session notes.', nextAction: 'Check watcher status and clear the pending-approvals queue.', details: ['AssemblyAI custom spelling is part of the pipeline.', 'The scheduled watcher auto-starts.', 'This is the pattern cloned for Dimension 20.'] },
  { id: 'flowers-forget', repoNames: ['wtff_vault'], name: 'Where The Flowers Forget', area: 'Undercroft', kind: 'archive', status: 'Paused', health: 'Yellow', tone: 'violet', metric: 'Season 02 integrated', signal: 48, summary: 'Campaign archive of transcripts, session notes, and roll logs.', nextAction: 'Keep the archive parked until the next season or import needs attention.', details: ['Season 02 is integrated into Aftermath Meridian.', 'Best future view: processed-versus-pending episode progress.', 'No live pipeline is needed while paused.'] },
  { id: 'ashfall-britannia', repoNames: ['ashfall_vault'], name: 'Ashfall Britannia', area: 'Undercroft', kind: 'archive', status: 'Active', health: 'Green', tone: 'cyan', metric: 'Player journal', signal: 76, summary: 'A campaign vault framed as your player journal, not campaign operations.', nextAction: 'Add the most recent session and character-note return point.', details: ['Your role is Player.', 'Taylor (DM) is a different Taylor.', 'Keep the page lighter than the analytics projects.'] },
  { id: 'pacts-power', repoNames: ['pacts_power_vault'], name: 'Pacts & Power', area: 'Undercroft', kind: 'archive', status: 'Paused', health: 'Idle', tone: 'violet', metric: 'Vault synced', signal: 22, summary: 'A settled campaign vault with its audio cleanup and sync work complete.', nextAction: 'Leave parked unless the campaign resumes or retrieval is needed.', details: ['PAT → GCM sync work is complete.', 'No dashboard tile until it is active again.', 'This is a minimal archive, not a live system.'] },
  { id: 'invisible-string-theory', name: 'Invisible String Theory', area: 'Sidequests', kind: 'intel', status: 'Active', health: 'Green', tone: 'cyan', metric: 'Signals + merch watch', signal: 79, summary: 'A Taylor Swift intelligence project for Easter eggs, merch, and evidence-backed next-move predictions.', nextAction: 'Review the newest Swiftwatch detection against the prediction log.', details: ['Signal library includes song-title source notes.', 'Merch tracker separates available, wishlist, and owned.', 'Swiftwatch is the sensor; this is the analyst.'] },
  { id: 'swiftwatch', name: 'Swiftwatch', area: 'Sidequests', parentName: 'Invisible String Theory', kind: 'intel / monitor', status: 'Active', health: 'Green', tone: 'cyan', metric: '2 watches · chain verified', signal: 90, summary: 'A local change-detection monitor for the Taylor Swift store and taylorswift.com.', nextAction: 'Automated via Task Scheduler — spot-check the next detection cycle looks clean.', details: ['Store checks every 30 minutes; site checks every 2 hours.', 'changedetection → Apprise → ntfy → BurntToast verified and Task Scheduler-registered.', 'Duplicate-toast bug was fixed.'] },
  { id: 'fantasy-football', name: 'Fantasy Football', area: 'Sidequests', kind: 'app + learning', status: 'Active', health: 'Green', tone: 'cyan', metric: 'Draft complete · War Room live in SH (nav 10)', signal: 85, summary: 'A 20-team PPR league tracker and draft-day command center, now folded into System Horizon as the War Room.', nextAction: 'Track season activity — trades, waivers, standings — now that the draft is behind you.', details: ['War Room merged into System Horizon as nav item 10: draft board, ESPN live sync, CSV import, per-player notes.', '20-team snake draft completed 8/29; seat 9 = "Hits Different" (you).', 'ESPN cookie rotated 9/1 after a plaintext exposure, reverified live against the API.', 'Draft state lives in localStorage by design — single-device and latency-critical, a documented exception to the usual Supabase-everything rule.'] },
  { id: 'career-ops', repoNames: ['taylorritchie'], name: 'Resume & Job Hunting', area: 'Career', kind: 'automation', status: 'Active', health: 'Green', tone: 'cyan', metric: 'Tracker + weekly discovery', signal: 84, summary: 'The job-search command center: applications, resume variants, compliance, and next moves.', nextAction: 'Check this week’s three GA DOL work-search contacts.', details: ['Funnel: Discovered → Applied → Interview → Offer.', 'Recent scores include MAVEN 94% and NDI 84%.', 'Sunday and Friday GDOL toasts support the deadline.'] },
  { id: 'storybook-resume', name: 'Storybook Resume', area: 'Career', kind: 'app', status: 'Idea', health: 'Idle', tone: 'violet', metric: '9 scenes · 0/10 built', signal: 0, summary: 'A scroll-snap resume built as a career journey, with an Among Trees design DNA.', nextAction: 'Choose the first of the committed ten build tasks when capacity opens.', details: ['The nine-scene storyboard exists.', 'The 10-task plan is committed.', 'Nothing is built yet, so this stays out of Horizon.'] },
  { id: 'nonprofit-power-platform', repoNames: ['nonprofit-power-platform-ecosystem'], name: 'Nonprofit Power Platform', area: 'Career', kind: 'content / case study', status: 'Paused', health: 'Yellow', tone: 'coral', metric: '129 sanitized tr_ tables', signal: 55, summary: 'A public-safe case study of a six-area Power Platform build, designed without exposing private source data.', nextAction: 'Review the unmerged branches and decide whether to finish the public case-study merge.', details: ['Public repo contains zero PII.', 'Source-private and public-sanitized work stay separated.', 'This is for hiring-manager review, not a live operations tile.'] },
  { id: 'learn-javascript', name: 'Learn JavaScript', area: 'Learning', kind: 'learning', status: 'Active', health: 'Idle', tone: 'violet', metric: 'Ongoing skill track', signal: 30, summary: 'The deliberate JavaScript practice track behind the apps you are learning to build and maintain.', nextAction: 'Log the next concept or exercise as a visible return point.', details: ['Self-rated as beginner, with strong editing and systems instincts.', 'Future view: concepts learned, exercises, and consistency.', 'Optional home tile only if a study streak becomes useful.'] },
]

// Fixed section order for the registry list. Anything with an area outside
// this list (e.g. a freshly added project still at the default 'Unsorted')
// renders in its own trailing section instead of being dropped.
// Moved to src/areas.js in M12 so PulseView can share one definition; importing
// it back from App.jsx would be circular. Re-exported here is deliberate: the
// three existing uses below read unchanged.

// One-line description shown on each area card. Areas outside this map (e.g.
// a freshly added 'Unsorted' project) just get a generic fallback line.
const AREA_META = {
  'Ops & Infra': 'The machine that runs everything else.',
  'Aftermath': 'The live stack — brand, app, and data layer.',
  'Undercroft': 'Campaign vaults, and the pipeline that feeds them.',
  'Sidequests': 'Off the clock. Still worth tracking.',
  'Career': 'The job-search command center.',
  'Learning': 'Deliberate practice, no deadline.',
}

function projectFromRow(row) {
  // repoNames defaults to [] rather than null so every consumer can treat it as
  // a list. "No repo linked" is then a length check, not a null check.
  return { id: row.id, name: row.name, area: row.area, parentName: row.parent_name ?? null, kind: row.kind ?? 'project', status: row.status, health: row.health, tone: row.health === 'Green' ? 'cyan' : row.health === 'Yellow' || row.health === 'Red' ? 'coral' : 'violet', metric: row.metric_value ?? 'No metric yet', signal: row.signal ?? 0, summary: row.description ?? 'No description yet.', nextAction: row.next_action ?? 'Choose the next honest move.', details: row.notes ?? [], lastActivity: row.last_activity ?? null, repoNames: row.repo_names ?? [] }
}

function projectToRow(project) {
  // last_activity is omitted on purpose. It defaults to now() on insert, and
  // leaving it out of the payload means re-running the registry seed no longer
  // overwrites every row with the same timestamp, which is what flattened it.
  // M12: repo_names rides the existing Re-sync registry path, so the project <->
  // repo link is populated by machinery that already exists (section 6 GREEN).
  // A project with no repo sends null rather than [], so "never set" and
  // "deliberately empty" stay distinguishable in the database.
  return { name: project.name, description: project.summary, area: project.area, parent_name: project.parentName ?? null, status: project.status, kind: project.kind, health: project.health, metric_value: project.metric, next_action: project.nextAction, notes: project.details, signal: project.signal, repo_names: project.repoNames?.length ? project.repoNames : null }
}

function taskFromRow(row) {
  return { id: row.id, projectId: row.project_id, name: row.name, status: row.status, notes: row.notes ?? '', createdAt: row.created_at, updatedAt: row.updated_at, completedAt: row.completed_at, promotionState: row.promotion_state ?? PROMOTION.none }
}

// promotion_state is deliberately absent: new tasks take the column default
// ('none'), and SH only ever changes it through updateTaskPromotion.
function taskToRow(task) {
  return { project_id: task.projectId ?? null, name: task.name, status: task.status, notes: task.notes || null }
}

function eventFromRow(row) {
  return { id: row.id, projectId: row.project_id, title: row.title, date: row.event_date, startTime: row.start_time, endTime: row.end_time, notes: row.notes ?? '', source: row.source ?? 'sh', startsAt: row.starts_at ?? null }
}

function eventToRow(event) {
  return { project_id: event.projectId ?? null, title: event.title, event_date: event.date, start_time: event.startTime || null, end_time: event.endTime || null, notes: event.notes || null }
}

function repoHealthFromRow(row) {
  return { id: row.id, repoName: row.repo_name, localPath: row.local_path, hasLocalMirror: row.has_local_mirror, uncommittedCount: row.uncommitted_count, aheadCount: row.ahead_count, behindCount: row.behind_count, localHeadSha: row.local_head_sha, localHeadAt: row.local_head_at, remoteHeadSha: row.remote_head_sha, lastHandoffAt: row.last_handoff_at, checkError: row.check_error, checkedAt: row.checked_at }
}

function swiftWatchFromRow(row) {
  return { id: row.id, watchName: row.watch_name, url: row.url, intervalMinutes: row.interval_minutes, lastCheckedAt: row.last_checked_at, lastChangedAt: row.last_changed_at, changeCount: row.change_count, status: row.status, lastError: row.last_error, notes: row.notes }
}

function swiftCollectionFromRow(row) {
  return { id: row.id, itemName: row.item_name, category: row.category, era: row.era, variant: row.variant, status: row.status, priority: row.priority, priceCents: row.price_cents, currency: row.currency, url: row.url, imageUrl: row.image_url, acquiredOn: row.acquired_on, quantity: row.quantity, notes: row.notes }
}

function swiftCollectionToRow(item) {
  return { item_name: item.itemName, category: item.category || null, era: item.era || null, variant: item.variant || null, status: item.status || 'wishlist', priority: item.priority ?? 3, price_cents: item.priceCents ?? null, currency: item.currency || 'USD', url: item.url || null, image_url: item.imageUrl || null, acquired_on: item.acquiredOn || null, quantity: item.quantity ?? 1, notes: item.notes || null }
}

function swiftEventFromRow(row) {
  return { id: row.id, title: row.title, date: row.event_date, kind: row.kind, era: row.era, recurring: row.recurring, significance: row.significance, predicted: row.predicted, confidence: row.confidence, source: row.source, notes: row.notes }
}

function swiftEventToRow(event) {
  return { title: event.title, event_date: event.date || null, kind: event.kind || null, era: event.era || null, recurring: !!event.recurring, significance: event.significance ?? 3, predicted: !!event.predicted, confidence: event.predicted && event.confidence != null ? event.confidence : null, source: event.source || null, notes: event.notes || null }
}

function formatSwiftPrice(cents, currency) {
  if (cents == null) return null
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency || 'USD' }).format(cents / 100)
  } catch {
    return `$${(cents / 100).toFixed(2)}`
  }
}

function travelFromRow(row) {
  return { id: row.id, tripName: row.trip_name, route: row.route, departDate: row.depart_date, returnDate: row.return_date, priceCents: row.price_cents, currency: row.currency, checkedOn: row.checked_on, notes: row.notes }
}

function travelToRow(entry) {
  return { trip_name: entry.tripName, route: entry.route || null, depart_date: entry.departDate || null, return_date: entry.returnDate || null, price_cents: entry.priceCents, currency: entry.currency || 'USD', checked_on: entry.checkedOn, notes: entry.notes || null }
}

function Button({ tone = 'quiet', className = '', children, ...props }) {
  return <button className={`button ${tone} ${className}`} {...props}>{children}</button>
}

function Signal({ tone = 'cyan' }) {
  return <span className={`signal ${tone}`} aria-hidden="true" />
}

function DateReadout() {
  const date = new Date()
  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(date)
  const month = new Intl.DateTimeFormat('en-US', { month: 'short' }).format(date)

  return <div className="date-readout" aria-label={`${weekday}, ${month} ${date.getDate()}`}>
    <span>{weekday}</span>
    <strong>{String(date.getDate()).padStart(2, '0')}</strong>
    <small>{month}</small>
  </div>
}

// No default completed/total: they were `18`/`35`, a period that does not exist,
// and a default is what let an invented number render as if it were measured.
// Callers pass a real reading from `src/cycle.js` or the component is misused.
function DotMatrix({ completed, total, label }) {
  const safeTotal = Math.max(1, total)
  const safeCompleted = Math.min(Math.max(0, completed), safeTotal)

  return <div className="dot-matrix" aria-label={label ?? `${safeCompleted} of ${safeTotal} days complete`}>
    {Array.from({ length: safeTotal }, (_, index) => <span className={index < safeCompleted ? 'complete' : ''} key={index} />)}
  </div>
}

function AreaCard({ area, projects, focused, onSelect }) {
  const activeCount = projects.filter((project) => project.status === 'Active').length
  const avgSignal = projects.length ? Math.round(projects.reduce((sum, project) => sum + project.signal, 0) / projects.length) : 0
  const worstTone = projects.some((project) => project.tone === 'coral') ? 'coral' : projects.some((project) => project.tone === 'violet') ? 'violet' : 'cyan'

  return <button type="button" className={`area-card${focused ? ' focused' : ''}`} aria-pressed={focused} onClick={() => onSelect(area)}>
    <div className="area-card-top"><Signal tone={worstTone} /><span>{projects.length} project{projects.length === 1 ? '' : 's'}</span><b>{activeCount} active</b></div>
    <h3>{area}</h3>
    <p>{AREA_META[area] || 'A working area.'}</p>
    <div className="signal-meter"><span style={{ width: `${avgSignal}%` }} /></div>
  </button>
}

// Repurposes the same repo-health data Mirrors already syncs — uncommitted,
// ahead, and behind counts — as a compact activity table instead of the full
// mirror-row cards. No commit-message or issue data is wired up yet.
function RepoActivityTable({ repoHealth }) {
  const rows = [...repoHealth].sort((a, b) => {
    const aFlags = repoStatusFlags(a).flags.length
    const bFlags = repoStatusFlags(b).flags.length
    if (aFlags !== bFlags) return bFlags - aFlags
    return a.repoName.localeCompare(b.repoName)
  })

  return <div className="repo-activity-table" role="table" aria-label="Repository activity">
    <div className="repo-activity-row repo-activity-head" role="row">
      <span role="columnheader">Repo</span>
      <span role="columnheader">Uncommitted</span>
      <span role="columnheader">Ahead</span>
      <span role="columnheader">Behind</span>
      <span role="columnheader">Checked</span>
      <span role="columnheader">Status</span>
    </div>
    {rows.length === 0 && <p className="empty-state">No repo activity data yet. Run the mirror-freshness sync script to populate this.</p>}
    {rows.map((repo) => {
      const { flags, tone } = repoStatusFlags(repo)
      return <div className="repo-activity-row" role="row" key={repo.id}>
        <span role="cell"><Signal tone={tone} /> {repo.repoName}</span>
        <span role="cell">{repo.uncommittedCount ?? 0}</span>
        <span role="cell">{repo.aheadCount ?? 0}</span>
        <span role="cell">{repo.behindCount ?? 0}</span>
        <span role="cell">{relativeTime(repo.checkedAt)}</span>
        <span role="cell">{flags.length ? `${flags.length} flag${flags.length === 1 ? '' : 's'}` : 'Clean'}</span>
      </div>
    })}
  </div>
}

// Area accordion: the single source for browsing sub-projects now that cards
// are area-level rollups. All sections open by default. Selecting an area
// card (focusedArea) narrows this to just that section, force-opened, with a
// banner to clear back to the full view. Clicking a project's own heading
// opens its full detail page — the only entry point into that page now that
// AreaCard doesn't carry an individual "Open project page" button.
function AreaAccordion({ projects, tasks, focusedArea, onClearFocus, onOpenProject }) {
  const [openAreas, setOpenAreas] = useState(() => new Set(AREA_ORDER))
  const sectionNames = [...AREA_ORDER, ...Array.from(new Set(projects.map((project) => project.area))).filter((area) => !AREA_ORDER.includes(area))]
  const visibleSectionNames = focusedArea ? [focusedArea] : sectionNames
  const tasksFor = (projectId) => tasks.filter((task) => task.projectId === projectId && task.status !== 'Done')

  function toggleArea(area) {
    setOpenAreas((current) => {
      const next = new Set(current)
      if (next.has(area)) next.delete(area)
      else next.add(area)
      return next
    })
  }

  function AccordionProject({ project, nested }) {
    const openTasks = tasksFor(project.id)
    return <div className={`accordion-project${nested ? ' accordion-project-child' : ''}`}>
      <button type="button" className="accordion-project-heading" onClick={() => onOpenProject(project.id)}>
        <Signal tone={project.tone} /><strong>{project.name}</strong><small>{project.status}</small>
      </button>
      {openTasks.length > 0
        ? <ul className="accordion-task-list">{openTasks.map((task) => <li key={task.id}>{task.name}</li>)}</ul>
        : <p className="accordion-no-tasks">No open tasks.</p>}
    </div>
  }

  return <div className="area-accordion" aria-label="Projects by area">
    <div className="instrument-heading area-accordion-header"><span>Areas</span><b>{projects.length}</b></div>
    <div className="area-accordion-body">
      {focusedArea && <div className="area-accordion-focus-banner"><span>Showing: {focusedArea}</span><button type="button" onClick={onClearFocus}>Show all areas</button></div>}
      {visibleSectionNames.map((area) => {
        const inArea = projects.filter((project) => project.area === area)
        if (inArea.length === 0) return null
        const names = new Set(inArea.map((project) => project.name))
        const topLevel = inArea.filter((project) => !project.parentName || !names.has(project.parentName))
        const childrenOf = (parentProject) => inArea.filter((project) => project.parentName === parentProject.name)
        const isOpen = focusedArea ? true : openAreas.has(area)
        return <section className="accordion-section" key={area}>
          <button type="button" className="accordion-section-toggle" onClick={() => toggleArea(area)} aria-expanded={isOpen} disabled={!!focusedArea}>
            <span>{area}</span>
            <b>{inArea.length}</b>
            <i className={`accordion-chevron${isOpen ? ' open' : ''}`} aria-hidden="true">›</i>
          </button>
          {isOpen && <div className="accordion-section-body">
            {topLevel.map((project) => <div key={project.id}>
              <AccordionProject project={project} />
              {childrenOf(project).map((child) => <AccordionProject project={child} nested key={child.id} />)}
            </div>)}
          </div>}
        </section>
      })}
    </div>
  </div>
}

function ProjectRegistry({ projects, tasks, repoHealth, onAddProject, onSeedProjects, onOpenProject }) {
  const [filter, setFilter] = useState('All')
  const [isAdding, setIsAdding] = useState(false)
  const [projectName, setProjectName] = useState('')
  const [formError, setFormError] = useState('')
  const [focusedArea, setFocusedArea] = useState(null)
  const visibleProjects = filter === 'All' ? projects : projects.filter((project) => project.status === filter)

  async function submitProject(event) {
    event.preventDefault()
    const cleanName = projectName.trim()
    if (!cleanName) {
      setFormError('Give the project a name first.')
      return
    }
    if (projects.some((project) => project.name.toLowerCase() === cleanName.toLowerCase())) {
      setFormError('That project is already in the registry.')
      return
    }
    const id = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
    if (!id) {
      setFormError('Use at least one letter or number in the name.')
      return
    }
    try {
      await onAddProject({ name: cleanName, area: 'Unsorted', kind: 'project', status: 'Idea', health: 'Idle', tone: 'violet', metric: 'No metric yet', summary: 'A newly registered project awaiting its first useful description.', nextAction: 'Add a clear purpose and first return point.', details: ['Add the work this project represents.', 'Choose the one next action that makes it real.'], signal: 12 })
      setProjectName('')
      setFormError('')
      setIsAdding(false)
    } catch (error) {
      setFormError(error.message || 'The project could not be saved.')
    }
  }

  function selectArea(area) {
    setFocusedArea((current) => current === area ? null : area)
  }

  // Cards are area-level rollups now, not one per project — "major projects"
  // are the areas (Ops & Infra, Aftermath, Undercroft, ...); individual
  // projects and sub-projects (a specific campaign, System Horizon,
  // Storybook Resume) live only in the accordion below.
  const areaNames = [...AREA_ORDER, ...Array.from(new Set(projects.map((project) => project.area))).filter((area) => !AREA_ORDER.includes(area))]
  const areaCards = areaNames.map((area) => ({ area, projects: visibleProjects.filter((project) => project.area === area) })).filter((card) => card.projects.length > 0)

  return <section className="registry-view" aria-labelledby="registry-heading">
    <header className="view-header">
      <div>
        <p className="eyebrow">System index / 02</p>
        <h2 id="registry-heading">Project registry</h2>
        <p>Sixteen real systems, archives, and experiments. Every one has an honest next move.</p>
      </div>
      <Button tone="coral" onClick={() => setIsAdding((open) => !open)}>{isAdding ? 'Close panel' : 'Add project'}</Button>
    </header>

    {isAdding && <form className="new-project-form" onSubmit={submitProject}>
      <label htmlFor="new-project-name">Name the work you are balancing</label>
      <div>
        <input id="new-project-name" value={projectName} onChange={(event) => setProjectName(event.target.value)} placeholder="Project name" autoFocus />
        <Button tone="coral" type="submit">Register</Button>
      </div>
      {formError && <p role="alert">{formError}</p>}
    </form>}

    <div className="registry-hero" role="img" aria-label="Projects" />

    <div className="registry-controls">
      <div className="registry-filters" role="group" aria-label="Filter projects by status">
        {['All', 'Active', 'Paused', 'Idea'].map((option) => <button className={filter === option ? 'selected' : ''} key={option} type="button" onClick={() => setFilter(option)}>{option}</button>)}
      </div>
      <button className="registry-resync" type="button" onClick={onSeedProjects}>Re-sync registry</button>
    </div>

    <div className="registry-board">
      <div className="registry-main">
        <div className="area-cards-grid">
          {areaCards.map(({ area, projects: areaProjects }) => <AreaCard key={area} area={area} projects={areaProjects} focused={focusedArea === area} onSelect={selectArea} />)}
          {areaCards.length === 0 && <div className="empty-state"><p>No project records yet.</p><Button tone="coral" type="button" onClick={onSeedProjects}>Load portfolio registry</Button></div>}
        </div>
        <RepoActivityTable repoHealth={repoHealth} />
      </div>
      <AreaAccordion projects={projects} tasks={tasks} focusedArea={focusedArea} onClearFocus={() => setFocusedArea(null)} onOpenProject={onOpenProject} />
    </div>
  </section>
}

// `projects` + `onProjectChange` are optional: the project picker only renders on
// the Flow board, which is the cross-project triage view. Reassigning from inside
// ProjectDetailView would make the task vanish from the list being looked at.
function TaskRow({ task, projectName, projects, onStatusChange, onProjectChange, onPromotionChange, onDelete }) {
  const canReassign = Boolean(projects && onProjectChange)
  return <article className="task-row">
    <div><strong>{task.name}</strong>{projectName ? <span>{projectName}</span> : null}{task.notes ? <small>{task.notes}</small> : null}</div>
    <div className="task-controls">
      {canReassign && <select className="task-project-select" aria-label={`Project for ${task.name}`} value={task.projectId ?? NO_PROJECT} onChange={(event) => onProjectChange(task, event.target.value)}>
        {taskProjectOptions(projects, task.projectId).map((option) => <option key={option.value || NO_PROJECT} value={option.value}>{option.label}</option>)}
      </select>}
      {onPromotionChange && <button
        type="button"
        className={`task-promotion task-promotion-${task.promotionState ?? PROMOTION.none}`}
        aria-pressed={task.promotionState === PROMOTION.candidate}
        disabled={!canTogglePromotion(task)}
        title={promotionLabel(task.promotionState).hint}
        aria-label={promotionLabel(task.promotionState).text}
        onClick={() => onPromotionChange(task)}
      >{promotionLabel(task.promotionState).short}</button>}
      <select aria-label={`Status for ${task.name}`} value={task.status} onChange={(event) => onStatusChange(task.id, event.target.value)}>
        {['Active', 'Waiting', 'Parked', 'Done'].map((status) => <option key={status} value={status}>{status}</option>)}
      </select>
      <button type="button" onClick={() => onDelete(task.id)} aria-label={`Delete ${task.name}`}>×</button>
    </div>
  </article>
}

function ProjectDetailView({ project, tasks, onBack, onAddTask, onUpdateTaskStatus, onDeleteTask }) {
  const [taskName, setTaskName] = useState('')
  const projectTasks = tasks.filter((task) => task.projectId === project.id)
  const openTasks = projectTasks.filter((task) => task.status !== 'Done')
  const doneTasks = projectTasks.filter((task) => task.status === 'Done')

  function submitTask(event) {
    event.preventDefault()
    const cleanName = taskName.trim()
    if (!cleanName) return
    onAddTask({ projectId: project.id, name: cleanName, status: 'Active', notes: '' })
    setTaskName('')
  }

  return <section className="project-page" aria-labelledby="project-page-heading">
    <button className="back-link" type="button" onClick={onBack}>← Back to registry</button>
    <header className="view-header project-page-header">
      <div>
        <p className="eyebrow">{project.area} · {project.kind}</p>
        <h2 id="project-page-heading">{project.name}</h2>
        <p>{project.summary}</p>
      </div>
      <div className="project-page-badges"><span><Signal tone={project.tone} /> {project.status}</span><span>{project.health} health</span></div>
    </header>
    <div className="signal-meter"><span style={{ width: `${project.signal}%` }} /></div>
    <div className="project-page-grid">
      <article className="career-panel"><span>Next action</span><p>{project.nextAction}</p></article>
      <article className="career-panel"><span>Headline</span><p>{project.metric}</p></article>
    </div>
    <section className="project-page-notes" aria-label={`${project.name} field notes`}>
      <span>Field notes</span>
      <ul>{project.details.map((detail) => <li key={detail}>{detail}</li>)}</ul>
    </section>
    <section className="task-board" aria-label={`${project.name} tasks`}>
      <div className="instrument-heading"><span>Tasks</span><b>{openTasks.length} open</b></div>
      <form className="task-form" onSubmit={submitTask}>
        <input value={taskName} onChange={(event) => setTaskName(event.target.value)} placeholder="Add a task for this project" />
        <Button tone="coral" type="submit">Add</Button>
      </form>
      <div className="task-list">
        {openTasks.length ? openTasks.map((task) => <TaskRow key={task.id} task={task} onStatusChange={onUpdateTaskStatus} onDelete={onDeleteTask} />) : <p className="empty-state">No open tasks. Add the first one above.</p>}
      </div>
      {doneTasks.length > 0 && <details className="task-done-list"><summary>{doneTasks.length} done</summary>{doneTasks.map((task) => <TaskRow key={task.id} task={task} onStatusChange={onUpdateTaskStatus} onDelete={onDeleteTask} />)}</details>}
    </section>
  </section>
}

// GDOL weeks end on Saturday. Mirrors Septentrion's dashboard/collectors/jobs.js
// so the two panels agree on what "this week" and "last week" mean.

// The pipeline can hold hundreds of rows and loadJobPipeline fetches all of
// them, so an uncapped list turns Career into a wall under the two panels that
// actually carry a decision.
//
// 25 is the calm default, not a ceiling: the remainder is stated in words and
// reachable in one click. A hard cap would have been lossy here — the tracker
// has hundreds of rows and a single status ("Applied") already runs past 25, so
// even a filtered view would have hidden real work behind nothing.
const PIPELINE_LIMIT = 25

function safeJobUrl(url) {
  try {
    const parsed = new URL(url)
    return ['http:', 'https:'].includes(parsed.protocol) ? url : ''
  } catch { return '' }
}

// One row shape for both A-rated leads and the full pipeline, so the two lists
// can never drift apart.
function JobRow({ job }) {
  const postUrl = safeJobUrl(job.post_url)

  return <article>
    <div>
      <strong>{job.title || 'Untitled role'}</strong>
      <span>{job.organization || 'Organization unknown'}{job.location ? ` · ${job.location}` : ''}</span>
      <small>{job.recommendation ? `${job.recommendation} recommendation` : 'No recommendation yet'}{job.deadline ? ` · Due ${job.deadline}` : ''}</small>
    </div>
    <div className="application-status">
      <b>{job.status || 'Unknown'}</b>
      {typeof job.match_percent === 'number' ? <small>{job.match_percent}% match</small> : null}
      {postUrl ? <a href={postUrl} target="_blank" rel="noreferrer">Open posting</a> : null}
    </div>
  </article>
}

// A raw "permission denied for view dashboard_jobs" tells Taylor nothing about
// what to do, and the obvious fix is the wrong one. Diagnosed 2026-09-29:
// dashboard_jobs grants SELECT to authenticated / postgres / service_role but
// NOT anon, and src/jobPipeline.js connects as anon with persistSession false,
// so SH never authenticates against that project. Granting anon is NOT the fix:
// the view has security_invoker unset, so it runs as its owner and bypasses
// job_applications' RLS, and the anon key is checked into this public repo.
// A permission error now means something genuinely unexpected: the signed-out case
// is handled before any query runs, so reaching this means the session exists and
// still was not allowed. Say so plainly rather than repeating the old anon advice.
function jobPipelineHelp(message) {
  if (!/permission denied/i.test(message ?? '')) return null
  return 'You are signed in to the job pipeline but it still refused the read. That is unexpected: `dashboard_jobs` grants SELECT to `authenticated`. Do not "fix" this by granting `anon` — that view bypasses row security and this repo is public, so it would publish the whole job search.'
}

// Sign-in for the job project only. Deliberately separate from AccessGate, which
// signs in to the app: two projects, two sessions, and signing out of one must not
// sign out of the other.
function JobPipelineSignIn() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [isWorking, setIsWorking] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setMessage('')
    if (!email.trim() || password.length < 8) {
      setMessage('Use your email and a password of at least 8 characters.')
      return
    }
    setIsWorking(true)
    const { error } = await jobPipeline.auth.signInWithPassword({ email: email.trim(), password })
    setIsWorking(false)
    // No success branch: onAuthStateChange swaps this form out for the pipeline.
    if (error) setMessage(error.message)
  }

  return <form className="job-signin" onSubmit={submit}>
    <p className="eyebrow">Job pipeline not connected</p>
    <p>The job search lives in a separate Supabase project, so it needs its own sign-in. Nothing is stored in this app: the session stays in your browser.</p>
    <label>Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" /></label>
    <label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" /></label>
    <Button tone="coral" type="submit" disabled={isWorking}>{isWorking ? 'Connecting…' : 'Connect job pipeline'}</Button>
    {message && <p className="job-signin-error" role="alert">{message}</p>}
  </form>
}

function CareerView({ jobs, jobError, jobSignedIn }) {
  const access = jobAccessState({ signedIn: jobSignedIn, error: jobError })
  const [statusFilter, setStatusFilter] = useState('All')
  const [showAll, setShowAll] = useState(false)
  const now = new Date()
  const weekEnding = gdolWeekEnding(now)
  const thisWeek = gdolWeekWindow(weekEnding)
  const prevWeek = gdolWeekWindow(shiftDays(weekEnding, -7))
  const today = now.toISOString().slice(0, 10)

  const weeklyContacts = jobs.filter((job) => inGdolWindow(job.ws_activity_date, thisWeek)).length
  const appliedThisWeek = jobs.filter((job) => inGdolWindow(job.submitted, thisWeek) || inGdolWindow(job.ws_activity_date, thisWeek)).length
  const unreportedLastWeek = jobs.filter((job) => UNREPORTED_STATUS.has(job.status) && job.ws_reported === false && inGdolWindow(job.ws_activity_date, prevWeek)).length
  const aRated = jobs
    .filter((job) => typeof job.match_percent === 'number' && job.match_percent >= 85 && A_RATED_STATUS.has(job.status) && (!job.deadline || job.deadline >= today))
    .sort((a, b) => b.match_percent - a.match_percent)
  const activeJobs = jobs.filter((job) => !['Rejected', 'Archived', 'Withdrawn'].includes(job.status))

  // Filter pills come from the data, not a hardcoded list, so a status the
  // pipeline starts using cannot become unreachable here.
  const statusOptions = ['All', ...Array.from(new Set(jobs.map((job) => job.status).filter(Boolean))).sort()]
  const filtered = statusFilter === 'All' ? jobs : jobs.filter((job) => job.status === statusFilter)
  const shown = showAll ? filtered : filtered.slice(0, PIPELINE_LIMIT)
  const hidden = filtered.length - shown.length

  // Each filter starts collapsed. Without this, expanding "Applied" and then
  // clicking back to "All" would dump every row in the tracker on screen.
  function chooseStatus(option) {
    setStatusFilter(option)
    setShowAll(false)
  }

  return <section className="career-view" aria-labelledby="career-heading">
    <header className="view-header">
      <div>
        <p className="eyebrow">Career operations / 05</p>
        <h2 id="career-heading">Job search field</h2>
        <p>Live readout from the Claude Code job pipeline. Update jobs through that workflow, not this dashboard.</p>
      </div>
    </header>

    {access.state === JOB_ACCESS.error ? <div className="database-error" role="alert">
      <p>Job pipeline error: {access.message}</p>
      {jobPipelineHelp(access.message) ? <p className="database-error-help">{jobPipelineHelp(access.message)}</p> : null}
    </div> : access.state === JOB_ACCESS.signedOut ? <JobPipelineSignIn /> : <>
      {unreportedLastWeek > 0 && <p className="database-error" role="alert">
        {unreportedLastWeek} work-search contact{unreportedLastWeek === 1 ? '' : 's'} from last week still {unreportedLastWeek === 1 ? 'needs' : 'need'} to be reported to GA DOL.
      </p>}

      <div className="career-grid">
        <article className="career-panel compliance-panel">
          <span>This week’s work search</span>
          <strong>{weeklyContacts}<small>/3 contacts</small></strong>
          <p>{weeklyContacts >= 3 ? 'GA DOL contact requirement met for this week.' : `${3 - weeklyContacts} more contact${3 - weeklyContacts === 1 ? '' : 's'} needed this week.`}</p>
          <p className="career-source">{appliedThisWeek} application{appliedThisWeek === 1 ? '' : 's'} logged this week · Source: Claude Code → dashboard_jobs</p>
        </article>
        <article className="career-panel">
          <span>Active applications</span>
          <strong>{activeJobs.length}</strong>
          <p>Live pipeline data, without a second System Horizon tracker.</p>
          <div className="career-statuses">
            {['Discovered', 'Docs Created', 'Applied', 'Interview'].map((status) =>
              <div key={status}><small>{status}</small><b>{jobs.filter((job) => job.status === status).length}</b></div>)}
          </div>
        </article>
      </div>

      <div className="career-workbench">
        {/* Primary: the short list that changes what she does next. */}
        {aRated.length > 0 && <section className="application-list" aria-label="A-rated leads">
          <div className="instrument-heading"><span>A-rated leads (≥85% match, still open)</span><b>{aRated.length}</b></div>
          {aRated.map((job) => <JobRow job={job} key={job.id} />)}
        </section>}

        {/* Secondary: the whole pipeline, bounded and filterable. */}
        <section className="application-list" aria-label="Applications">
          <div className="instrument-heading">
            <span>Automated application pipeline</span>
            <b>{statusFilter === 'All' ? jobs.length : `${filtered.length} / ${jobs.length}`}</b>
          </div>
          {jobs.length > 0 && <div className="registry-controls career-pipeline-controls" role="group" aria-label="Filter pipeline by status">
            {statusOptions.map((option) =>
              <button className={statusFilter === option ? 'selected' : ''} key={option} type="button" onClick={() => chooseStatus(option)}>{option}</button>)}
          </div>}
          {shown.map((job) => <JobRow job={job} key={job.id} />)}
          {hidden > 0 && <p className="pipeline-more">
            <button type="button" onClick={() => setShowAll(true)}>Show all {filtered.length}</button>
            <span>{hidden} more {statusFilter === 'All' ? 'in the pipeline' : `with status ${statusFilter}`} not shown.</span>
          </p>}
          {showAll && filtered.length > PIPELINE_LIMIT && <p className="pipeline-more">
            <button type="button" onClick={() => setShowAll(false)}>Show first {PIPELINE_LIMIT}</button>
            <span>Showing all {filtered.length}.</span>
          </p>}
          {jobs.length === 0 && <p className="empty-state">No jobs are currently visible in the pipeline.</p>}
          {jobs.length > 0 && filtered.length === 0 && <p className="empty-state">No jobs with status {statusFilter}.</p>}
        </section>
      </div>
    </>}
  </section>
}

function AccessGate() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [isWorking, setIsWorking] = useState(false)

  async function submit(mode) {
    setMessage('')
    if (!email.trim() || password.length < 8) {
      setMessage('Use your email and a password of at least 8 characters.')
      return
    }
    setIsWorking(true)
    const result = mode === 'signup' ? await supabase.auth.signUp({ email: email.trim(), password }) : await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setIsWorking(false)
    setMessage(result.error ? result.error.message : mode === 'signup' && !result.data.session ? 'Check your email to confirm the account, then sign in.' : '')
  }

  return <main className="access-gate"><div><p className="eyebrow">Private system access</p><h1>System Horizon</h1><p>Your project and career data is owner-only in Supabase.</p><label>Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" /></label><label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" /></label><div><Button tone="coral" type="button" disabled={isWorking} onClick={() => submit('signin')}>Sign in</Button><Button type="button" disabled={isWorking} onClick={() => submit('signup')}>Create account</Button></div>{message && <p role="alert">{message}</p>}</div></main>
}

// Universal capture lives in the header because it is an interruption tool, not
// a destination (IA doc, section rules). Ctrl/Cmd+K opens it: a shortcut that
// includes a modifier key is out of scope for WCAG 2.1.4, so it needs no
// turn-off or remap mechanism, which a bare letter key would.
function CaptureControl({ onSave }) {
  const [open, setOpen] = useState(false)
  const [body, setBody] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const inputRef = useRef(null)

  useEffect(() => {
    function handleKeyDown(event) {
      if ((event.ctrlKey || event.metaKey) && event.key?.toLowerCase() === 'k') {
        event.preventDefault()
        setOpen(true)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  useEffect(() => { if (open) inputRef.current?.focus() }, [open])

  async function submit(event) {
    event.preventDefault()
    const message = captureBodyError(body)
    if (message) { setError(message); return }
    setSaving(true)
    const failure = await onSave(body)
    setSaving(false)
    // A failed save keeps the typed text exactly where it is. Only success clears it.
    if (failure) { setError(failure); return }
    setBody('')
    setError('')
    setOpen(false)
  }

  return <div className="capture-control">
    <Button type="button" aria-expanded={open} onClick={() => setOpen((current) => !current)}>Capture</Button>
    {open && <form className="capture-popover" onSubmit={submit} onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false) }}>
      <label htmlFor="universal-capture">Catch it before it evaporates</label>
      <div>
        <input id="universal-capture" ref={inputRef} value={body} onChange={(event) => { setBody(event.target.value); setError('') }} placeholder="Loose thread, task, or thought" />
        <Button tone="coral" type="submit" disabled={saving}>{saving ? 'Saving' : 'Save'}</Button>
      </div>
      {error && <p role="alert">{error}</p>}
    </form>}
  </div>
}

// Needs attention, IA information priority 2. A stacked queue and deliberately
// not cards: these alerts are unlike each other and are read top-down, so
// equal-weight cards would flatten the ordering the aggregator exists to
// produce. Color never carries the meaning on its own, because each row states
// its reason in words.
// Takes the already-computed aggregate rather than building it: the hero's
// status line reads the same alerts, and two independent calls could drift into
// reporting different states on one screen.
function NeedsAttention({ attention }) {
  const { alerts, overflow, errors } = attention

  return <section className="attention-stack" aria-labelledby="attention-heading">
    <div className="instrument-heading"><span id="attention-heading">Needs attention</span><b>{String(alerts.length).padStart(2, '0')}</b></div>
    {errors.map((error) => <p className="database-error" role="alert" key={error.source}>{error.source === 'career' ? 'Career pipeline' : 'Repository health'} unavailable: {error.message}</p>)}
    {alerts.length > 0 && <ul className="attention-list">
      {alerts.map((alert) => <li key={alert.id}>
        <Signal tone={alert.severity === SEVERITY.action ? 'coral' : 'peach'} />
        <span>{alert.reason}</span>
        <time dateTime={alert.date ?? undefined}>{alert.date ?? 'no date'}</time>
      </li>)}
    </ul>}
    {alerts.length === 0 && errors.length === 0 && <p className="attention-clear"><Signal />Nothing needs you right now.</p>}
    {overflow > 0 && <p className="attention-note">{overflow} more not shown.</p>}
  </section>
}

// Field status, IA information priority 6 and NORTH_STAR section 3: a thin strip
// of exactly Horizon | Projects | Career | System. Side Quests and Calendar get
// no slot. Each slot links into its area, so it changes what she does next
// rather than only reporting a number.
function FieldStatus({ now, tasks, captures, projects, jobs, jobError, jobSignedIn, repoHealth, repoHealthError, onSelectView }) {
  const slots = useMemo(
    () => buildFieldStatus({ now, tasks, captures, projects, jobs, jobError, jobSignedIn, repoHealth, repoHealthError }),
    [now, tasks, captures, projects, jobs, jobError, jobSignedIn, repoHealth, repoHealthError],
  )

  return <nav className="field-status" aria-label="Field status">
    {slots.map((slot) => <button key={slot.id} type="button" onClick={() => onSelectView(slot.view)}>
      <span className="field-status-label"><Signal tone={slot.tone} />{slot.label}</span>
      <strong>{slot.value}</strong>
      <small>{slot.detail}</small>
    </button>)}
  </nav>
}

// Today and next, IA information priority 3: chronological and grouped by day,
// deliberately not a mini month grid. start_time is a free-text column, so an
// unreadable time keeps its original text and is flagged rather than dropped.
function TodayAndNext({ events }) {
  const { groups, hidden, unparsedCount } = useMemo(() => buildTimeline({ events }), [events])
  const shownCount = groups.reduce((total, group) => total + group.items.length, 0)

  return <section className="timeline-stack" aria-labelledby="timeline-heading">
    <div className="instrument-heading"><span id="timeline-heading">Today and next</span><b>{String(shownCount).padStart(2, '0')}</b></div>
    {groups.length === 0
      ? <p className="timeline-clear">Nothing scheduled ahead.</p>
      : <ol className="timeline-days">
        {groups.map((group) => <li key={group.date}>
          <h3 className={group.isToday ? 'timeline-day is-today' : 'timeline-day'}>{group.label}</h3>
          <ul>
            {group.items.map((item) => <li key={item.id}>
              <span className="timeline-time">{item.allDay ? 'All day' : item.display}</span>
              <span className="timeline-title">{item.title}{item.unparsed && <b className="timeline-unreadable">unreadable time</b>}</span>
            </li>)}
          </ul>
        </li>)}
      </ol>}
    {hidden > 0 && <p className="timeline-note">{hidden} more further ahead.</p>}
    {unparsedCount > 0 && <p className="timeline-note">{unparsedCount === 1 ? 'One event has a start time this cannot read' : `${unparsedCount} events have start times this cannot read`}. Fix them in Calendar.</p>}
  </section>
}

function Horizon({ projects, tasks, now, captures, events, jobs, jobError, jobSignedIn, repoHealth, repoHealthError, onProjects, onOpenProject, onSelectView, onChooseNow, onChooseCapacity, onUpdateTaskStatus, onCaptureIntoTask, onDismissCapture }) {
  // Capacity comes from horizon_now rather than component state, and expires:
  // see resolveCapacity in homeState.js for why an unexpiring one would be worse
  // than the reset-on-reload it replaced.
  const capacity = resolveCapacity(now)
  const [picking, setPicking] = useState(false)
  const [pickTaskId, setPickTaskId] = useState('')
  const [pickNote, setPickNote] = useState('')

  const activeWork = useMemo(() => rankActiveWork({ projects, tasks }), [projects, tasks])
  // Read once per mount rather than per render: a bare cycleReading() in JSX
  // would recompute on every keystroke in the capture field for a value that
  // changes once a day. It is stale only if the tab is left open past midnight.
  const cycle = useMemo(() => cycleReading(), [])
  // Computed once here and passed down, so the hero status line and the Needs
  // attention panel can never report different states on the same screen.
  const attention = useMemo(
    () => buildNeedsAttention({ jobs, jobError, jobSignedIn, repoHealth, repoError: repoHealthError }),
    [jobs, jobError, jobSignedIn, repoHealth, repoHealthError],
  )
  const status = systemStatus(attention)
  const resolved = resolveNow(now, tasks)
  const inbox = pendingCaptures(captures)
  const choosable = tasks.filter((task) => task.status !== 'Done')

  function startPicking() {
    setPickTaskId(resolved.task?.id ?? '')
    setPickNote(resolved.note)
    setPicking(true)
  }

  function submitNow(event) {
    event.preventDefault()
    if (!pickTaskId) return
    onChooseNow(pickTaskId, pickNote)
    setPicking(false)
  }

  return <>
    <section className="horizon-stage" aria-labelledby="today-heading">
      <div className="topographic-field" aria-hidden="true"><span /><span /><span /><span /></div>
      <div className="stage-topline"><span>Horizon / live map</span><span><Signal tone={status.tone} /> {status.label}</span></div>
      <div className="stage-copy">
        <p className="eyebrow">Today’s operating cue</p>
        <h2 id="today-heading">Choose the next<br />true thing.</h2>
        <p>One clear move is enough to alter the whole field.</p>
      </div>
      <div className="focus-console">
        {resolved.state === 'set' && !picking ? <>
          <div><span>Primary vector</span><strong>{resolved.done ? `${resolved.task.name} — complete` : resolved.task.name}</strong><small>{resolved.note || (resolved.done ? 'The system has a new return point.' : 'Projects, moving parts, state, then next action.')}</small></div>
          <div className="focus-actions">
            <Button tone={resolved.done ? 'quiet' : 'coral'} type="button" onClick={() => onUpdateTaskStatus(resolved.task.id, resolved.done ? 'Active' : 'Done')}>{resolved.done ? 'Reopen' : 'Mark done'}</Button>
            <Button type="button" onClick={startPicking}>Change</Button>
          </div>
        </> : <form className="focus-picker" onSubmit={submitNow}>
          <div>
            <span>Primary vector</span>
            <strong>{resolved.state === 'missing' ? 'That task is no longer in the list.' : 'Choose the next true thing.'}</strong>
            <small>{choosable.length ? 'One clear move is enough to alter the whole field.' : 'Add a task in Flow first, then choose it here.'}</small>
          </div>
          {choosable.length > 0 && <div className="focus-picker-fields">
            <label htmlFor="now-task">Task</label>
            <select id="now-task" value={pickTaskId} onChange={(event) => setPickTaskId(event.target.value)}>
              <option value="">Pick a task</option>
              {choosable.map((task) => <option key={task.id} value={task.id}>{task.name}</option>)}
            </select>
            <label htmlFor="now-note">Context, optional</label>
            <input id="now-note" value={pickNote} onChange={(event) => setPickNote(event.target.value)} placeholder="Enough context to start it" />
            <div className="focus-actions">
              <Button tone="coral" type="submit" disabled={!pickTaskId}>Set as Now</Button>
              {resolved.state === 'set' && <Button type="button" onClick={() => setPicking(false)}>Cancel</Button>}
            </div>
          </div>}
        </form>}
      </div>
    </section>

    <div className="home-queues">
      <NeedsAttention attention={attention} />
      <TodayAndNext events={events} />
    </div>

    <section className="instrument-grid" aria-label="Horizon modules">
      <article className="instrument capacity-instrument">
        <div className="instrument-heading"><span>Capacity / now</span><b>01</b></div>
        <div className="capacity-reading">
          <strong>{capacity.state === 'set' ? capacity.value : 'Not set'}</strong>
          <small>{capacity.state !== 'set' ? 'How much room do you have today?' : capacity.value === 'Light' ? 'Make the next move small.' : capacity.value === 'High focus' ? 'Protect a meaningful build block.' : 'Enough room for a deep block.'}</small>
          {/* The age is the honest half of this instrument: a capacity that
              cannot say when it was reported is the defect this replaced. */}
          {capacityAgeLabel(capacity) && <small className="capacity-age">{capacity.state === 'stale' ? `Last ${capacityAgeLabel(capacity)}` : capacityAgeLabel(capacity)}</small>}
        </div>
        <div className="segmented-control" role="group" aria-label="Set current capacity">
          {CAPACITY_OPTIONS.map((option) => {
            // Only a live capacity shows as selected. A stale one still names
            // what was last reported above, but must not claim to be current.
            const selected = capacity.state === 'set' && capacity.value === option
            return <button className={selected ? 'selected' : ''} aria-pressed={selected} key={option} type="button" onClick={() => onChooseCapacity(option)}>{option}</button>
          })}
        </div>
      </article>

      <article className="instrument time-instrument">
        <div className="instrument-heading"><span>Cycle remaining</span><b>02</b></div>
        <div className="day-counter"><strong>{cycle.daysLeft}</strong><span>days left in {cycle.year}</span></div>
        <DotMatrix completed={cycle.completed} total={cycle.total} label={cycle.label} />
      </article>

      <article className="instrument project-instrument">
        <div className="instrument-heading"><span>Active work</span><button type="button" onClick={onProjects}>Open registry</button></div>
        {activeWork.items.length === 0
          ? <p className="active-work-note">No active projects in the registry.</p>
          : <ol className="active-work-list">
            {activeWork.items.map((item) => <li key={item.id}>
              <button type="button" onClick={() => onOpenProject(item.id)}>
                <span className="active-work-head"><Signal tone={item.tone} /><strong>{item.name}</strong><small>{item.health}</small></span>
                <span className="active-work-return">{item.returnPoint}</span>
              </button>
            </li>)}
          </ol>}
        {activeWork.tiedOnActivity
          ? <p className="active-work-note">Ordered by signal: no distinct activity is recorded yet, so recency cannot separate these {activeWork.candidateCount} active projects.</p>
          : activeWork.hidden > 0 && <p className="active-work-note">{activeWork.hidden} more active in the registry.</p>}
      </article>

      <article className="instrument capture-instrument">
        <div className="instrument-heading"><span>Capture inbox</span><b>04</b></div>
        {inbox.length === 0
          ? <p className="capture-note">Nothing waiting. Capture from the header, or press Ctrl+K.</p>
          : <ul className="capture-inbox">
            {inbox.slice(0, 5).map((item) => <li key={item.id}>
              <span>{item.body}</span>
              <div><button type="button" onClick={() => onCaptureIntoTask(item)}>Make task</button><button type="button" onClick={() => onDismissCapture(item)}>Dismiss</button></div>
            </li>)}
          </ul>}
        {inbox.length > 5 && <p className="capture-note">{inbox.length - 5} more waiting.</p>}
      </article>
    </section>

    <FieldStatus now={now} tasks={tasks} captures={captures} projects={projects} jobs={jobs} jobError={jobError} jobSignedIn={jobSignedIn} repoHealth={repoHealth} repoHealthError={repoHealthError} onSelectView={onSelectView} />
  </>
}

function FlowView({ tasks, projects, onOpenProjects, onAddTask, onUpdateTaskStatus, onUpdateTaskProject, onUpdateTaskPromotion, onDeleteTask }) {
  const [taskName, setTaskName] = useState('')
  const [taskProjectId, setTaskProjectId] = useState('')
  const columns = ['Active', 'Waiting', 'Parked', 'Done']
  const projectName = (id) => projects.find((project) => project.id === id)?.name

  function submitTask(event) {
    event.preventDefault()
    const cleanName = taskName.trim()
    if (!cleanName) return
    onAddTask({ projectId: taskProjectId || null, name: cleanName, status: 'Active', notes: '' })
    setTaskName('')
  }

  return <section className="flow-view" aria-labelledby="flow-heading">
    <header className="view-header">
      <div><p className="eyebrow">System index / 03</p><h2 id="flow-heading">Flow board</h2><p>Every open thread across every project, sorted by what state it is actually in.</p></div>
      <Button tone="coral" onClick={onOpenProjects}>Open registry</Button>
    </header>
    <form className="flow-quick-add" onSubmit={submitTask}>
      <input value={taskName} onChange={(event) => setTaskName(event.target.value)} placeholder="New task or thread" />
      <select aria-label="Attach to project" value={taskProjectId} onChange={(event) => setTaskProjectId(event.target.value)}>
        <option value="">No project</option>
        {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
      </select>
      <Button tone="coral" type="submit">Add to flow</Button>
    </form>
    <div className="flow-columns">
      {columns.map((status) => {
        const columnTasks = tasks.filter((task) => task.status === status)
        return <div className={`flow-column${status === 'Active' ? ' flow-column-active' : ''}`} key={status}>
          <div className="instrument-heading"><span>{status}</span><b>{columnTasks.length}</b></div>
          <div className="flow-column-list">
            {columnTasks.length ? columnTasks.map((task) => <TaskRow key={task.id} task={task} projectName={projectName(task.projectId)} projects={projects} onStatusChange={onUpdateTaskStatus} onProjectChange={onUpdateTaskProject} onPromotionChange={onUpdateTaskPromotion} onDelete={onDeleteTask} />) : <p className="empty-state">Nothing here.</p>}
          </div>
        </div>
      })}
    </div>
  </section>
}

function CalendarView({ events, projects, tasks, onAddEvent, onDeleteEvent, onSyncGoogle, onUpdateTaskStatus, onDeleteTask }) {
  // M8. Sync state is local to this view because the control is the only trigger.
  const [syncState, setSyncState] = useState({ busy: false, message: '' })
  const [mode, setMode] = useState('Agenda')
  const [cursor, setCursor] = useState(() => { const date = new Date(); date.setDate(1); return date })
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [selectedEventId, setSelectedEventId] = useState(null)
  const [isAdding, setIsAdding] = useState(false)
  const [title, setTitle] = useState('')
  const [time, setTime] = useState('')

  const year = cursor.getFullYear()
  const month = cursor.getMonth()
  const monthLabel = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(cursor)
  const firstWeekday = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const cells = [...Array.from({ length: firstWeekday }, () => null), ...Array.from({ length: daysInMonth }, (_, index) => index + 1)]
  const dateKey = (day) => `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  const eventsFor = (dateStr) => events.filter((event) => event.date === dateStr)
  const projectName = (id) => projects.find((project) => project.id === id)?.name
  const todayKey = new Date().toISOString().slice(0, 10)

  // compareEvents parses the free-text start_time into minutes. A raw
  // localeCompare put "10:00 AM" before "9:00 AM", which is the wrong order in
  // a list whose whole job is to be chronological.
  const upcomingEvents = [...events]
    .filter((event) => event.date >= todayKey)
    .sort(compareEvents)
  const eventGroups = []
  for (const event of upcomingEvents) {
    const last = eventGroups[eventGroups.length - 1]
    if (last && last.date === event.date) last.items.push(event)
    else eventGroups.push({ date: event.date, label: new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric' }).format(new Date(`${event.date}T00:00:00`)), items: [event] })
  }
  const activeEvent = upcomingEvents.find((event) => event.id === selectedEventId) ?? upcomingEvents[0] ?? null
  const openTasks = [...tasks].filter((task) => task.status !== 'Done').sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))

  function shiftMonth(delta) {
    const next = new Date(cursor)
    next.setMonth(next.getMonth() + delta)
    setCursor(next)
  }

  function submitEvent(event) {
    event.preventDefault()
    const cleanTitle = title.trim()
    if (!cleanTitle) return
    onAddEvent({ title: cleanTitle, date: selectedDate, startTime: time.trim() || null, endTime: null, projectId: null, notes: '' })
    setTitle('')
    setTime('')
    setIsAdding(false)
  }

  const eventForm = isAdding && <form className="event-form" onSubmit={submitEvent}>
    <input type="date" value={selectedDate} onChange={(event) => setSelectedDate(event.target.value)} aria-label="Event date" />
    <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="New event" autoFocus />
    <input value={time} onChange={(event) => setTime(event.target.value)} placeholder="10:00 AM" />
    <Button tone="coral" type="submit">Add</Button>
  </form>

  const detailPanel = <div className="calendar-detail-panel">
    {activeEvent ? <>
      <span className="calendar-detail-date">{new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date(`${activeEvent.date}T00:00:00`))}{activeEvent.startTime ? ` · ${activeEvent.startTime}` : ''}</span>
      <h3>{activeEvent.title}</h3>
      {activeEvent.projectId ? <p className="calendar-detail-project">{projectName(activeEvent.projectId)}</p> : null}
      {activeEvent.notes ? <p>{activeEvent.notes}</p> : null}
      {/* Criterion 5: a Google event is a read-only copy. Google owns it, so SH
          offers no control that would write to it -- the delete is absent rather
          than disabled, because a disabled button invites a second attempt. */}
      {activeEvent.source === SOURCE_GOOGLE
        ? <p className="calendar-detail-readonly">From Google Calendar. Read-only here — change it in Google and sync again.</p>
        : <Button type="button" onClick={() => onDeleteEvent(activeEvent.id)}>Delete event</Button>}
    </> : <p className="empty-state">No upcoming events. Add one to see it here.</p>}
  </div>

  return <section className="calendar-view" aria-labelledby="calendar-heading">
    <header className="view-header">
      <div><p className="eyebrow">System index / 04</p><h2 id="calendar-heading">Calendar field</h2><p>Commitments, build blocks, and the space around them.</p></div>
      {/* M8. The ONLY sync trigger. Google requires the token request to come
          from a user gesture, and NORTH_STAR forbids a background scheduler, so
          there is no sync-on-mount and no interval anywhere. */}
      <div className="calendar-sync">
        <Button type="button" disabled={syncState.busy} onClick={async () => {
          setSyncState({ busy: true, message: '' })
          try {
            const summary = await onSyncGoogle()
            setSyncState({ busy: false, message: summary })
          } catch (error) {
            // Spoken, not swallowed: a failed sync that looks like a no-op is
            // the thing NORTH_STAR section 4 forbids.
            setSyncState({ busy: false, message: error.message || 'Google sync failed.' })
          }
        }}>{syncState.busy ? 'Syncing…' : 'Sync Google Calendar'}</Button>
        {syncState.message && <p className="calendar-sync-note" role="status">{syncState.message}</p>}
      </div>
    </header>

    <div className="registry-controls calendar-mode-toggle" role="group" aria-label="Calendar view mode">
      {['Agenda', 'Month'].map((option) => <button className={mode === option ? 'selected' : ''} key={option} type="button" onClick={() => setMode(option)}>{option}</button>)}
    </div>

    {mode === 'Agenda' ? <div className="calendar-layout">
      <div className="calendar-side">
        <div className="month-nav"><button type="button" onClick={() => shiftMonth(-1)} aria-label="Previous month">‹</button><span>{monthLabel}</span><button type="button" onClick={() => shiftMonth(1)} aria-label="Next month">›</button></div>
        <div className="calendar-grid" role="grid" aria-label={monthLabel}>
          {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((label) => <div className="calendar-weekday" key={label}>{label}</div>)}
          {cells.map((day, index) => {
            if (day === null) return <div className="calendar-cell empty" key={`empty-${index}`} />
            const dateStr = dateKey(day)
            const dayEvents = eventsFor(dateStr)
            return <button className={`calendar-cell${dateStr === selectedDate ? ' selected' : ''}${dateStr === todayKey ? ' today' : ''}`} key={dateStr} type="button" onClick={() => setSelectedDate(dateStr)}>
              <span>{day}</span>
              {dayEvents.length > 0 && <i aria-hidden="true">{dayEvents.length}</i>}
            </button>
          })}
        </div>
        <div className="calendar-task-list">
          <div className="instrument-heading"><span>Tasks</span><b>{openTasks.length}</b></div>
          <div className="calendar-task-rows">
            {openTasks.length ? openTasks.map((task) => <TaskRow key={task.id} task={task} projectName={projectName(task.projectId)} onStatusChange={onUpdateTaskStatus} onDelete={onDeleteTask} />) : <p className="empty-state">Nothing open.</p>}
          </div>
        </div>
      </div>

      <div className="calendar-events-column">
        <div className="calendar-events-header">
          <span>Upcoming</span>
          <Button tone="coral" type="button" onClick={() => setIsAdding((open) => !open)}>{isAdding ? 'Close' : 'Add event'}</Button>
        </div>
        {eventForm}
        <div className="calendar-event-groups">
          {eventGroups.length ? eventGroups.map((group) => <div className="calendar-date-group" key={group.date}>
            <div className="calendar-date-heading">{group.label}</div>
            {group.items.map((event) => <button key={event.id} type="button" className={`calendar-event-row${activeEvent?.id === event.id ? ' selected' : ''}`} onClick={() => setSelectedEventId(event.id)}>
              <span className="calendar-event-time">{event.startTime || '—'}</span>
              <span className="calendar-event-info"><strong>{event.title}</strong>{event.source === SOURCE_GOOGLE ? <small className="calendar-event-source">Google</small> : event.projectId ? <small>{projectName(event.projectId)}</small> : null}</span>
            </button>)}
          </div>) : <p className="empty-state">Nothing scheduled ahead. Add an event to see it here.</p>}
        </div>
      </div>

      {detailPanel}
    </div> : <div className="calendar-month-layout">
      <div className="calendar-month-main">
        <div className="calendar-month-toolbar">
          <div className="month-nav"><button type="button" onClick={() => shiftMonth(-1)} aria-label="Previous month">‹</button><span>{monthLabel}</span><button type="button" onClick={() => shiftMonth(1)} aria-label="Next month">›</button></div>
          <Button tone="coral" type="button" onClick={() => setIsAdding((open) => !open)}>{isAdding ? 'Close' : 'Add event'}</Button>
        </div>
        {eventForm}
        <div className="calendar-month-grid" role="grid" aria-label={monthLabel}>
          {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((label) => <div className="calendar-weekday" key={label}>{label}</div>)}
          {cells.map((day, index) => {
            if (day === null) return <div className="calendar-month-cell empty" key={`empty-${index}`} />
            const dateStr = dateKey(day)
            const dayEvents = eventsFor(dateStr)
            const shown = dayEvents.slice(0, 2)
            const overflow = dayEvents.length - shown.length
            return <div className={`calendar-month-cell${dateStr === todayKey ? ' today' : ''}${dateStr === selectedDate ? ' selected' : ''}`} key={dateStr} role="gridcell" onClick={() => setSelectedDate(dateStr)}>
              <span className="calendar-month-day-num">{day}</span>
              <div className="calendar-month-events">
                {shown.map((event) => <button key={event.id} type="button" className={`calendar-month-event${activeEvent?.id === event.id ? ' selected' : ''}`} onClick={(clickEvent) => { clickEvent.stopPropagation(); setSelectedEventId(event.id) }}>{event.startTime ? `${event.startTime} ` : ''}{event.title}</button>)}
                {overflow > 0 && <span className="calendar-month-more">+{overflow} more</span>}
              </div>
            </div>
          })}
        </div>
      </div>
      {detailPanel}
    </div>}
  </section>
}

function ArchiveView() {
  const [entries, setEntries] = useState([])
  const [failures, setFailures] = useState([])
  const [status, setStatus] = useState('loading')
  const [repoFilter, setRepoFilter] = useState('All')
  const [toolFilter, setToolFilter] = useState('All')
  const [query, setQuery] = useState('')
  const [sortKey, setSortKey] = useState('timestamp')
  const [sortDir, setSortDir] = useState('desc')
  const [expandedId, setExpandedId] = useState(null)

  useEffect(() => {
    let cancelled = false
    Promise.allSettled(ARCHIVE_REPOS.map((repo) =>
      fetch(`https://raw.githubusercontent.com/TheLittlestAskew/${repo}/main/HANDOFF.md`).then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return response.text()
      }).then((text) => parseHandoffEntries(text, repo))
    )).then((results) => {
      if (cancelled) return
      const merged = results.flatMap((result) => result.status === 'fulfilled' ? result.value : [])
      // A repo that could not be read is named. Dropping the rejections made an
      // unreachable repo indistinguishable from one with no entries.
      setFailures(results.flatMap((result, index) =>
        result.status === 'rejected' ? [{ repo: ARCHIVE_REPOS[index], message: result.reason?.message ?? 'fetch failed' }] : []))
      // No cap. The old 40 predated search and made history unreachable; the real
      // bound is each repo's live log, which AGENTS.md holds at 15 entries, so
      // this tops out near 6 x 15. Sorting is the table's job, not this effect's.
      setEntries(merged)
      setStatus(merged.length ? 'ready' : 'empty')
    })
    return () => { cancelled = true }
  }, [])

  const reposWithEntries = Array.from(new Set(entries.map((entry) => entry.repo))).sort()
  const toolsWithEntries = Array.from(new Set(entries.map((entry) => entry.source || 'Unlabelled'))).sort()
  const visible = sortArchive(filterArchive(entries, { repo: repoFilter, source: toolFilter, query }), sortKey, sortDir)

  function toggleSort(key) {
    // Same column flips direction; a new column starts newest/A-Z first, which
    // is descending for dates and ascending for names.
    if (key === sortKey) setSortDir((current) => current === 'asc' ? 'desc' : 'asc')
    else { setSortKey(key); setSortDir(key === 'timestamp' ? 'desc' : 'asc') }
  }

  function sortHeader(key, label) {
    const active = sortKey === key
    return <th scope="col" aria-sort={active ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" onClick={() => toggleSort(key)} className={active ? 'is-sorted' : ''}>
        {label}<i aria-hidden="true">{active ? (sortDir === 'asc' ? '↑' : '↓') : '↕'}</i>
      </button>
    </th>
  }

  return <section className="archive-view" aria-labelledby="archive-heading">
    <header className="view-header">
      <div>
        <p className="eyebrow">System index / 07</p>
        <h2 id="archive-heading">Archive field</h2>
        <p>Live pull of the most recent HANDOFF.md entries from every repo with handoff enabled.</p>
      </div>
    </header>

    {status === 'loading' && <p className="empty-state">Pulling repo handoffs…</p>}
    {status === 'empty' && <p className="database-error" role="alert">Could not read any HANDOFF.md files. Check network access to raw.githubusercontent.com.</p>}
    {failures.map((failure) => <p className="database-error" role="alert" key={failure.repo}>{failure.repo} could not be read: {failure.message}</p>)}

    {status === 'ready' && <>
      <div className="archive-toolbar">
        <label className="archive-search">
          <span>Search</span>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Filter by repo, tool, date, or text" />
        </label>
        <p className="archive-count">{visible.length} of {entries.length}</p>
      </div>

      {/* Both rows start with an "All" pill, so they need labels to not read as duplicates. */}
      {reposWithEntries.length > 1 && <div className="archive-filter-row">
        <span id="archive-repo-label">Repo</span>
        <div className="registry-controls archive-controls" role="group" aria-labelledby="archive-repo-label">
          {['All', ...reposWithEntries].map((option) =>
            <button className={repoFilter === option ? 'selected' : ''} key={option} type="button" onClick={() => setRepoFilter(option)}>{option}</button>)}
        </div>
      </div>}

      {toolsWithEntries.length > 1 && <div className="archive-filter-row">
        <span id="archive-tool-label">Tool</span>
        <div className="registry-controls archive-controls" role="group" aria-labelledby="archive-tool-label">
          {['All', ...toolsWithEntries].map((option) =>
            <button className={toolFilter === option ? 'selected' : ''} key={option} type="button" onClick={() => setToolFilter(option)}>{option}</button>)}
        </div>
      </div>}

      <div className="archive-table-scroll">
        <table className="archive-table">
          <thead>
            <tr>
              {sortHeader('timestamp', 'When')}
              {sortHeader('repo', 'Repo')}
              {sortHeader('source', 'Tool')}
              <th scope="col">Changed</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((entry) => {
              const open = expandedId === entry.id
              // Summaries run to 240 characters, which defeats the density a
              // table is for. Truncate, and let a click open the full text.
              const clipped = entry.summary.length > 110
              return <tr key={entry.id} className={open ? 'is-open' : ''}>
                <td className="archive-when">{entry.timestamp || '—'}</td>
                <td className="archive-repo">{entry.repo}</td>
                <td className="archive-tool">{entry.source || 'Unlabelled'}</td>
                <td className="archive-summary">
                  {clipped
                    ? <button type="button" aria-expanded={open} onClick={() => setExpandedId(open ? null : entry.id)}>
                      {open ? entry.summary : `${entry.summary.slice(0, 110).trimEnd()}…`}
                    </button>
                    : entry.summary || <em>no Changed line</em>}
                  {entry.detail && <small className="archive-detail">{entry.detail}</small>}
                </td>
              </tr>
            })}
          </tbody>
        </table>
        {visible.length === 0 && <p className="empty-state">Nothing matches that filter.</p>}
      </div>
    </>}
  </section>
}

function relativeTime(iso) {
  if (!iso) return 'never'
  const diffMs = Date.now() - new Date(iso).getTime()
  const minutes = Math.round(diffMs / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.round(hours / 24)
  return `${days}d ago`
}

function MirrorsView({ repoHealth, repoHealthError }) {
  const rows = [...repoHealth].sort((a, b) => {
    const aFlags = repoStatusFlags(a).flags.length
    const bFlags = repoStatusFlags(b).flags.length
    if (aFlags !== bFlags) return bFlags - aFlags
    return a.repoName.localeCompare(b.repoName)
  })
  const flaggedCount = rows.filter((repo) => repoStatusFlags(repo).flags.length > 0).length

  return <section className="mirrors-view" aria-labelledby="mirrors-heading">
    <header className="view-header">
      <div>
        <p className="eyebrow">System index / 06</p>
        <h2 id="mirrors-heading">Mirror freshness</h2>
        <p>GitHub repos and local mirrors, checked for uncommitted work, unpushed commits, commits behind, and unbanked handoffs.</p>
      </div>
    </header>
    {repoHealthError && <p className="database-error" role="alert">Repository health error: {repoHealthError}</p>}
    {rows.length > 0 && <div className="mirrors-summary">
      <div><span>Attention needed</span><p>{rows.length} repositor{rows.length === 1 ? 'y' : 'ies'} tracked across GitHub and local mirrors.</p></div>
      <strong className={flaggedCount === 0 ? 'clean' : ''}>{flaggedCount === 0 ? 'All clean' : flaggedCount}</strong>
    </div>}
    {rows.length === 0 && <p className="empty-state">No repo health data yet. Run the mirror-freshness sync script (scripts/mirror-freshness/) to populate this panel.</p>}
    <div className="mirrors-list">
      {rows.map((repo) => {
        const { flags, tone } = repoStatusFlags(repo)
        return <article className="mirror-row" key={repo.id}>
          <div className="mirror-row-heading">
            <Signal tone={tone} />
            <strong>{repo.repoName}</strong>
            <small>checked {relativeTime(repo.checkedAt)}</small>
          </div>
          {flags.length > 0
            ? <ul className="mirror-flags">{flags.map((flag) => <li key={flag}>{flag}</li>)}</ul>
            : <p className="mirror-clean">Clean — matches remote, nothing uncommitted, handoff banked.</p>}
        </article>
      })}
    </div>
  </section>
}

const SWIFT_COLLECTION_STATUSES = ['wishlist', 'owned', 'available', 'preorder', 'sold_out']
const SWIFT_COLLECTION_CATEGORIES = ['vinyl', 'cd', 'cassette', 'apparel', 'book', 'accessory', 'other']
const SWIFT_EVENT_KINDS = ['anniversary', 'release', 'tour', 'birthday', 'numerology', 'announcement', 'other']

function swiftWatchTone(status) {
  return status === 'ok' ? 'cyan' : status === 'stale' ? 'violet' : 'coral'
}

function SwiftWatchPanel({ watches }) {
  return <div className="swift-watch-list">
    {watches.length === 0 && <p className="empty-state">No Swiftwatch data yet. Run the Swiftwatch sync script on your machine to populate this panel — see the mirror-freshness sync in TheLittlestAskew/septentrion for the pattern to copy.</p>}
    {watches.map((watch) => <article className="mirror-row swift-watch-row" key={watch.id}>
      <div className="mirror-row-heading">
        <Signal tone={swiftWatchTone(watch.status)} />
        <strong>{watch.watchName}</strong>
        <small>checked {relativeTime(watch.lastCheckedAt)}</small>
      </div>
      <dl className="swift-watch-meta">
        <div><dt>Last change</dt><dd>{relativeTime(watch.lastChangedAt)}</dd></div>
        <div><dt>Changes seen</dt><dd>{watch.changeCount ?? 0}</dd></div>
        {watch.intervalMinutes ? <div><dt>Interval</dt><dd>{watch.intervalMinutes}m</dd></div> : null}
        {watch.url ? <div><dt>Target</dt><dd><a href={watch.url} target="_blank" rel="noreferrer">{watch.url}</a></dd></div> : null}
      </dl>
      {watch.lastError && <p className="swift-watch-error">{watch.lastError}</p>}
      {watch.notes && <p className="swift-watch-notes">{watch.notes}</p>}
    </article>)}
  </div>
}

function SwiftCollectionPanel({ items, onAdd, onUpdateStatus, onDelete }) {
  const [filter, setFilter] = useState('All')
  const [isAdding, setIsAdding] = useState(false)
  const [form, setForm] = useState({ itemName: '', category: 'vinyl', era: '', variant: '', status: 'wishlist', priority: 3, priceCents: '', url: '', notes: '' })
  const [formError, setFormError] = useState('')

  const visible = filter === 'All' ? items : items.filter((item) => item.status === filter)

  function updateField(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  async function submit(event) {
    event.preventDefault()
    const cleanName = form.itemName.trim()
    if (!cleanName) {
      setFormError('Give the item a name first.')
      return
    }
    try {
      await onAdd({
        itemName: cleanName,
        category: form.category,
        era: form.era.trim() || null,
        variant: form.variant.trim() || null,
        status: form.status,
        priority: Number(form.priority) || 3,
        priceCents: form.priceCents.trim() ? Math.round(Number(form.priceCents) * 100) : null,
        url: form.url.trim() || null,
        notes: form.notes.trim() || null,
      })
      setForm({ itemName: '', category: 'vinyl', era: '', variant: '', status: 'wishlist', priority: 3, priceCents: '', url: '', notes: '' })
      setFormError('')
      setIsAdding(false)
    } catch (error) {
      setFormError(error.message || 'The item could not be saved.')
    }
  }

  return <div className="swift-tab-panel">
    <div className="swift-panel-toolbar">
      <div className="registry-controls" role="group" aria-label="Filter collection by status">
        {['All', ...SWIFT_COLLECTION_STATUSES].map((option) => <button className={filter === option ? 'selected' : ''} key={option} type="button" onClick={() => setFilter(option)}>{option === 'All' ? 'All' : option.replace('_', ' ')}</button>)}
      </div>
      <Button tone="coral" type="button" onClick={() => setIsAdding((open) => !open)}>{isAdding ? 'Close' : 'Add item'}</Button>
    </div>

    {isAdding && <form className="swift-item-form" onSubmit={submit}>
      <input value={form.itemName} onChange={(event) => updateField('itemName', event.target.value)} placeholder="Item name" autoFocus />
      <select value={form.category} onChange={(event) => updateField('category', event.target.value)} aria-label="Category">
        {SWIFT_COLLECTION_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
      </select>
      <input value={form.era} onChange={(event) => updateField('era', event.target.value)} placeholder="Era (e.g. Folklore)" />
      <input value={form.variant} onChange={(event) => updateField('variant', event.target.value)} placeholder="Variant / pressing" />
      <select value={form.status} onChange={(event) => updateField('status', event.target.value)} aria-label="Status">
        {SWIFT_COLLECTION_STATUSES.map((status) => <option key={status} value={status}>{status.replace('_', ' ')}</option>)}
      </select>
      <select value={form.priority} onChange={(event) => updateField('priority', event.target.value)} aria-label="Priority, 1 is grail, 5 is idle curiosity">
        {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n === 1 ? '1 · grail' : n === 5 ? '5 · idle' : n}</option>)}
      </select>
      <input value={form.priceCents} onChange={(event) => updateField('priceCents', event.target.value)} placeholder="Price (USD)" inputMode="decimal" />
      <input value={form.url} onChange={(event) => updateField('url', event.target.value)} placeholder="Link" />
      <input className="swift-item-notes" value={form.notes} onChange={(event) => updateField('notes', event.target.value)} placeholder="Notes" />
      <Button tone="coral" type="submit">Save item</Button>
      {formError && <p role="alert">{formError}</p>}
    </form>}

    <div className="swift-collection-list">
      {visible.length === 0 && <p className="empty-state">Nothing here yet.</p>}
      {visible.map((item) => <article className="swift-item-row" key={item.id}>
        <div>
          <strong>{item.itemName}</strong>
          <span>{item.category}{item.era ? ` · ${item.era}` : ''}{item.variant ? ` · ${item.variant}` : ''}</span>
          {formatSwiftPrice(item.priceCents, item.currency) && <small>{formatSwiftPrice(item.priceCents, item.currency)}</small>}
          {item.notes && <small>{item.notes}</small>}
        </div>
        <div className="task-controls">
          <select aria-label={`Status for ${item.itemName}`} value={item.status} onChange={(event) => onUpdateStatus(item.id, event.target.value)}>
            {SWIFT_COLLECTION_STATUSES.map((status) => <option key={status} value={status}>{status.replace('_', ' ')}</option>)}
          </select>
          <button type="button" onClick={() => onDelete(item.id)} aria-label={`Delete ${item.itemName}`}>×</button>
        </div>
      </article>)}
    </div>
  </div>
}

function SwiftEventRow({ event, onDelete }) {
  return <article className="swift-event-row">
    <div>
      <strong>{event.title}</strong>
      <span>{event.date || 'No date'} · {event.kind}{event.recurring ? ' · annual' : ''}</span>
      {event.source && <small>Source: {event.source}</small>}
      {event.notes && <small>{event.notes}</small>}
    </div>
    <div className="swift-event-badge-group">
      {event.predicted ? <span className="swift-badge predicted">Predicted{typeof event.confidence === 'number' ? ` · ${event.confidence}%` : ''}</span> : <span className="swift-badge logged">Logged</span>}
      <button type="button" onClick={() => onDelete(event.id)} aria-label={`Delete ${event.title}`}>×</button>
    </div>
  </article>
}

function SwiftEventsPanel({ events, onAdd, onDelete }) {
  const [isAdding, setIsAdding] = useState(false)
  const [form, setForm] = useState({ title: '', date: '', kind: 'anniversary', recurring: false, predicted: false, confidence: '', source: '', notes: '' })
  const [formError, setFormError] = useState('')
  const today = new Date().toISOString().slice(0, 10)
  const upcoming = events.filter((event) => !event.date || event.date >= today)
  const past = events.filter((event) => event.date && event.date < today)

  function updateField(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  async function submit(event) {
    event.preventDefault()
    const cleanTitle = form.title.trim()
    if (!cleanTitle) {
      setFormError('Give the event a title first.')
      return
    }
    try {
      await onAdd({
        title: cleanTitle,
        date: form.date || null,
        kind: form.kind,
        recurring: form.recurring,
        predicted: form.predicted,
        confidence: form.predicted && form.confidence.trim() ? Number(form.confidence) : null,
        source: form.source.trim() || null,
        notes: form.notes.trim() || null,
      })
      setForm({ title: '', date: '', kind: 'anniversary', recurring: false, predicted: false, confidence: '', source: '', notes: '' })
      setFormError('')
      setIsAdding(false)
    } catch (error) {
      setFormError(error.message || 'The event could not be saved.')
    }
  }

  return <div className="swift-tab-panel">
    <div className="swift-panel-toolbar">
      <p className="swift-panel-note">Forecasts and logged dates stay visually distinct — a guess never renders as a fact.</p>
      <Button tone="coral" type="button" onClick={() => setIsAdding((open) => !open)}>{isAdding ? 'Close' : 'Add event'}</Button>
    </div>

    {isAdding && <form className="swift-item-form" onSubmit={submit}>
      <input value={form.title} onChange={(event) => updateField('title', event.target.value)} placeholder="Event title" autoFocus />
      <input type="date" value={form.date} onChange={(event) => updateField('date', event.target.value)} aria-label="Date" />
      <select value={form.kind} onChange={(event) => updateField('kind', event.target.value)} aria-label="Kind">
        {SWIFT_EVENT_KINDS.map((kind) => <option key={kind} value={kind}>{kind}</option>)}
      </select>
      <label className="swift-checkbox"><input type="checkbox" checked={form.recurring} onChange={(event) => updateField('recurring', event.target.checked)} /> Recurring annually</label>
      <label className="swift-checkbox"><input type="checkbox" checked={form.predicted} onChange={(event) => updateField('predicted', event.target.checked)} /> This is a prediction, not a fact</label>
      {form.predicted && <input value={form.confidence} onChange={(event) => updateField('confidence', event.target.value)} placeholder="Confidence 0-100" inputMode="numeric" />}
      <input value={form.source} onChange={(event) => updateField('source', event.target.value)} placeholder="Source / reasoning" />
      <input className="swift-item-notes" value={form.notes} onChange={(event) => updateField('notes', event.target.value)} placeholder="Notes" />
      <Button tone="coral" type="submit">Save event</Button>
      {formError && <p role="alert">{formError}</p>}
    </form>}

    <section className="swift-event-section">
      <div className="instrument-heading"><span>Upcoming</span><b>{upcoming.length}</b></div>
      <div className="swift-event-list">{upcoming.length ? upcoming.map((event) => <SwiftEventRow event={event} onDelete={onDelete} key={event.id} />) : <p className="empty-state">Nothing upcoming.</p>}</div>
    </section>
    {past.length > 0 && <details className="task-done-list"><summary>{past.length} past</summary>{past.map((event) => <SwiftEventRow event={event} onDelete={onDelete} key={event.id} />)}</details>}
  </div>
}

function SwiftView({ watches, collection, events, onAddCollectionItem, onUpdateCollectionStatus, onDeleteCollectionItem, onAddEvent, onDeleteEvent }) {
  const [tab, setTab] = useState('Watch')

  return <section className="swift-view" aria-labelledby="swift-heading">
    <header className="view-header">
      <div>
        <p className="eyebrow">System index / 08</p>
        <h2 id="swift-heading">Swift field</h2>
        <p>Swiftwatch status, the collection tracker, and the prediction calendar for Invisible String Theory.</p>
      </div>
    </header>
    <div className="registry-controls swift-tabs" role="group" aria-label="Swift view tabs">
      {['Watch', 'Collection', 'Calendar'].map((option) => <button className={tab === option ? 'selected' : ''} key={option} type="button" onClick={() => setTab(option)}>{option}</button>)}
    </div>
    {tab === 'Watch' && <SwiftWatchPanel watches={watches} />}
    {tab === 'Collection' && <SwiftCollectionPanel items={collection} onAdd={onAddCollectionItem} onUpdateStatus={onUpdateCollectionStatus} onDelete={onDeleteCollectionItem} />}
    {tab === 'Calendar' && <SwiftEventsPanel events={events} onAdd={onAddEvent} onDelete={onDeleteEvent} />}
  </section>
}

function daysUntil(dateStr) {
  if (!dateStr) return null
  const target = new Date(`${dateStr}T00:00:00`)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Math.round((target - today) / 86400000)
}

function TravelEntryRow({ entry, isLowest, onDelete }) {
  return <article className="swift-item-row">
    <div>
      <strong>{formatSwiftPrice(entry.priceCents, entry.currency)}</strong>
      <span>checked {entry.checkedOn}{entry.route ? ` · ${entry.route}` : ''}</span>
      {entry.notes && <small>{entry.notes}</small>}
    </div>
    <div className="swift-event-badge-group">
      {isLowest && <span className="swift-badge logged">Lowest seen</span>}
      <button type="button" onClick={() => onDelete(entry.id)} aria-label={`Delete price check from ${entry.checkedOn}`}>×</button>
    </div>
  </article>
}

function TravelView({ entries, onAdd, onDelete }) {
  const [isAdding, setIsAdding] = useState(false)
  const [form, setForm] = useState({ tripName: '', route: '', departDate: '', returnDate: '', priceDollars: '', checkedOn: new Date().toISOString().slice(0, 10), notes: '' })
  const [formError, setFormError] = useState('')

  function updateField(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  async function submit(event) {
    event.preventDefault()
    const cleanTrip = form.tripName.trim()
    const priceNum = Number(form.priceDollars)
    if (!cleanTrip) { setFormError('Give the trip a name first.'); return }
    if (!form.priceDollars.trim() || Number.isNaN(priceNum) || priceNum <= 0) { setFormError('Enter a valid price.'); return }
    try {
      await onAdd({
        tripName: cleanTrip,
        route: form.route.trim() || null,
        departDate: form.departDate || null,
        returnDate: form.returnDate || null,
        priceCents: Math.round(priceNum * 100),
        currency: 'USD',
        checkedOn: form.checkedOn || new Date().toISOString().slice(0, 10),
        notes: form.notes.trim() || null,
      })
      setForm((current) => ({ ...current, priceDollars: '', notes: '', checkedOn: new Date().toISOString().slice(0, 10) }))
      setFormError('')
      setIsAdding(false)
    } catch (error) {
      setFormError(error.message || 'The price check could not be saved.')
    }
  }

  const trips = new Map()
  for (const entry of entries) {
    const tripKey = entry.tripName.trim().toLowerCase()
    if (!trips.has(tripKey)) trips.set(tripKey, [])
    trips.get(tripKey).push(entry)
  }

  return <section className="travel-view" aria-labelledby="travel-heading">
    <header className="view-header">
      <div>
        <p className="eyebrow">System index / 09</p>
        <h2 id="travel-heading">Travel field</h2>
        <p>Manual price log for trips you're watching. Log a price whenever you check, and the lowest seen gets flagged.</p>
      </div>
      <Button tone="coral" type="button" onClick={() => setIsAdding((open) => !open)}>{isAdding ? 'Close' : 'Log a price'}</Button>
    </header>

    {isAdding && <form className="swift-item-form" onSubmit={submit}>
      <input value={form.tripName} onChange={(event) => updateField('tripName', event.target.value)} placeholder="Trip name (e.g. PAX Unplugged)" autoFocus />
      <input value={form.route} onChange={(event) => updateField('route', event.target.value)} placeholder="Route (e.g. ATL-PHL round trip)" />
      <input type="date" value={form.departDate} onChange={(event) => updateField('departDate', event.target.value)} aria-label="Depart date" />
      <input type="date" value={form.returnDate} onChange={(event) => updateField('returnDate', event.target.value)} aria-label="Return date" />
      <input value={form.priceDollars} onChange={(event) => updateField('priceDollars', event.target.value)} placeholder="Price (USD)" inputMode="decimal" />
      <input type="date" value={form.checkedOn} onChange={(event) => updateField('checkedOn', event.target.value)} aria-label="Checked on" />
      <input className="swift-item-notes" value={form.notes} onChange={(event) => updateField('notes', event.target.value)} placeholder="Notes (airline, times, source site)" />
      <Button tone="coral" type="submit">Save price check</Button>
      {formError && <p role="alert">{formError}</p>}
    </form>}

    {trips.size === 0 && <p className="empty-state">No price checks logged yet. Log the first one above.</p>}

    {[...trips.entries()].map(([tripName, tripEntries]) => {
      const sorted = [...tripEntries].sort((a, b) => (a.checkedOn < b.checkedOn ? 1 : -1))
      const lowestCents = Math.min(...tripEntries.map((entry) => entry.priceCents))
      const first = tripEntries[0]
      const departIn = daysUntil(first.departDate)
      return { tripName, sorted, lowestCents, first, departIn }
    }).sort((a, b) => {
      const aSoon = a.departIn != null && a.departIn >= 0
      const bSoon = b.departIn != null && b.departIn >= 0
      if (aSoon && bSoon) return a.departIn - b.departIn
      return aSoon ? -1 : bSoon ? 1 : 0
    }).map(({ tripName, sorted, lowestCents, first, departIn }, index) => {
      const isSoonest = index === 0 && departIn != null && departIn >= 0
      return <section key={tripName} className={`swift-event-section${isSoonest ? ' travel-soonest' : ''}`}>
        <div className="instrument-heading">
          <span>{first.tripName}{first.route ? ` · ${first.route}` : ''}</span>
          <b>{sorted.length} check{sorted.length === 1 ? '' : 's'}{departIn != null && departIn >= 0 ? ` · ${departIn}d to departure` : ''}</b>
        </div>
        <div className="swift-collection-list">
          {sorted.map((entry) => <TravelEntryRow key={entry.id} entry={entry} isLowest={entry.priceCents === lowestCents} onDelete={onDelete} />)}
        </div>
      </section>
    })}
  </section>
}

function App() {
  const [activeView, setActiveView] = useState('Horizon')
  const [navCollapsed, setNavCollapsed] = useState(() => {
    try { return window.localStorage.getItem('system-horizon-nav-collapsed') === 'true' }
    catch { return false }
  })
  const [openNavGroups, setOpenNavGroups] = useState(defaultOpenNavGroups)
  const [session, setSession] = useState(null)
  const [projects, setProjects] = useState([])
  const [selectedProjectId, setSelectedProjectId] = useState(null)
  const [tasks, setTasks] = useState([])
  const [events, setEvents] = useState([])
  const [jobs, setJobs] = useState([])
  const [jobError, setJobError] = useState('')
  // A second, independent session: the job pipeline is a different Supabase
  // project, so signing in to the app does not sign in to it. See NORTH_STAR M11.
  const [jobSession, setJobSession] = useState(null)
  const [repoHealth, setRepoHealth] = useState([])
  const [repoHealthError, setRepoHealthError] = useState('')
  const [swiftWatch, setSwiftWatch] = useState([])
  const [swiftCollection, setSwiftCollection] = useState([])
  const [swiftEvents, setSwiftEvents] = useState([])
  const [travelWatch, setTravelWatch] = useState([])
  const [captures, setCaptures] = useState([])
  const [now, setNow] = useState(null)
  // M12. The activity log behind Pulse's stream.
  const [activity, setActivity] = useState([])
  const [activityError, setActivityError] = useState('')
  // Counts log writes that failed AFTER their mutation already committed. The
  // client has no transaction to roll back, and section 4 forbids swallowing
  // it, so the gap is counted and shown. Session-scoped on purpose: it clears
  // on reload because the write is NOT retried -- retrying an append-only log
  // risks duplicate entries, which is worse than a gap the UI admits to.
  const [activityLogFailures, setActivityLogFailures] = useState(0)
  const [databaseError, setDatabaseError] = useState('')
  const greeting = useMemo(() => new Date().getHours() < 12 ? 'Morning field check' : new Date().getHours() < 18 ? 'Afternoon field check' : 'Evening field check', [])
  // The footer indicator is in the persistent chrome, so it is the one status
  // visible from every view -- it must be able to report a bad state.
  const sync = syncStatus({ databaseError, sourceErrors: [jobError, repoHealthError] })

  async function loadProjects() {
    const { data, error } = await supabase.from('horizon_projects').select('*').order('last_activity', { ascending: false, nullsFirst: false })
    if (error) throw error
    const projectRows = data.length ? data : await initializePortfolioRegistry()
    const mapped = projectRows.map(projectFromRow)
    setProjects(mapped)
    setSelectedProjectId((current) => current && mapped.some((project) => project.id === current) ? current : mapped[0]?.id ?? null)
  }

  async function initializePortfolioRegistry() {
    const { data, error } = await supabase.from('horizon_projects').upsert(initialProjects.map(projectToRow), { onConflict: 'owner,name' }).select()
    if (error) throw error
    return data
  }

  async function loadTasks() {
    const { data, error } = await supabase.from('horizon_tasks').select('*').order('created_at', { ascending: false })
    if (error) throw error
    setTasks((data ?? []).map(taskFromRow))
  }

  async function loadEvents() {
    const { data, error } = await supabase.from('horizon_events').select('*').order('event_date', { ascending: true })
    if (error) throw error
    setEvents((data ?? []).map(eventFromRow))
  }

  // Does not query while signed out of the job project. Reading as anon returns a
  // permission error, and reporting that as a failure would be wrong: it is not
  // broken, it is unauthenticated. The signed-out state is carried by jobSession,
  // and jobError stays reserved for things that are actually wrong. The session is
  // passed in rather than read from the closure so the effect's dependency list
  // fully accounts for what this reads (react-hooks/exhaustive-deps).
  async function loadJobPipeline(authSession) {
    if (!authSession) {
      setJobs([])
      setJobError('')
      return
    }
    const { data, error } = await jobPipeline.from('dashboard_jobs').select('id,status,title,organization,location,match_percent,recommendation,post_url,deadline,submitted,ws_activity_date,ws_reported').order('last_update', { ascending: false })
    if (error) {
      setJobs([])
      setJobError(error.message || 'Could not load the Claude Code job pipeline.')
      return
    }
    setJobs(data ?? [])
    setJobError('')
  }

  // Reports its own failure instead of throwing, so one dead source cannot
  // blank the whole dashboard and Home's Needs Attention can still show Career.
  async function loadRepoHealth() {
    const { data, error } = await supabase.from('horizon_repo_health').select('*').order('repo_name', { ascending: true })
    if (error) {
      setRepoHealth([])
      setRepoHealthError(error.message || 'Could not load repository health.')
      return
    }
    setRepoHealth((data ?? []).map(repoHealthFromRow))
    setRepoHealthError('')
  }

  async function loadSwiftWatch() {
    const { data, error } = await supabase.from('horizon_swift_watch').select('*').order('watch_name', { ascending: true })
    if (error) throw error
    setSwiftWatch((data ?? []).map(swiftWatchFromRow))
  }

  async function loadSwiftCollection() {
    const { data, error } = await supabase.from('horizon_swift_collection').select('*').order('priority', { ascending: true })
    if (error) throw error
    setSwiftCollection((data ?? []).map(swiftCollectionFromRow))
  }

  async function loadSwiftEvents() {
    const { data, error } = await supabase.from('horizon_swift_events').select('*').order('event_date', { ascending: true })
    if (error) throw error
    setSwiftEvents((data ?? []).map(swiftEventFromRow))
  }

  async function loadTravelWatch() {
    const { data, error } = await supabase.from('horizon_travel_watch').select('*').order('checked_on', { ascending: false })
    if (error) throw error
    setTravelWatch((data ?? []).map(travelFromRow))
  }

  // M12. Follows loadRepoHealth rather than loadTasks: it keeps its own error
  // state instead of throwing, because Pulse can still render the handoff half
  // of its stream without the activity half, and the whole app must not fail to
  // load over one optional panel. The error is NAMED in the stream, not hidden.
  async function loadActivity() {
    const { data, error } = await supabase.from('horizon_activity').select('*').order('occurred_at', { ascending: false }).limit(200)
    if (error) {
      setActivity([])
      setActivityError(error.message || 'Could not load your activity.')
      return
    }
    setActivity((data ?? []).map(activityFromRow))
    setActivityError('')
  }

  async function loadCaptures() {
    const { data, error } = await supabase.from('horizon_capture').select('*').order('created_at', { ascending: false })
    if (error) throw error
    setCaptures((data ?? []).map(captureFromRow))
  }

  // horizon_now holds at most one row per owner (owner is the primary key), so
  // an empty result is the normal "nothing chosen yet" state, not an error.
  async function loadNow() {
    const { data, error } = await supabase.from('horizon_now').select('*').maybeSingle()
    if (error) throw error
    setNow(data ? nowFromRow(data) : null)
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: subscription } = supabase.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession))
    return () => subscription.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    try { window.localStorage.setItem('system-horizon-nav-collapsed', String(navCollapsed)) }
    catch { /* Navigation preference is optional when storage is blocked. */ }
  }, [navCollapsed])

  // Tracks the job project's own session. Separate storage key per project, so
  // this never disturbs the app session above (asserted in jobPipeline.test.mjs).
  useEffect(() => {
    jobPipeline.auth.getSession().then(({ data }) => setJobSession(data.session))
    const { data: subscription } = jobPipeline.auth.onAuthStateChange((_event, nextSession) => setJobSession(nextSession))
    return () => subscription.subscription.unsubscribe()
  }, [])

  // Also re-runs when jobSession changes, so connecting the job pipeline from
  // Career immediately refills it. That reloads the rest of the dashboard too,
  // which is a fair price: it happens once per sign-in and keeps every panel
  // consistent, and a second effect for jobs alone tripped exhaustive-deps.
  useEffect(() => {
    if (!session) return
    Promise.all([loadProjects(), loadTasks(), loadEvents(), loadJobPipeline(jobSession), loadRepoHealth(), loadSwiftWatch(), loadSwiftCollection(), loadSwiftEvents(), loadTravelWatch(), loadCaptures(), loadNow(), loadActivity()]).catch((error) => setDatabaseError(error.message || 'Could not load private records.'))
  }, [session, jobSession])

  async function addProject(project) {
    const { data, error } = await supabase.from('horizon_projects').insert(projectToRow(project)).select().single()
    if (error) throw error
    const saved = projectFromRow(data)
    setProjects((current) => [saved, ...current])
    setSelectedProjectId(saved.id)
    await logActivity(projectAddedActivity(saved))
  }

  async function seedProjects() {
    try {
      const rows = await initializePortfolioRegistry()
      await loadProjects()
      // ONE entry, not 16. A line per project would bury Taylor's own actions
      // under machine noise, which is the exact failure Pulse exists to avoid.
      await logActivity(registryResyncedActivity(rows?.length ?? 0))
    } catch (error) {
      setDatabaseError(error.message || 'Could not load the portfolio registry.')
    }
  }

  function openProject(projectId) {
    setSelectedProjectId(projectId)
    setActiveView('ProjectDetail')
  }

  function toggleNavGroup(groupId) {
    setOpenNavGroups((current) => {
      const next = new Set(current)
      if (next.has(groupId)) next.delete(groupId)
      else next.add(groupId)
      return next
    })
  }

  // M12. Appends ONE row to horizon_activity. Never updates, never deletes --
  // the append-only guarantee lives in activityLog.js, which exposes no such
  // path, and a grep over src/ proves no update/delete call exists here either.
  //
  // 🛑 It must never break the mutation that triggered it. The primary write has
  // already committed by the time this runs, so a failure here is a GAP IN THE
  // LOG, not a failed action: it is counted and surfaced in Pulse's stream
  // header rather than raised as an error over work that actually succeeded.
  async function logActivity(row) {
    try {
      // activityRow throws on a kind outside the closed set, which is a
      // programming error -- caught here so it can never reach Taylor as a
      // broken action.
      const { data, error } = await supabase.from('horizon_activity').insert(row).select().single()
      if (error) throw error
      setActivity((current) => [activityFromRow(data), ...current])
    } catch {
      setActivityLogFailures((count) => count + 1)
    }
  }

  // The only thing that records project activity (Q14, answered 2026-09-27:
  // task movement counts, bookkeeping does not). Home's Active Work ranking
  // reads last_activity, so without this it stays permanently tied.
  async function touchProjectActivity(projectId) {
    if (!projectId) return
    const stamp = new Date().toISOString()
    const { error } = await supabase.from('horizon_projects').update({ last_activity: stamp }).eq('id', projectId)
    if (error) { setDatabaseError(error.message || 'Could not record project activity.'); return }
    setProjects((current) => current.map((project) => project.id === projectId ? { ...project, lastActivity: stamp } : project))
  }

  async function addTask(task) {
    const { data, error } = await supabase.from('horizon_tasks').insert(taskToRow(task)).select().single()
    if (error) { setDatabaseError(error.message || 'Could not save the task.'); return }
    const saved = taskFromRow(data)
    setTasks((current) => [saved, ...current])
    await touchProjectActivity(saved.projectId)
    await logActivity(taskCreatedActivity(saved))
  }

  // M12. Same insert as addTask, but it RETURNS the error message instead of
  // raising it globally, because Pulse's composer must keep the typed text on
  // screen next to the reason (the M3 rule: never lose a thought). Mirrors
  // addCapture's contract -- '' means saved.
  async function addTaskFromPulse(task) {
    const { data, error } = await supabase.from('horizon_tasks').insert(taskToRow(task)).select().single()
    if (error) return error.message || 'Could not save the task.'
    const saved = taskFromRow(data)
    setTasks((current) => [saved, ...current])
    await touchProjectActivity(saved.projectId)
    await logActivity(taskCreatedActivity(saved))
    return ''
  }

  async function updateTaskStatus(id, status) {
    // Captured BEFORE the write: the summary names both ends of the move, and
    // afterwards the old status is gone. "Changed status" without the ends does
    // not tell her what happened.
    const previous = tasks.find((task) => task.id === id)
    const patch = { status, completed_at: status === 'Done' ? new Date().toISOString() : null }
    const { data, error } = await supabase.from('horizon_tasks').update(patch).eq('id', id).select().single()
    if (error) { setDatabaseError(error.message || 'Could not update the task.'); return }
    const saved = taskFromRow(data)
    setTasks((current) => current.map((task) => task.id === id ? saved : task))
    await touchProjectActivity(saved.projectId)
    await logActivity(taskStatusActivity(saved, previous?.status ?? null, status))
  }

  // Assigning a project also stamps that project's last_activity, same as a status
  // change does (Q14). Filing a task under a project is activity on it, and this is
  // the write that finally gives M6's recency ranking something to discriminate on:
  // every task was unassigned, so nothing could stamp anything.
  async function updateTaskProject(task, value) {
    if (!isProjectChange(task, value)) return
    const projectId = normalizeProjectSelection(value)
    const { data, error } = await supabase.from('horizon_tasks').update({ project_id: projectId }).eq('id', task.id).select().single()
    if (error) { setDatabaseError(error.message || 'Could not change the task project.'); return }
    const saved = taskFromRow(data)
    setTasks((current) => current.map((item) => item.id === task.id ? saved : item))
    await touchProjectActivity(saved.projectId)
    await logActivity(taskLinkedActivity(saved, projectId, projects.find((project) => project.id === projectId)?.name ?? null))
  }

  // M9. Only none <-> candidate: nextPromotionState returns null for 'promoted',
  // which a real implementation session owns, so SH refuses the write rather than
  // silently no-opping. Nothing outside this column is touched -- no HANDOFF.md, no
  // vault file, no repo (sections 2 and 5).
  async function updateTaskPromotion(task) {
    const promotionState = nextPromotionState(task.promotionState)
    if (promotionState === null) {
      setDatabaseError('That task is already promoted. Only an implementation session changes a promoted task.')
      return
    }
    const { data, error } = await supabase.from('horizon_tasks').update({ promotion_state: promotionState }).eq('id', task.id).select().single()
    if (error) { setDatabaseError(error.message || 'Could not change the handoff state.'); return }
    const saved = taskFromRow(data)
    setTasks((current) => current.map((item) => item.id === task.id ? saved : item))
    // task_flagged, NOT task_status: marking a handoff candidate is not a
    // status change, and a line reading "status changed" when the status did
    // not change is a small lie the log should not tell.
    await logActivity(taskFlaggedActivity(saved, promotionState))
  }

  async function deleteTask(id) {
    // Captured before the delete, because afterwards there is nothing left to
    // name. horizon_activity.subject_id has no FK precisely so this row can
    // outlive the task it describes.
    const doomed = tasks.find((task) => task.id === id)
    setTasks((current) => current.filter((task) => task.id !== id))
    const { error } = await supabase.from('horizon_tasks').delete().eq('id', id)
    if (error) { setDatabaseError(error.message || 'Could not delete the task.'); await loadTasks(); return }
    // horizon_now.task_id is `on delete set null`, so mirror that locally
    // instead of leaving a Now pointing at a task that no longer exists.
    setNow((current) => current && current.taskId === id ? { ...current, taskId: null } : current)
    if (doomed) await logActivity(taskDeletedActivity(doomed))
  }

  // Returns an error message rather than throwing, so the header control can
  // show it and keep the typed text on screen (M3 acceptance).
  async function addCapture(body) {
    const { data, error } = await supabase.from('horizon_capture').insert(captureToRow(body)).select().single()
    if (error) return error.message || 'Could not save the capture.'
    const saved = captureFromRow(data)
    setCaptures((current) => [saved, ...current])
    // A capture carries no project, so this row's project_id is null and it
    // renders in portfolio scope only. That is a real state, not a gap.
    await logActivity(captureAddedActivity(saved))
    return ''
  }

  async function applyCaptureRoute(id, patch) {
    const { data, error } = await supabase.from('horizon_capture').update(patch).eq('id', id).select().single()
    if (error) { setDatabaseError(error.message || 'Could not route the capture.'); return }
    const saved = captureFromRow(data)
    setCaptures((current) => current.map((capture) => capture.id === id ? saved : capture))
  }

  async function dismissCapture(capture) {
    await applyCaptureRoute(capture.id, routeCapturePatch('dismissed'))
  }

  async function captureIntoTask(capture) {
    // horizon_tasks.name is capped at 200 characters and a capture can run to
    // 2000, so a long capture keeps its full text in notes rather than losing
    // the tail to the task name.
    const body = capture.body.trim()
    const isLong = body.length > 200
    const { data, error } = await supabase.from('horizon_tasks').insert(taskToRow({ name: isLong ? body.slice(0, 200) : body, status: 'Active', notes: isLong ? body : null })).select().single()
    if (error) { setDatabaseError(error.message || 'Could not turn the capture into a task.'); return }
    const task = taskFromRow(data)
    setTasks((current) => [task, ...current])
    await applyCaptureRoute(capture.id, routeCapturePatch('task', task.id))
    await logActivity(taskCreatedActivity(task))
  }

  // One atomic upsert on the owner primary key, so Now is never briefly empty.
  async function chooseNow(taskId, note) {
    if (!session?.user?.id) { setDatabaseError('Sign in again before setting Now.'); return }
    const { data, error } = await supabase.from('horizon_now').upsert({ owner: session.user.id, ...nowToRow(taskId, note) }, { onConflict: 'owner' }).select().single()
    if (error) { setDatabaseError(error.message || 'Could not set the next true thing.'); return }
    setNow(nowFromRow(data))
  }

  // Writes only the two capacity columns. horizon_now.set_at means "when I chose
  // my next true thing", so reporting capacity must not restamp it, and must not
  // clear a task_id or note that are still current.
  async function chooseCapacity(capacity) {
    if (!session?.user?.id) { setDatabaseError('Sign in again before setting capacity.'); return }
    const { data, error } = await supabase.from('horizon_now').upsert({ owner: session.user.id, ...capacityToRow(capacity) }, { onConflict: 'owner' }).select().single()
    if (error) { setDatabaseError(error.message || 'Could not record your capacity.'); return }
    setNow(nowFromRow(data))
  }

  async function addEvent(event) {
    const { data, error } = await supabase.from('horizon_events').insert(eventToRow(event)).select().single()
    if (error) { setDatabaseError(error.message || 'Could not save the event.'); return }
    const saved = eventFromRow(data)
    setEvents((current) => [...current, saved].sort((a, b) => a.date < b.date ? -1 : 1))
    await logActivity(eventAddedActivity(saved))
  }

  // M8. Called ONLY from the Calendar sync control: Google requires the token
  // request to come from a user gesture, and NORTH_STAR forbids a background
  // scheduler. There is deliberately no sync-on-mount and no interval.
  //
  // 🛑 The access token stays in this function. It is never stored, never put
  // into state, and never logged.
  async function syncGoogleCalendar() {
    const accessToken = await requestAccessToken()
    const googleEvents = await fetchGoogleEvents(accessToken)

    // Read the existing Google rows from the database rather than from component
    // state: the reconcile compares database-shaped fields, and filtering to
    // source='google' here is what guarantees an sh-native row can never become a
    // deletion candidate.
    const { data: existingRows, error: readError } = await supabase
      .from('horizon_events')
      .select('id,source,external_id,title,event_date,starts_at,ends_at,notes')
      .eq('source', SOURCE_GOOGLE)
    if (readError) throw new Error(readError.message || 'Could not read the existing Google events.')

    const plan = reconcileGoogleEvents(googleEvents, existingRows ?? [])

    if (plan.toInsert.length) {
      const { error } = await supabase.from('horizon_events').insert(plan.toInsert)
      if (error) throw new Error(error.message || 'Could not add the new Google events.')
    }
    for (const row of plan.toUpdate) {
      const { id, ...patch } = row
      const { error } = await supabase.from('horizon_events').update(patch).eq('id', id)
      if (error) throw new Error(error.message || 'Could not update a Google event.')
    }
    if (plan.toDelete.length) {
      // Scoped by source as well as id: a belt-and-braces guard so a bug in the
      // reconcile still cannot delete one of her own events.
      const { error } = await supabase.from('horizon_events').delete()
        .eq('source', SOURCE_GOOGLE)
        .in('id', plan.toDelete.map((row) => row.id))
      if (error) throw new Error(error.message || 'Could not remove cancelled Google events.')
    }

    await loadEvents()
    // ONE entry, never one per event. Her 2026-10-02 sync reconciled 36 events;
    // 36 rows would bury her own actions under machine noise. A zero-change sync
    // still logs, because "already up to date" is the outcome that would have
    // made the 2026-10-02 idempotency bug visible.
    await logActivity(calendarSyncedActivity({ inserted: plan.toInsert.length, updated: plan.toUpdate.length, deleted: plan.toDelete.length }))
    return describeSync(plan)
  }

  async function deleteEvent(id) {
    setEvents((current) => current.filter((event) => event.id !== id))
    const { error } = await supabase.from('horizon_events').delete().eq('id', id)
    if (error) { setDatabaseError(error.message || 'Could not delete the event.'); await loadEvents() }
  }

  async function addSwiftCollectionItem(item) {
    const { data, error } = await supabase.from('horizon_swift_collection').insert(swiftCollectionToRow(item)).select().single()
    if (error) { setDatabaseError(error.message || 'Could not save the collection item.'); return }
    setSwiftCollection((current) => [swiftCollectionFromRow(data), ...current])
  }

  async function updateSwiftCollectionStatus(id, status) {
    const { data, error } = await supabase.from('horizon_swift_collection').update({ status }).eq('id', id).select().single()
    if (error) { setDatabaseError(error.message || 'Could not update the collection item.'); return }
    const saved = swiftCollectionFromRow(data)
    setSwiftCollection((current) => current.map((item) => item.id === id ? saved : item))
  }

  async function deleteSwiftCollectionItem(id) {
    setSwiftCollection((current) => current.filter((item) => item.id !== id))
    const { error } = await supabase.from('horizon_swift_collection').delete().eq('id', id)
    if (error) { setDatabaseError(error.message || 'Could not delete the collection item.'); await loadSwiftCollection() }
  }

  async function addSwiftEvent(event) {
    const { data, error } = await supabase.from('horizon_swift_events').insert(swiftEventToRow(event)).select().single()
    if (error) { setDatabaseError(error.message || 'Could not save the event.'); return }
    setSwiftEvents((current) => [...current, swiftEventFromRow(data)].sort((a, b) => (a.date || '') < (b.date || '') ? -1 : 1))
  }

  async function deleteSwiftEvent(id) {
    setSwiftEvents((current) => current.filter((event) => event.id !== id))
    const { error } = await supabase.from('horizon_swift_events').delete().eq('id', id)
    if (error) { setDatabaseError(error.message || 'Could not delete the event.'); await loadSwiftEvents() }
  }

  async function addTravelEntry(entry) {
    const { data, error } = await supabase.from('horizon_travel_watch').insert(travelToRow(entry)).select().single()
    if (error) throw error
    setTravelWatch((current) => [travelFromRow(data), ...current])
  }

  async function deleteTravelEntry(id) {
    setTravelWatch((current) => current.filter((entry) => entry.id !== id))
    const { error } = await supabase.from('horizon_travel_watch').delete().eq('id', id)
    if (error) { setDatabaseError(error.message || 'Could not delete the price check.'); await loadTravelWatch() }
  }

  if (!session) return <AccessGate />

  const selectedProject = projects.find((project) => project.id === selectedProjectId)
  const pageTitle = activeView === 'Horizon' ? 'System Horizon' : activeView === 'ProjectDetail' ? (selectedProject?.name ?? 'Project') : activeView

  const isWarRoom = activeView === 'War Room'

  return <div className="app-provider">
    <div className={`app-shell${navCollapsed ? ' nav-collapsed' : ''}${isWarRoom ? ' warroom-active' : ''}`}>
      <aside className="side-nav" aria-label="Primary navigation">
        <div className="side-nav-head">
          <button className="brand-mark" type="button" aria-label="Open Horizon" onClick={() => setActiveView('Horizon')}><span>SH</span><i aria-hidden="true" /></button>
          <button className="nav-collapse-toggle" type="button" aria-label={navCollapsed ? 'Expand navigation' : 'Collapse navigation'} aria-pressed={navCollapsed} onClick={() => setNavCollapsed((collapsed) => !collapsed)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="11 6 5 12 11 18" /><polyline points="17 6 11 12 17 18" /></svg>
          </button>
        </div>
        <nav>
          <div className="nav-utility">
            {navUtilityItems.map((label) => <NavItem key={label} label={label} activeView={activeView} onSelect={setActiveView} />)}
          </div>
          {navGroups.map((group) => {
            // Collapsed groups keep their items in the DOM and hide them in CSS:
            // the 1000px and 680px layouts hide the group toggles entirely, so a
            // JS-only collapse would strand Side Quests' views on narrow screens.
            const expanded = navCollapsed || group.direct || openNavGroups.has(group.id)
            return <div className={`nav-group${group.tier === 'side' ? ' nav-group-side' : ''}${expanded ? '' : ' nav-group-collapsed'}`} key={group.id}>
              {!navCollapsed && !group.direct && <button type="button" className="nav-group-toggle" aria-expanded={openNavGroups.has(group.id)} onClick={() => toggleNavGroup(group.id)}>
                <span>{group.label}</span>
                <i className={`nav-group-chevron${openNavGroups.has(group.id) ? ' open' : ''}`} aria-hidden="true">›</i>
              </button>}
              {group.items.map((label) => <NavItem key={label} label={label} activeView={activeView} onSelect={setActiveView} />)}
            </div>
          })}
        </nav>
        <div className="nav-footer"><Signal tone={sync.tone} /><span>{sync.label}</span></div>
      </aside>

      <main className={isWarRoom ? 'main-content warroom-main' : 'main-content'}>
        <header className="topbar">
          <div><span>{greeting}</span><h1>{pageTitle}</h1></div>
          <div className="topbar-tools"><label className="search-field"><span>Search</span><input aria-label="Search System Horizon" placeholder="Find a system" /></label><CaptureControl onSave={addCapture} /><Button type="button" onClick={() => supabase.auth.signOut()}>Sign out</Button><DateReadout /></div>
        </header>
        {databaseError && <p className="database-error" role="alert">Database error: {databaseError}</p>}
        {activeView === 'ProjectDetail' && selectedProject ? <ProjectDetailView project={selectedProject} tasks={tasks} onBack={() => setActiveView('Projects')} onAddTask={addTask} onUpdateTaskStatus={updateTaskStatus} onDeleteTask={deleteTask} />
          : activeView === 'Projects' ? <ProjectRegistry projects={projects} tasks={tasks} repoHealth={repoHealth} onAddProject={addProject} onSeedProjects={seedProjects} onOpenProject={openProject} />
          : activeView === 'Flow' ? <FlowView tasks={tasks} projects={projects} onOpenProjects={() => setActiveView('Projects')} onAddTask={addTask} onUpdateTaskStatus={updateTaskStatus} onUpdateTaskProject={updateTaskProject} onUpdateTaskPromotion={updateTaskPromotion} onDeleteTask={deleteTask} />
          : activeView === 'Pulse' ? <PulseView projects={projects} tasks={tasks} events={events} repoHealth={repoHealth} activity={activity} activityError={activityError} logFailures={activityLogFailures} onOpenProject={openProject} onAddTask={addTaskFromPulse} onCapture={addCapture} />
          : activeView === 'Calendar' ? <CalendarView events={events} projects={projects} tasks={tasks} onAddEvent={addEvent} onDeleteEvent={deleteEvent} onSyncGoogle={syncGoogleCalendar} onUpdateTaskStatus={updateTaskStatus} onDeleteTask={deleteTask} />
          : activeView === 'Career' ? <CareerView jobs={jobs} jobError={jobError} jobSignedIn={Boolean(jobSession)} />
          : activeView === 'Mirrors' ? <MirrorsView repoHealth={repoHealth} repoHealthError={repoHealthError} />
          : activeView === 'Archive' ? <ArchiveView />
          : activeView === 'Swift' ? <SwiftView watches={swiftWatch} collection={swiftCollection} events={swiftEvents} onAddCollectionItem={addSwiftCollectionItem} onUpdateCollectionStatus={updateSwiftCollectionStatus} onDeleteCollectionItem={deleteSwiftCollectionItem} onAddEvent={addSwiftEvent} onDeleteEvent={deleteSwiftEvent} />
          : activeView === 'Travel' ? <TravelView entries={travelWatch} onAdd={addTravelEntry} onDelete={deleteTravelEntry} />
          : activeView === 'War Room' ? <WarRoomView />
          : activeView === 'Reading' ? <ReadingView />
          : <Horizon projects={projects} tasks={tasks} now={now} captures={captures} events={events} jobs={jobs} jobError={jobError} jobSignedIn={Boolean(jobSession)} repoHealth={repoHealth} repoHealthError={repoHealthError} onProjects={() => setActiveView('Projects')} onOpenProject={openProject} onSelectView={setActiveView} onChooseNow={chooseNow} onChooseCapacity={chooseCapacity} onUpdateTaskStatus={updateTaskStatus} onCaptureIntoTask={captureIntoTask} onDismissCapture={dismissCapture} />}
      </main>
    </div>
  </div>
}

export default App
