import assert from 'node:assert/strict'
import {test} from 'node:test'
import type {T2} from '@devvit/web/shared'
import {nextPair, pairKey, standings, type Vote} from './wall.ts'

const [A, B, C, D, E] = ['t2_a', 't2_b', 't2_c', 't2_d', 't2_e'] as [
  T2,
  T2,
  T2,
  T2,
  T2,
]
const vote = (voter: T2, winner: T2, loser: T2): Vote => ({
  voter,
  a: winner,
  b: loser,
  winner,
})

test('repairs that beat everyone below them come out in that order', () => {
  const {order, unjudged} = standings(
    [C, A, B],
    [vote(D, A, B), vote(E, B, C), vote(D, A, C)],
  )
  assert.deepEqual(
    order.map(({player, place, joint}) => [player, place, joint]),
    [
      [A, 1, false],
      [B, 2, false],
      [C, 3, false],
    ],
  )
  assert.deepEqual(unjudged, [])
})

test('a pair that split its votes is joint, and the place after it is skipped', () => {
  const {order} = standings(
    [A, B, C],
    [vote(D, A, B), vote(E, B, A), vote(D, A, C), vote(E, B, C)],
  )
  assert.deepEqual(
    order.map(({player, place, joint}) => [player, place, joint]),
    [
      [A, 1, true],
      [B, 1, true],
      [C, 3, false],
    ],
  )
})

test('three repairs that beat each other round a circle are all joint first', () => {
  const {order} = standings(
    [A, B, C],
    [vote(D, A, B), vote(D, B, C), vote(D, C, A)],
  )
  assert.deepEqual(
    order.map(({place, joint}) => [place, joint]),
    [
      [1, true],
      [1, true],
      [1, true],
    ],
  )
})

test('a repair nobody has judged has no place, and votes for a deleted repair do not count', () => {
  const {order, unjudged} = standings([A, B, C], [vote(D, A, B), vote(D, E, C)])
  assert.deepEqual(
    order.map(({player}) => player),
    [A, B],
  )
  assert.deepEqual(unjudged, [C])
})

test('a voter is never shown their own repair or a pair they judged, and the least judged come first', () => {
  const votes = [vote(E, A, B), vote(E, A, B), vote(D, A, C)]
  const pair = nextPair([A, B, C, D], D, votes, () => 0.5) as [T2, T2]
  assert.ok(!pair.includes(D))
  assert.notEqual(pairKey(...pair), pairKey(A, C))
  assert.deepEqual(new Set(pair), new Set([B, C]))
})

test('a voter who judged every pair gets none', () => {
  assert.equal(
    nextPair([A, B, C], D, [vote(D, A, B), vote(D, C, A), vote(D, B, C)]),
    undefined,
  )
  assert.equal(nextPair([A, D], D, []), undefined)
})

test('lopsided pairs settle to the places the votes give, however many votes they had', () => {
  const votes: Vote[] = []
  for (let i = 0; i < 5; i++) votes.push(vote(`t2_v${i}` as T2, A, B))
  for (let i = 0; i < 905; i++) votes.push(vote(`t2_w${i}` as T2, C, D))
  for (let i = 0; i < 100; i++) votes.push(vote(`t2_x${i}` as T2, D, C))
  const {order} = standings([A, B, C, D], votes)
  assert.deepEqual(
    order.map(({player, place, joint}) => [player, place, joint]).sort(),
    [
      [A, 1, true],
      [B, 3, true],
      [C, 1, true],
      [D, 3, true],
    ],
  )
})
