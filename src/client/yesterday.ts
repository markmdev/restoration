import {context} from '@devvit/web/client'
import {Endpoint, type StandingsRsp} from '../shared/api.ts'
import {findPainting} from '../shared/paintings.ts'
import {call, fetchState} from './fetch.ts'
import {count, dayOf, overflows, pin, placeWords} from './prints.ts'
import {crayon} from './studio.ts'

const $ = <T extends HTMLElement>(id: string): T =>
  document.getElementById(id) as T

let shown = 0
let colours: readonly string[] = []
const closed = (await fetchState())?.closed
const title = closed ? `${dayOf(closed.posted)}'s wall` : "Yesterday's wall"
const heading = document.querySelector('h1') as HTMLElement
heading.textContent = title

for (const cut of document.querySelectorAll<HTMLElement>('.cut')) crayon(cut)

function yoursWords(page: StandingsRsp): void {
  const yours = page.yours
  if (!yours) {
    $('tally').hidden = false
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
    head.textContent = "Yours hasn't been judged yet"
    words.append(head, 'Nobody judged it, so it has no place.')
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

async function load(from: number): Promise<void> {
  const page = await call<StandingsRsp>(`${Endpoint.Standings}?from=${from}`)
  if (!page) {
    $('tally').hidden = false
    $('tally').textContent = `${title} didn't load. Close it and try again.`
    return
  }
  const rest = $('rest')
  rest.querySelector('.more')?.remove()
  if (from === 0) {
    const painting = findPainting(page.painting)
    colours = painting?.colours ?? []
    $('count').textContent =
      `${count(page.repairs, 'repair', 'repairs')} · ${count(page.votes, 'vote', 'votes')}`
    if (painting) {
      $<HTMLImageElement>('real').src = `art/${painting.id}-patch.jpg`
      $<HTMLImageElement>('real').alt = `The real patch, by ${painting.painter}`
      $('real-name').textContent = `${painting.known}'s`
    }
    yoursWords(page)
  }
  for (const placed of page.placed) {
    const el = pin(placed, colours, shown, {
      mine: placed.player === context.userId,
      place: {place: placed.place, joint: placed.joint},
    })
    if (shown < 3) $('podium').append(el)
    else rest.append(el)
    shown++
  }
  if (page.unjudged.length && !rest.querySelector('.unjudged')) {
    const heading = document.createElement('p')
    heading.className = 'unjudged'
    const small = document.createElement('small')
    small.textContent = 'Nobody has judged these yet, so they have no place.'
    heading.append('Not judged yet', small)
    rest.append(heading)
  }
  for (const print of page.unjudged)
    rest.append(
      pin(print, colours, shown++, {mine: print.player === context.userId}),
    )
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
  if (!rest.children.length) rest.hidden = true
  if (page.next !== undefined || overflows($('order')) || overflows(rest))
    document.body.classList.add('long')
}

await load(0)
