import {Endpoint, type OkRsp} from '../shared/api.ts'
import {call} from './fetch.ts'

const $ = <T extends HTMLElement>(id: string): T =>
  document.getElementById(id) as T

export type Ask = (
  words: string,
  yes: string,
  then: () => Promise<boolean>,
) => void

export function quietAsk(): Ask {
  let onYes: (() => Promise<boolean>) | undefined
  $('no').addEventListener('click', () => {
    $('sure').hidden = true
    $('quiet').hidden = false
  })
  $('yes').addEventListener('click', async () => {
    const then = onYes
    onYes = undefined
    $('sure').hidden = true
    if (then && !(await then())) $('quiet').hidden = false
  })
  return (words, yes, then) => {
    $('quiet').hidden = true
    $('sure').hidden = false
    $('sure-words').textContent = words
    $('yes').textContent = yes
    onYes = then
  }
}

export function eraseOnAsk(
  ask: Ask,
  say: (words: string) => void,
  erased: () => Promise<void> | void,
): void {
  $('erase').addEventListener('click', () =>
    ask(
      'Erase everything this game keeps about you? Your repairs leave every wall, and your votes, reports and streak go too.',
      'Erase it all',
      async () => {
        if (!(await call<OkRsp>(Endpoint.EraseMe, {}))) {
          say("Your data didn't erase. Try again.")
          return false
        }
        say('Erased. The game keeps nothing about you now.')
        await erased()
        return true
      },
    ),
  )
}
