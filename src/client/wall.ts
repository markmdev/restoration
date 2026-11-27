import {requestExpandedMode} from '@devvit/web/client'
import {
  Endpoint,
  type OkRsp,
  type Print,
  type RepairReq,
  type WallRsp,
} from '../shared/api.ts'
import type {Repair} from '../shared/repair.ts'
import {paintRepair, thisPainting} from './draw.ts'
import {call, fetchState} from './fetch.ts'
import {count, overflows, pin} from './prints.ts'
import {crayon} from './studio.ts'

const $ = <T extends HTMLElement>(id: string): T =>
  document.getElementById(id) as T

const painting = thisPainting()
const state = await fetchState()
const player = state?.player
const painted = Array.isArray(state?.repair)
let moderator = false
let shown = 0
let opened: Print | undefined
let scrolls = false

for (const cut of document.querySelectorAll<HTMLElement>('.cut')) crayon(cut)

async function load(from: number): Promise<void> {
  const page = await call<WallRsp>(`${Endpoint.Wall}?from=${from}`)
  if (!page) {
    $('about').textContent = "Today's wall didn't load. Close it and try again."
    return
  }
  moderator = page.moderator
  const few = from === 0 && dress(page)
  const board = $('board')
  board.querySelector('.more')?.remove()
  for (const print of page.prints) {
    const mine = print.player === player
    const el = pin(print, painting.colours, shown++, {mine, tag: 'button'})
    el.ariaLabel = mine ? 'Your repair' : `u/${print.name}'s repair`
    el.addEventListener('click', ev => {
      if (mine) requestExpandedMode(ev, 'paint')
      else openOne(print)
    })
    board.append(el)
  }
  if (few) {
    const empty = document.createElement('p')
    empty.className = 'empty'
    empty.innerHTML = 'more come in<br>through the day…'
    board.append(empty)
  }
  if (page.next !== undefined) {
    const more = document.createElement('div')
    more.className = 'more'
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'cut small'
    button.textContent = 'Show more'
    button.addEventListener('click', () => {
      button.disabled = true
      void load(page.next as number)
    })
    const of = document.createElement('span')
    of.textContent = `${shown.toLocaleString('en-US')} of ${page.total.toLocaleString('en-US')}`
    more.append(button, of)
    board.append(more)
    crayon(button)
  }
  scrolls = scrolls || page.next !== undefined || overflows(board)
  document.body.classList.toggle('long', scrolls)
}

function dress(page: WallRsp): boolean {
  const others = page.total - (painted ? 1 : 0)
  const few = others < 2
  $('count').textContent = few
    ? `${count(page.total, 'repair', 'repairs')} so far`
    : count(page.total, 'repair', 'repairs')
  $('heading').textContent = painted ? "You're on the wall!" : "Today's wall"
  if (few) {
    const wanted = others === 1 ? 'one more is' : 'two more are'
    $('about').textContent = painted
      ? `It fills up through the day. Once ${wanted} in, you can judge them, and tomorrow's post shows where yours landed.`
      : `It fills up through the day. Once ${wanted} in, you can judge them.`
    return true
  }
  const repairs = count(page.total, 'repair', 'repairs')
  $('about').textContent = painted
    ? `Players' votes put today's ${repairs} in order. Tomorrow's post shows where yours landed.`
    : `Players' votes put today's ${repairs} in order. Tomorrow's post shows the order.`
  if (!player) {
    $('about').append(' Log in to Reddit to judge them.')
    return false
  }
  $('judge-row').hidden = false
  $('votes').textContent = `${count(page.votes, 'vote', 'votes')} so far`
  return false
}

function openOne(print: Print): void {
  opened = print
  $('wall').hidden = true
  $('one').hidden = false
  document.body.classList.remove('long')
  scrollTo(0, 0)
  paintRepair($('big'), print.repair as Repair, painting.colours)
  $('by').textContent = `u/${print.name}'s repair`
  $('report').hidden = !player
  $('keep').hidden = !player
  $('remove').hidden = !moderator
  $('ask-row').hidden = !player && !moderator
  const reported =
    print.reports === 1
      ? ' Reported once.'
      : print.reports
        ? ` Reported ${print.reports.toLocaleString('en-US')} times.`
        : ''
  $('ask-words').textContent = player
    ? `Report this repair to the subreddit's moderators?${moderator ? reported : ''}`
    : 'Log in to Reddit to report a repair.'
}

function closeOne(): void {
  opened = undefined
  $('one').hidden = true
  $('wall').hidden = false
  document.body.classList.toggle('long', scrolls)
}

$('back').addEventListener('click', closeOne)
$('keep').addEventListener('click', closeOne)
$('report').addEventListener('click', async () => {
  const reported = opened
  if (!reported) return
  const req: RepairReq = {player: reported.player}
  const done = await call<OkRsp>(Endpoint.ReportRepair, req)
  if (opened !== reported) return
  $('ask-words').textContent = done
    ? "Reported. The subreddit's moderators will look at it."
    : "The report didn't go through. Try again."
  if (done) {
    $('report').hidden = true
    $('keep').hidden = true
  }
})
$('remove').addEventListener('click', async () => {
  const removed = opened
  if (!removed) return
  const req: RepairReq = {player: removed.player}
  if (!(await call<OkRsp>(Endpoint.DeleteRepair, req))) {
    if (opened === removed)
      $('ask-words').textContent = "It wasn't removed. Try again."
    return
  }
  $('board').replaceChildren()
  shown = 0
  closeOne()
  await load(0)
})
$('judge').addEventListener('click', ev =>
  requestExpandedMode(ev, 'judge', {title: 'Which is closer?'}),
)

await load(0)
