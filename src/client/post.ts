import {requestExpandedMode} from '@devvit/web/client'
import {paintRepair, place, thisPainting} from './draw.ts'
import {fetchState} from './fetch.ts'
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
$('open').addEventListener('click', ev => requestExpandedMode(ev, 'paint'))

async function refresh(): Promise<void> {
  const repair = (await fetchState())?.repair
  if (!repair) return
  const mine = $<HTMLCanvasElement>('mine')
  mine.hidden = repair === 'deleted'
  $('gone').hidden = repair !== 'deleted'
  if (repair === 'deleted') {
    $('line').textContent = 'You deleted your repair.'
    $('open-words').textContent = 'See the real one'
  } else {
    paintRepair(mine, repair, painting.colours)
    $('line').textContent = 'You repaired this one.'
    $('open-words').textContent = 'See it beside the real one'
  }
}

void refresh()
// The larger view closes back to this one, which may by then have a repair to show.
addEventListener('focus', () => void refresh())
