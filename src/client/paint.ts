import {
  navigateToPost,
  requestExpandedMode,
  showLoginPrompt,
  showShareSheet,
} from '@devvit/web/client'
import type {T3} from '@devvit/web/shared'
import {
  Endpoint,
  type OkRsp,
  type RepairReq,
  type SaveRepairReq,
  type StateRsp,
} from '../shared/api.ts'
import {
  GRID,
  type Repair,
  SECONDS,
  SIZES,
  type Stroke,
  toPoint,
} from '../shared/repair.ts'
import {colourName} from './colours.ts'
import {paintRepair, paintStroke, place, prepare, thisPainting} from './draw.ts'
import {call, fetchState} from './fetch.ts'
import {count} from './prints.ts'
import {blob, crayon, tear} from './studio.ts'

const $ = <T extends HTMLElement>(id: string): T =>
  document.getElementById(id) as T

for (const cut of document.querySelectorAll<HTMLElement>('.cut')) crayon(cut)
const YOURS_ALONE_MS = 600
const painting = thisPainting()
const surround = new Image()
surround.src = `art/${painting.id}-view.jpg`
const surroundLoaded = surround.decode()
const patch = $<HTMLCanvasElement>('patch')
const view = $('view')
const state = await fetchState()
const repair: Repair = []
let ctx: CanvasRenderingContext2D
let colour = 0
let size = 1
let stroke: Stroke | undefined
let startedAt = 0
let ready = false
let over = false
let today: T3 | undefined
let onYes: (() => Promise<void>) | undefined

$('versus').textContent = `${painting.known}'s`
$('whose').textContent = `${painting.known}'s`
$('year').textContent = painting.year
$('credit').textContent = painting.credit
$<HTMLImageElement>('real').src = `art/${painting.id}-patch.jpg`
$<HTMLImageElement>('real').alt = `The real patch, by ${painting.painter}`

if (state?.repair) reveal(state.repair)
else if (state?.closed) showOver(state.closed.today)
else startPainting()

function showOver(closedToday: T3 | undefined): void {
  $('over').hidden = false
  $('over-today').hidden = !closedToday
  $('over-today').addEventListener('click', () => {
    if (closedToday) navigateToPost(closedToday)
  })
}

function choices(
  row: HTMLElement,
  count: number,
  chosen: number,
  dress: (button: HTMLButtonElement, i: number) => void,
  choose: (i: number) => void,
): void {
  for (let i = 0; i < count; i++) {
    const button = document.createElement('button')
    button.type = 'button'
    button.classList.toggle('on', i === chosen)
    button.ariaPressed = `${i === chosen}`
    dress(button, i)
    button.addEventListener('click', () => {
      choose(i)
      for (const other of row.children) {
        other.classList.toggle('on', other === button)
        other.ariaPressed = `${other === button}`
      }
    })
    row.append(button)
  }
}

function startPainting(): void {
  $('paint').hidden = false
  if (state?.player)
    $('whom').textContent = state.name
      ? `It goes on today's wall as u/${state.name}. You can delete it after.`
      : "It goes on today's wall under your Reddit name. You can delete it after."
  else
    $('whom').textContent =
      "You're logged out, so your repair won't be saved. Log in to Reddit to save it."
  $('whom').hidden = false
  void surroundLoaded.then(
    () => {
      view.style.backgroundImage = `url(${surround.src})`
      readyToPaint()
    },
    err => {
      console.error(`${surround.src}: ${err}`)
      readyToPaint()
    },
  )
  place($('hole'), painting.patchInView)
  tear($('hole'))
  ctx = prepare(patch)
  choices(
    $('colours'),
    painting.colours.length,
    colour,
    (button, i) => {
      const hex = painting.colours[i] as string
      button.innerHTML = blob(hex, i + 3)
      button.ariaLabel = `Colour ${i + 1}, ${colourName(hex)}`
    },
    i => {
      colour = i
    },
  )
  choices(
    $('sizes'),
    SIZES.length,
    size,
    (button, i) => {
      button.classList.add('cut')
      const dot = document.createElement('i')
      dot.style.width = dot.style.height = `${(SIZES[i] as number) * 1.4}px`
      button.append(dot)
      button.ariaLabel = i ? 'Wide brush' : 'Fine brush'
    },
    i => {
      size = i
    },
  )
  for (const cut of $('sizes').children) crayon(cut as HTMLElement)

  const noAndroidFlingToSwallowTheNextTap = (ev: TouchEvent): void =>
    ev.preventDefault()
  view.addEventListener('touchstart', noAndroidFlingToSwallowTheNextTap, {
    passive: false,
  })
  view.addEventListener('pointerdown', ev => {
    if (over || !ready) return
    ev.preventDefault()
    view.setPointerCapture(ev.pointerId)
    if (!startedAt) {
      startedAt = performance.now()
      $('hint').textContent = 'Paint!'
      tick()
    }
    stroke = [colour, size, ...at(ev)]
    repair.push(stroke)
    paintStroke(ctx, stroke, painting.colours)
  })
  view.addEventListener('pointermove', ev => {
    if (!stroke) return
    ev.preventDefault()
    for (const moved of ev.getCoalescedEvents?.() ?? [ev]) {
      const [x, y] = at(moved)
      if (x === stroke.at(-2) && y === stroke.at(-1)) continue
      stroke.push(x, y)
      paintStroke(ctx, stroke, painting.colours, stroke.length / 2 - 2)
    }
  })
  for (const lifted of ['pointerup', 'pointercancel'])
    view.addEventListener(lifted, () => {
      stroke = undefined
    })
  addEventListener('resize', () => {
    if (over) return
    ctx = prepare(patch)
    for (const painted of repair) paintStroke(ctx, painted, painting.colours)
  })
}

function readyToPaint(): void {
  ready = true
  $('hint').textContent = 'They start when you touch the painting.'
}

function at(ev: PointerEvent): [number, number] {
  const box = patch.getBoundingClientRect()
  return [
    toPoint(((ev.clientX - box.left) / box.width) * GRID),
    toPoint(((ev.clientY - box.top) / box.height) * GRID),
  ]
}

function tick(): void {
  const used = (performance.now() - startedAt) / 1000
  $('left').style.setProperty('--left', `${Math.max(0, 1 - used / SECONDS)}`)
  $('seconds').textContent = `${Math.max(0, Math.ceil(SECONDS - used))}`
  if (used < SECONDS) requestAnimationFrame(tick)
  else {
    over = true
    stroke = undefined
    reveal(repair)
    void save()
  }
}

function reveal(shown: Repair | 'deleted'): void {
  $('paint').hidden = true
  $('reveal').hidden = false
  if (shown === 'deleted') {
    prepare($('mine'))
    $('saved').textContent = 'You deleted your repair of this painting.'
    $('quiet').hidden = !state?.player
    $('delete').hidden = true
  } else {
    paintRepair($('mine'), shown, painting.colours)
    if (shown !== repair) void saved()
  }
  const aloneFirst = shown === repair ? YOURS_ALONE_MS : 0
  setTimeout(() => $('real').classList.add('shown'), aloneFirst)
}

async function save(): Promise<void> {
  $('again').hidden = true
  if (state && !state.player) {
    $('saved').textContent =
      'Log in to save your repair and vote on the wall. This one stays on your screen only.'
    $('login').hidden = false
    if (state.wall > 0) {
      $('to-wall').textContent = "See today's wall"
      $('to-wall').hidden = false
    }
    return
  }
  $('saved').textContent = 'Saving…'
  const req: SaveRepairReq = {strokes: repair}
  if (await call<OkRsp>(Endpoint.SaveRepair, req)) await saved()
  else {
    const now = await fetchState()
    if (now?.closed) {
      $('saved').textContent =
        "This painting's day is over, so it takes no new repairs."
      $('to-today').hidden = !now.closed.today
      today = now.closed.today
    } else {
      $('saved').textContent = "Your repair didn't save."
      $('again').hidden = false
    }
  }
}

async function saved(): Promise<void> {
  $('saved').textContent = 'Your repair is saved.'
  $('quiet').hidden = false
  $('delete').hidden = false
  const now = await fetchState()
  if (!now || !Array.isArray(now.repair)) return
  if (now.closed) {
    $('saved').textContent =
      "This painting's day is over. The feed card shows where yours finished."
    $('to-today').hidden = !now.closed.today
    today = now.closed.today
    $('next').hidden = true
    return
  }
  showStreak(now)
  const others = now.wall - 1
  const as = now.name ? ` as u/${now.name}` : ''
  $('saved').textContent = others
    ? `Saved to today's wall${as}, with ${count(others, 'other', 'others')}. Delete it anytime.`
    : `Saved to today's wall${as}. You're the first! Delete it anytime.`
  $('to-wall').hidden = false
}

function showStreak(now: StateRsp): void {
  if (!now.streak) return
  $('streak').hidden = false
  $('streak').textContent =
    now.streak === 1
      ? 'Day 1 · come back tomorrow for day 2'
      : `Day ${now.streak} in a row`
  crayon($('streak'))
}

function ask(words: string, yes: string, then: () => Promise<void>): void {
  $('quiet').hidden = true
  $('sure').hidden = false
  $('sure-words').textContent = words
  $('yes').textContent = yes
  onYes = then
}

$('again').addEventListener('click', () => void save())
$('delete').addEventListener('click', () =>
  ask(
    "Delete it? You don't get a second go at this painting.",
    'Delete',
    async () => {
      if (!state?.player) return
      const req: RepairReq = {player: state.player}
      if (!(await call<OkRsp>(Endpoint.DeleteRepair, req))) {
        $('saved').textContent = "Your repair didn't delete. Try again."
        return
      }
      $('to-wall').hidden = true
      $('streak').hidden = true
      reveal('deleted')
    },
  ),
)
$('erase').addEventListener('click', () =>
  ask(
    'Erase everything this game keeps about you? Your repairs leave every wall, and your votes, reports and streak go too.',
    'Erase it all',
    async () => {
      if (!(await call<OkRsp>(Endpoint.EraseMe, {}))) {
        $('saved').textContent = "Your data didn't erase. Try again."
        return
      }
      prepare($('mine'))
      $('to-wall').hidden = true
      $('streak').hidden = true
      $('quiet').hidden = true
      $('saved').textContent = 'Erased. The game keeps nothing about you now.'
    },
  ),
)
$('no').addEventListener('click', () => {
  $('sure').hidden = true
  $('quiet').hidden = false
})
$('yes').addEventListener('click', async () => {
  const then = onYes
  onYes = undefined
  $('sure').hidden = true
  await then?.()
})
$('to-wall').addEventListener('click', ev =>
  requestExpandedMode(ev, 'wall', {title: "Today's wall"}),
)
$('login').addEventListener('click', () => showLoginPrompt())
$('to-today').addEventListener('click', () => {
  if (today) navigateToPost(today)
})
$('share').addEventListener(
  'click',
  () =>
    void showShareSheet({
      title: `Restoration: ${painting.title}`,
      text: `I had 20 seconds to repaint the missing patch of ${painting.known}'s ${painting.title}. Your turn.`,
    }),
)
