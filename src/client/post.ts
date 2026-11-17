import {requestExpandedMode} from '@devvit/web/client'
import {paintRepair, place, thisPainting} from './draw.ts'
import {fetchState} from './fetch.ts'

const $ = <T extends HTMLElement>(id: string): T =>
  document.getElementById(id) as T

const painting = thisPainting()
$('painting').style.setProperty(
  '--shape',
  `${painting.shape[0] / painting.shape[1]}`,
)
$<HTMLImageElement>('whole').src = `art/${painting.id}-whole.jpg`
place($('hole'), painting.patch)
$('title').textContent = painting.title
$('by').textContent = `${painting.painter}, ${painting.year}`
$('open').addEventListener('click', ev => requestExpandedMode(ev, 'paint'))

async function refresh(): Promise<void> {
  const repair = (await fetchState())?.repair
  if (!repair) return
  const mine = $<HTMLCanvasElement>('mine')
  mine.hidden = repair === 'deleted'
  if (repair === 'deleted') {
    $('line').textContent = 'You deleted your repair.'
    $('open').textContent = 'See the real patch'
  } else {
    paintRepair(mine, repair, painting.colours)
    $('line').textContent = 'You repaired this one.'
    $('open').textContent = 'See it beside the real patch'
  }
}

void refresh()
// The larger view closes back to this one, which may by then have a repair to show.
addEventListener('focus', () => void refresh())
