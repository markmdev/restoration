import type {T2, T3} from '@devvit/web/shared'
import {
  Endpoint,
  type OkRsp,
  type Print,
  type RepairReq,
} from '../shared/api.ts'
import type {Repair} from '../shared/repair.ts'
import {paintRepair} from './draw.ts'
import {call} from './fetch.ts'

const $ = <T extends HTMLElement>(id: string): T =>
  document.getElementById(id) as T

export type OneRepair = {
  colours: readonly string[]
  player: T2 | undefined
  moderator: () => boolean
  post?: T3
  wall: HTMLElement
  back: () => void
  removed: () => Promise<void>
}

export function oneRepair(on: OneRepair): (print: Print) => void {
  let opened: Print | undefined
  const close = (): void => {
    opened = undefined
    $('one').hidden = true
    on.wall.hidden = false
    on.back()
  }
  const req = (print: Print): RepairReq => ({
    player: print.player,
    ...(on.post && {post: on.post}),
  })
  $('back').addEventListener('click', close)
  $('keep').addEventListener('click', close)
  $('report').addEventListener('click', async () => {
    const reported = opened
    if (!reported) return
    const done = await call<OkRsp>(Endpoint.ReportRepair, req(reported))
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
    if (!(await call<OkRsp>(Endpoint.DeleteRepair, req(removed)))) {
      if (opened === removed)
        $('ask-words').textContent = "It wasn't removed. Try again."
      return
    }
    close()
    await on.removed()
  })
  return print => {
    opened = print
    const mine = print.player === on.player
    const moderator = on.moderator()
    on.wall.hidden = true
    $('one').hidden = false
    document.body.classList.remove('long')
    scrollTo(0, 0)
    paintRepair($('big'), print.repair as Repair, on.colours)
    $('by').textContent = mine ? 'Your repair' : `u/${print.name}'s repair`
    $('report').hidden = !on.player || mine
    $('keep').hidden = !on.player
    $('remove').hidden = !moderator && !mine
    $('remove').textContent = mine ? 'Delete it' : 'Remove it'
    $('ask-row').hidden = !on.player && !moderator
    const reported =
      print.reports === 1
        ? ' Reported once.'
        : print.reports
          ? ` Reported ${print.reports.toLocaleString('en-US')} times.`
          : ''
    $('ask-words').textContent = mine
      ? 'Delete your repair? It leaves this wall.'
      : on.player
        ? `Report this repair to the subreddit's moderators?${moderator ? reported : ''}`
        : 'Log in to Reddit to report a repair.'
  }
}
