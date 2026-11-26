import type {T2} from '@devvit/web/shared'

export type Vote = {voter: T2; a: T2; b: T2; winner: T2}
export type Placed = {player: T2; place: number; joint: boolean}

const ROUNDS = 200
const SAME = 1e-9

export function pairKey(a: T2, b: T2): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`
}

export function standings(
  repairs: readonly T2[],
  votes: readonly Vote[],
): {order: Placed[]; unjudged: T2[]} {
  const live = new Set(repairs)
  const counted = votes.filter(
    vote => live.has(vote.a) && live.has(vote.b) && vote.a !== vote.b,
  )
  const wins = new Map<T2, number>()
  const met = new Map<T2, Map<T2, number>>()
  for (const {a, b, winner} of counted) {
    wins.set(winner, (wins.get(winner) ?? 0) + 1)
    for (const [one, other] of [
      [a, b],
      [b, a],
    ] as const) {
      const row = met.get(one) ?? new Map<T2, number>()
      met.set(one, row)
      row.set(other, (row.get(other) ?? 0) + 1)
    }
  }
  const judged = repairs.filter(player => met.has(player))
  let strength = new Map<T2, number>(judged.map(player => [player, 1]))
  for (let round = 0; round < ROUNDS; round++) {
    const next = new Map<T2, number>()
    for (const player of judged) {
      const mine = strength.get(player) as number
      let games = 2 / (mine + 1)
      for (const [other, times] of met.get(player) as Map<T2, number>)
        games += times / (mine + (strength.get(other) as number))
      next.set(player, ((wins.get(player) ?? 0) + 1) / games)
    }
    strength = next
  }
  const sorted = [...judged].sort(
    (x, y) => (strength.get(y) as number) - (strength.get(x) as number),
  )
  const level = (x: T2, y: T2): boolean => {
    const sx = strength.get(x) as number
    const sy = strength.get(y) as number
    return Math.abs(sx - sy) <= SAME * Math.max(sx, sy)
  }
  const order: Placed[] = []
  sorted.forEach((player, i) => {
    const before = order[i - 1]
    const place =
      before && level(sorted[i - 1] as T2, player) ? before.place : i + 1
    order.push({player, place, joint: false})
  })
  for (const placed of order)
    placed.joint =
      order.filter(other => other.place === placed.place).length > 1
  return {order, unjudged: repairs.filter(player => !met.has(player))}
}

export function nextPair(
  repairs: readonly T2[],
  voter: T2,
  votes: readonly Vote[],
  random: () => number = Math.random,
  skip?: string,
): [T2, T2] | undefined {
  const live = new Set(repairs)
  const seen = new Map<T2, number>()
  const judged = new Set<string>(skip ? [skip] : [])
  for (const vote of votes) {
    if (!live.has(vote.a) || !live.has(vote.b)) continue
    for (const player of [vote.a, vote.b])
      seen.set(player, (seen.get(player) ?? 0) + 1)
  }
  const mine = votes.filter(vote => vote.voter === voter)
  for (const vote of mine) judged.add(pairKey(vote.a, vote.b))
  const shuffled = repairs
    .filter(player => player !== voter)
    .map(player => ({player, at: random()}))
    .sort((x, y) => x.at - y.at)
    .map(({player}) => player)
  const candidates = shuffled.sort(
    (x, y) => (seen.get(x) ?? 0) - (seen.get(y) ?? 0),
  )
  for (let i = 0; i < candidates.length; i++)
    for (let j = i + 1; j < candidates.length; j++) {
      const a = candidates[i] as T2
      const b = candidates[j] as T2
      if (!judged.has(pairKey(a, b))) return [a, b]
    }
  return undefined
}
