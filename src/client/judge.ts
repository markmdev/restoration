import {requestExpandedMode} from '@devvit/web/client'
import {
  Endpoint,
  type OkRsp,
  type PairRsp,
  type VoteReq,
} from '../shared/api.ts'
import {thisPainting} from './draw.ts'
import {call, fetchState} from './fetch.ts'
import {count, pin} from './prints.ts'
import {crayon} from './studio.ts'

const $ = <T extends HTMLElement>(id: string): T =>
  document.getElementById(id) as T

const painting = thisPainting()
const state = await fetchState()
const CLOSED = 'This wall is closed, so it takes no new votes.'
let pair: PairRsp['pair']
let judged = 0
let shown = 0
let onlyPair = false

for (const cut of document.querySelectorAll<HTMLElement>('.cut')) crayon(cut)
for (const img of document.querySelectorAll<HTMLImageElement>('.real-patch')) {
  img.src = `art/${painting.id}-patch.jpg`
  img.alt = `The real patch, by ${painting.painter}`
}
for (const name of document.querySelectorAll('.real-name'))
  name.textContent = `${painting.known}'s`

function judgedWords(): string {
  const words = judged
    ? `You've judged ${count(judged, 'pair', 'pairs')} today`
    : 'Your first pair today'
  return onlyPair ? `${words} · the only pair left` : words
}

function finish(words: string): void {
  $('two').hidden = true
  $('skip').hidden = true
  $('next').hidden = true
  $('done').hidden = false
  $('done-words').textContent = words
}

async function next(skip?: string): Promise<void> {
  pair = undefined
  $('skip').hidden = true
  $('next').hidden = true
  const got = await call<PairRsp>(
    skip ? `${Endpoint.Pair}?skip=${encodeURIComponent(skip)}` : Endpoint.Pair,
  )
  if (!got) {
    finish(
      (await fetchState())?.closed
        ? CLOSED
        : "The next pair didn't load. Close this and try again.",
    )
    return
  }
  judged = got.judged
  onlyPair = got.pair !== undefined && !got.another
  $('judged').textContent = judgedWords()
  pair = got.pair
  if (!pair) {
    $('judged').hidden = !judged
    finish(
      judged
        ? "You've judged every pair for now! More repairs come in through the day."
        : 'Nothing to judge yet! More repairs come in through the day.',
    )
    return
  }
  $('skip').hidden = onlyPair
  const two = $('two')
  two.replaceChildren()
  for (const print of pair) {
    const el = pin(print, painting.colours, shown++, {
      name: false,
      tag: 'button',
    })
    el.ariaLabel = 'This one is closer'
    const pick = document.createElement('span')
    pick.className = 'pick cut'
    pick.textContent = 'This one'
    el.append(pick)
    el.addEventListener('click', () => void vote(el, print.player))
    two.append(el)
    requestAnimationFrame(() => crayon(pick))
  }
}

async function vote(chosen: HTMLElement, winner: string): Promise<void> {
  if (!pair || $('two').querySelector('.chosen')) return
  const voted = pair
  const [a, b] = voted
  const req = {a: a.player, b: b.player, winner} as VoteReq
  chosen.classList.add('chosen')
  $('skip').hidden = true
  const pick = chosen.querySelector('.pick') as HTMLElement
  pick.textContent = 'Closer!'
  const counted = await call<OkRsp>(Endpoint.Vote, req)
  if (pair !== voted) return
  if (!counted && (await fetchState())?.closed) {
    finish(CLOSED)
    return
  }
  if (!counted) {
    chosen.classList.remove('chosen')
    pick.textContent = 'This one'
    $('skip').hidden = onlyPair
    $('judged').textContent = "That vote didn't count. Try again."
    return
  }
  judged++
  onlyPair = false
  $('judged').textContent = judgedWords()
  $('next').hidden = false
}

$('next').addEventListener('click', () => void next())
$('skip').addEventListener('click', () => {
  if (!pair || $('two').querySelector('.chosen')) return
  const [a, b] = pair
  void next(
    a.player < b.player ? `${a.player}:${b.player}` : `${b.player}:${a.player}`,
  )
})
$('to-wall').addEventListener('click', ev =>
  requestExpandedMode(ev, 'wall', {title: "Today's wall"}),
)

if (state?.player) await next()
else finish('Log in to Reddit to judge repairs.')
