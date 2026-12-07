import type {Print} from '../shared/api.ts'
import type {Repair} from '../shared/repair.ts'
import {paintRepair} from './draw.ts'
import {crayon} from './studio.ts'

const RING =
  '<svg class="ring" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M52 4C22 2 4 20 5 50c1 30 20 46 46 45 30-1 46-18 44-47C93 20 76 5 46 7"/></svg>'

export function ordinal(n: number): string {
  const tens = n % 100
  const ones = n % 10
  const end =
    tens >= 11 && tens <= 13
      ? 'th'
      : ones === 1
        ? 'st'
        : ones === 2
          ? 'nd'
          : ones === 3
            ? 'rd'
            : 'th'
  return `${n}${end}`
}

export function placeWords(place: number, joint: boolean): string {
  return `${joint ? 'joint ' : ''}${ordinal(place)}`
}

export function dayOf(posted: number): string {
  return new Date(posted).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

export function count(n: number, one: string, many: string): string {
  return `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`
}

export type PinOptions = {
  mine?: boolean
  name?: boolean
  place?: {place: number; joint: boolean}
  tag?: 'div' | 'button'
}

export function pin(
  print: Pick<Print, 'player' | 'repair'> & {name?: string; reports?: number},
  colours: readonly string[],
  seed: number,
  {mine = false, name = true, place, tag = 'div'}: PinOptions = {},
): HTMLElement {
  const el = document.createElement(tag)
  if (el instanceof HTMLButtonElement) el.type = 'button'
  el.className = mine ? 'pin mine' : 'pin'
  el.style.rotate = `${(((seed * 37) % 13) - 6) * 0.55}deg`
  const tape = document.createElement('i')
  tape.className = 'tape'
  tape.style.rotate = `${((seed * 53) % 17) - 8}deg`
  const frame = document.createElement('div')
  frame.className = 'print'
  const canvas = document.createElement('canvas')
  canvas.className = 'r'
  frame.append(canvas)
  el.append(tape, frame)
  if (place) {
    const badge = document.createElement('b')
    badge.className = `place cut${place.joint ? ' tie' : ''}${place.place === 2 ? ' two' : place.place === 3 ? ' three' : ''}`
    badge.textContent = place.joint
      ? `=${place.place}`
      : place.place <= 3
        ? ordinal(place.place)
        : `${place.place}`
    el.append(badge)
  }
  if (print.reports) {
    const flag = document.createElement('b')
    flag.className = 'flag cut'
    flag.textContent = `Reported (${print.reports.toLocaleString('en-US')})`
    el.append(flag)
  }
  if (name && !mine) {
    const who = document.createElement('span')
    who.className = 'who'
    who.textContent = `u/${print.name ?? ''}`
    el.append(who)
  }
  if (mine) {
    el.insertAdjacentHTML('beforeend', RING)
    const you = document.createElement('b')
    you.className = 'you cut'
    you.textContent = 'you!'
    el.append(you)
  }
  requestAnimationFrame(() => {
    paintRepair(canvas, print.repair as Repair, colours)
    for (const cut of el.querySelectorAll<HTMLElement>('.cut')) crayon(cut)
  })
  return el
}

export function overflows(list: HTMLElement): boolean {
  return (
    list.scrollHeight > list.clientHeight + 1 ||
    document.documentElement.scrollHeight > innerHeight + 1
  )
}
