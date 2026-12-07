import {navigateToPost, requestExpandedMode} from '@devvit/web/client'
import type {Closed, StateRsp, Yesterday} from '../shared/api.ts'
import type {Repair} from '../shared/repair.ts'
import {paintRepair, place, thisPainting} from './draw.ts'
import {fetchState} from './fetch.ts'
import {count, dayOf, placeWords} from './prints.ts'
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
let finalWall: string | undefined
$('judge').addEventListener('click', ev =>
  finalWall
    ? requestExpandedMode(ev, 'yesterday', {title: finalWall})
    : requestExpandedMode(ev, 'judge', {title: 'Which is closer?'}),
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
  if (repair === 'deleted') return 'You deleted your repair.'
  if (repair && closed.place === undefined)
    return 'Nobody judged yours, so it finished with no place.'
  if (repair && closed.place !== undefined)
    return `Yours finished ${placeWords(closed.place, closed.joint ?? false)} of ${closed.repairs.toLocaleString('en-US')}.`
  if (closed.repairs === 0) return "Nobody repaired it. It's closed now."
  return `${count(closed.repairs, 'person', 'people')} repaired it. It's closed now.`
}

function showClosed(closed: Closed, repair: StateRsp['repair']): void {
  const day = dayOf(closed.posted)
  today = closed.today
  finalWall = `${day}'s wall`
  $('chip').hidden = false
  $('chip').textContent = `${day}'s painting`
  $('yday').hidden = true
  $('gone').hidden = true
  $('go').classList.add('played')
  $('line').textContent = closedWords(closed, repair)
  $('open').hidden = !today
  $('open-words').textContent = "Today's painting →"
  $('judge').textContent = 'See its wall'
  $('judge').hidden = closed.repairs === 0
  $<HTMLCanvasElement>('mine').hidden = !Array.isArray(repair)
  if (Array.isArray(repair)) showRepair(repair)
}

let shownRepair: Repair | undefined
function showRepair(repair: Repair): void {
  shownRepair = repair
  paintRepair($<HTMLCanvasElement>('mine'), repair, painting.colours)
}
new ResizeObserver(() => {
  if (shownRepair)
    paintRepair($<HTMLCanvasElement>('mine'), shownRepair, painting.colours)
}).observe($('mine'))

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
  if (state && !repair && state.wall > 0)
    $('line').replaceChildren(
      'Twenty seconds.',
      document.createElement('br'),
      `${count(state.wall, 'repair', 'repairs')} so far today.`,
    )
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
  showRepair(repair)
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
