import {navigateToPost, requestExpandedMode} from '@devvit/web/client'
import type {Closed, StateRsp, Yesterday} from '../shared/api.ts'
import {paintRepair, place, thisPainting} from './draw.ts'
import {fetchState} from './fetch.ts'
import {count, placeWords} from './prints.ts'
import {crayon, tear} from './studio.ts'

const $ = <T extends HTMLElement>(id: string): T =>
  document.getElementById(id) as T

for (const cut of document.querySelectorAll<HTMLElement>('.cut')) crayon(cut)
const painting = thisPainting()
$('stage').style.setProperty(
  '--shape',
  `${painting.shape[0] / painting.shape[1]}`,
)
$<HTMLImageElement>('whole').src = `art/${painting.id}-whole.jpg`
$<HTMLImageElement>('whole').alt =
  `${painting.title}, by ${painting.painter}, with a patch missing`
place($('hole'), painting.patch)
tear($('hole'))
const title = document.createElement('i')
title.textContent = painting.title
$('caption').append(
  `${painting.known[0]?.toUpperCase()}${painting.known.slice(1)}, `,
  title,
  `, ${painting.year}. From the Met's open collection.`,
)
let opens: 'paint' | 'wall' = 'paint'
let today: Closed['today'] | undefined
$('open').addEventListener('click', ev => {
  if (today) navigateToPost(today)
  else
    requestExpandedMode(
      ev,
      opens,
      opens === 'wall' ? {title: "Today's wall"} : undefined,
    )
})
$('judge').addEventListener('click', ev =>
  requestExpandedMode(ev, 'judge', {title: 'Which is closer?'}),
)
$('yday').addEventListener('click', ev =>
  requestExpandedMode(ev, 'yesterday', {title: "Yesterday's wall"}),
)

function yesterdayWords(yesterday: Yesterday): string {
  if (yesterday.place === undefined) return "Yesterday's wall →"
  const place = placeWords(yesterday.place, yesterday.joint ?? false)
  return `Yesterday: ${place} of ${yesterday.repairs.toLocaleString('en-US')} →`
}

function closedWords(closed: Closed, repair: StateRsp['repair']): string {
  if (!repair)
    return closed.repairs
      ? `${count(closed.repairs, 'person', 'people')} repaired it. It's closed now.`
      : "Nobody repaired it. It's closed now."
  if (repair === 'deleted') return 'You deleted your repair.'
  if (closed.place === undefined)
    return 'Nobody judged yours, so it finished with no place.'
  const place = placeWords(closed.place, closed.joint ?? false)
  return `Yours finished ${place} of ${closed.repairs.toLocaleString('en-US')}.`
}

function showClosed(closed: Closed, repair: StateRsp['repair']): void {
  today = closed.today
  const day = new Date(closed.posted).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
  $('chip').hidden = false
  $('chip').textContent = `${day}'s painting`
  $('yday').hidden = true
  $('judge').hidden = true
  $('gone').hidden = true
  $('line').textContent = closedWords(closed, repair)
  $('open-words').textContent = "Today's painting →"
  $('go').classList.add('played')
  if (!Array.isArray(repair)) return
  $<HTMLCanvasElement>('mine').hidden = false
  paintRepair($<HTMLCanvasElement>('mine'), repair, painting.colours)
}

async function refresh(): Promise<void> {
  const state = await fetchState()
  if (state?.closed) {
    showClosed(state.closed, state.repair)
    return
  }
  if (state?.yesterday) {
    $('chip').hidden = true
    $('yday').hidden = false
    $('yday-words').textContent = yesterdayWords(state.yesterday)
  }
  const repair = state?.repair
  if (!state || !repair) return
  const mine = $<HTMLCanvasElement>('mine')
  mine.hidden = repair === 'deleted'
  $('gone').hidden = repair !== 'deleted'
  if (repair === 'deleted') {
    $('line').textContent = 'You deleted your repair.'
    $('open-words').textContent = 'See the real one'
    $('judge').hidden = true
    opens = 'paint'
    return
  }
  paintRepair(mine, repair, painting.colours)
  const others = state.wall - 1
  $('line').textContent = others
    ? `Saved. You're on today's wall with ${count(others, 'other', 'others')}.`
    : "Saved. You're the first on today's wall!"
  $('open-words').textContent = 'See the wall'
  $('go').classList.add('played')
  $('judge').hidden = others < 2
  opens = 'wall'
}

void refresh()
addEventListener('focus', () => void refresh())
