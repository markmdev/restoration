import {context, navigateToPost} from '@devvit/web/client'
import {Endpoint, type Print, type StandingsRsp} from '../shared/api.ts'
import {findPainting} from '../shared/paintings.ts'
import {eraseOnAsk, quietAsk} from './erase.ts'
import {call, fetchState} from './fetch.ts'
import {oneRepair} from './one.ts'
import {count, dayOf, overflows, pin, placeWords} from './prints.ts'
import {crayon} from './studio.ts'

const $ = <T extends HTMLElement>(id: string): T =>
  document.getElementById(id) as T

let shown = 0
let colours: readonly string[] = []
let scrolls = false
let post: StandingsRsp['post'] | undefined
let open: ((print: Print) => void) | undefined
const state = await fetchState()
const closed = state?.closed
const title = closed ? `${dayOf(closed.posted)}'s wall` : "Yesterday's wall"
const heading = document.querySelector('h1') as HTMLElement
heading.textContent = title

for (const cut of document.querySelectorAll<HTMLElement>('.cut')) crayon(cut)

function yoursWords(page: StandingsRsp): void {
  const yours = page.yours
  if (!yours) {
    $('tally').hidden = page.placed.length === 0
    return
  }
  const box = $('yours')
  box.hidden = false
  box.prepend(
    pin({player: 't2_', repair: yours.repair}, colours, 0, {name: false}),
  )
  const words = $('yours-words')
  const head = document.createElement('b')
  if (yours.place === undefined) {
    head.textContent = 'Nobody judged yours'
    words.append(head, 'So it finished with no place.')
    return
  }
  head.textContent = `Yours came ${placeWords(yours.place, yours.joint ?? false)}`
  const others =
    yours.level === 0
      ? ''
      : yours.level === 1
        ? ', level with one other'
        : `, level with ${yours.level.toLocaleString('en-US')} others`
  words.append(head, `of ${page.repairs.toLocaleString('en-US')}${others}.`)
}

function showNobody(): void {
  $('nobody').hidden = false
  document.getElementById('podium')?.remove()
  $('rest').hidden = true
  $('to-today').hidden = !closed?.today
}

async function restart(): Promise<void> {
  shown = 0
  document.getElementById('podium')?.replaceChildren()
  $('rest').replaceChildren()
  $('rest').hidden = false
  $('yours').hidden = true
  $('yours').querySelector('.pin')?.remove()
  $('yours-words').replaceChildren()
  await load(0)
}

async function load(from: number): Promise<void> {
  const page = await call<StandingsRsp>(`${Endpoint.Standings}?from=${from}`)
  if (!page) {
    $('tally').hidden = false
    $('tally').textContent = `${title} didn't load. Close it and try again.`
    return
  }
  if (post && page.post !== post) {
    location.reload()
    return
  }
  post = page.post
  const rest = $('rest')
  rest.querySelector('.more')?.remove()
  if (from === 0) {
    const painting = findPainting(page.painting)
    colours = painting?.colours ?? []
    open ??= oneRepair({
      colours,
      player: context.userId,
      moderator: () => page.moderator,
      post: page.post,
      wall: $('order'),
      back: () => document.body.classList.toggle('long', scrolls),
      removed: async () => location.reload(),
    })
    $('count').textContent =
      `${count(page.repairs, 'repair', 'repairs')} · ${count(page.votes, 'vote', 'votes')}`
    if (painting) {
      $<HTMLImageElement>('real').src = `art/${painting.id}-patch.jpg`
      $<HTMLImageElement>('real').alt = `The real patch, by ${painting.painter}`
      $('real-name').textContent = `${painting.known}'s`
    }
    yoursWords(page)
    if (page.repairs === 0) showNobody()
  }
  for (const placed of page.placed) {
    const el = pin(placed, colours, shown, {
      mine: placed.player === context.userId,
      place: {place: placed.place, joint: placed.joint},
      tag: 'button',
    })
    el.addEventListener('click', () => open?.(placed))
    if (shown < 3) $('podium').append(el)
    else rest.append(el)
    shown++
  }
  if (page.unjudged.length && !rest.querySelector('.unjudged')) {
    const heading = document.createElement('p')
    heading.className = 'unjudged'
    const small = document.createElement('small')
    small.textContent = 'Nobody judged these, so they have no place.'
    heading.append('Not judged', small)
    rest.append(heading)
  }
  for (const print of page.unjudged) {
    const el = pin(print, colours, shown++, {
      mine: print.player === context.userId,
      tag: 'button',
    })
    el.addEventListener('click', () => open?.(print))
    rest.append(el)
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
    of.textContent = `${shown.toLocaleString('en-US')} of ${page.repairs.toLocaleString('en-US')}`
    more.append(button, of)
    rest.append(more)
    crayon(button)
  }
  if (!rest.querySelector('.pin')) rest.hidden = true
  scrolls =
    scrolls ||
    page.next !== undefined ||
    overflows($('order')) ||
    overflows(rest)
  document.body.classList.toggle('long', scrolls)
}

$('to-today').addEventListener('click', () => {
  if (closed?.today) navigateToPost(closed.today)
})

if (state?.player) {
  $('forget').hidden = false
  eraseOnAsk(
    quietAsk(),
    words => {
      $('forget-words').hidden = false
      $('forget-words').textContent = words
    },
    restart,
  )
}

await load(0)
