import {redis} from '@devvit/web/server'
import type {T2, T3} from '@devvit/web/shared'
import type {Repair} from '../shared/repair.ts'
import {pairKey, type Vote} from './wall.ts'

// Reddit's rules: what an app stores about a player goes within 30 days.
const KEEP_SECONDS = 30 * 24 * 60 * 60
const DELETED = 'deleted'

const repairsKey = (t3: T3): string => `repairs:${t3}`
const reportsKey = (t3: T3): string => `reports:${t3}`
const paintersKey = (t3: T3): string => `painters:${t3}`
const votesKey = (t3: T3): string => `votes:${t3}`
const streakKey = (t2: T2): string => `streak:${t2}`
const LAST_POST = 'lastPost'
const POSTED = 'paintings:posted'
const MADE = 'posts:made'

export type Painter = {name: string; at: number}
export type PostRef = {post: T3; painting: string; gone?: true}
export type Streak = {post: T3; days: number}

const postKeys = (t3: T3): string[] => [
  repairsKey(t3),
  paintersKey(t3),
  votesKey(t3),
  reportsKey(t3),
]

async function keepWithPost(t3: T3, key: string): Promise<void> {
  if ((await redis.expireTime(key)) >= 0) return
  const now = Math.floor(Date.now() / 1000)
  let until = now + KEEP_SECONDS
  for (const other of postKeys(t3)) {
    const at = await redis.expireTime(other)
    if (at >= 0) until = Math.min(until, at)
  }
  await redis.expire(key, until - now)
}

export async function dbPostHasData(t3: T3): Promise<boolean> {
  return (await redis.exists(...postKeys(t3))) > 0
}

export async function dbGetRepair(
  t3: T3,
  player: T2,
): Promise<Repair | typeof DELETED | undefined> {
  const saved = await redis.hGet(repairsKey(t3), player)
  return saved === undefined || saved === DELETED ? saved : JSON.parse(saved)
}

/** False when the player already has a repair of this post, deleted or not. */
export async function dbSaveRepair(
  t3: T3,
  player: T2,
  repair: Repair,
  painter: Painter,
): Promise<boolean> {
  const key = repairsKey(t3)
  const saved = await redis.hSetNX(key, player, JSON.stringify(repair))
  if (!saved) return false
  await keepWithPost(t3, key)
  await redis.hSet(paintersKey(t3), {[player]: JSON.stringify(painter)})
  await keepWithPost(t3, paintersKey(t3))
  return true
}

export async function dbRepairs(t3: T3): Promise<Map<T2, Repair>> {
  const all = await redis.hGetAll(repairsKey(t3))
  const live = new Map<T2, Repair>()
  for (const [player, saved] of Object.entries(all))
    if (saved !== DELETED) live.set(player as T2, JSON.parse(saved))
  return live
}

export async function dbPainters(t3: T3): Promise<Map<T2, Painter>> {
  const all = await redis.hGetAll(paintersKey(t3))
  return new Map(
    Object.entries(all).map(([player, saved]) => [
      player as T2,
      JSON.parse(saved) as Painter,
    ]),
  )
}

export async function dbVotes(t3: T3): Promise<Vote[]> {
  const all = await redis.hGetAll(votesKey(t3))
  return Object.entries(all).map(([field, winner]) => {
    const [voter, a, b] = field.split(':') as [T2, T2, T2]
    return {voter, a, b, winner: winner as T2}
  })
}

export async function dbSaveVote(t3: T3, vote: Vote): Promise<boolean> {
  const key = votesKey(t3)
  const field = `${vote.voter}:${pairKey(vote.a, vote.b)}`
  const saved = await redis.hSetNX(key, field, vote.winner)
  if (saved) await keepWithPost(t3, key)
  return saved === 1
}

export async function dbLastPost(): Promise<PostRef | undefined> {
  const saved = await redis.get(LAST_POST)
  return saved ? JSON.parse(saved) : undefined
}

export async function dbSetLastPost(ref: PostRef): Promise<void> {
  await redis.set(LAST_POST, JSON.stringify(ref))
}

/** The strokes go; that the player has had their go stays. */
export async function dbDeleteRepair(t3: T3, player: T2): Promise<void> {
  await redis.hSet(repairsKey(t3), {[player]: DELETED})
  await redis.hDel(paintersKey(t3), [player])
}

export async function dbReportRepair(
  t3: T3,
  player: T2,
  reporter: T2,
): Promise<void> {
  const key = reportsKey(t3)
  await redis.hSet(key, {[`${player}:${reporter}`]: '1'})
  await keepWithPost(t3, key)
}

export async function dbReports(t3: T3): Promise<Map<T2, number>> {
  const all = await redis.hGetAll(reportsKey(t3))
  const counts = new Map<T2, number>()
  for (const field of Object.keys(all)) {
    const player = field.split(':')[0] as T2
    counts.set(player, (counts.get(player) ?? 0) + 1)
  }
  return counts
}

export async function dbDeletePost(t3: T3): Promise<void> {
  for (const player of Object.keys(await redis.hGetAll(repairsKey(t3))))
    if ((await dbStreak(player as T2))?.post === t3)
      await redis.del(streakKey(player as T2))
  await redis.del(...postKeys(t3))
}

/** How many posts this subreddit has had before this one. */
export async function dbNextPostNumber(): Promise<number> {
  return (await redis.incrBy('posts', 1)) - 1
}

export async function dbPostedPaintings(): Promise<Map<string, number>> {
  const all = await redis.hGetAll(POSTED)
  return new Map(Object.entries(all).map(([id, at]) => [id, Number(at)]))
}

export async function dbSetPosted(
  posted: ReadonlyMap<string, number>,
): Promise<void> {
  await redis.hSet(
    POSTED,
    Object.fromEntries([...posted].map(([id, at]) => [id, `${at}`])),
  )
}

export async function dbMadePosts(): Promise<Map<T3, number>> {
  const all = await redis.hGetAll(MADE)
  return new Map(Object.entries(all).map(([t3, at]) => [t3 as T3, Number(at)]))
}

export async function dbAddMadePosts(
  made: ReadonlyMap<T3, number>,
): Promise<void> {
  if (!made.size) return
  await redis.hSet(
    MADE,
    Object.fromEntries([...made].map(([t3, at]) => [t3, `${at}`])),
  )
}

export async function dbForgetMadePosts(posts: readonly T3[]): Promise<void> {
  if (posts.length) await redis.hDel(MADE, [...posts])
}

export async function dbStreak(player: T2): Promise<Streak | undefined> {
  const saved = await redis.get(streakKey(player))
  return saved ? JSON.parse(saved) : undefined
}

export async function dbSetStreak(player: T2, streak: Streak): Promise<void> {
  await redis.set(streakKey(player), JSON.stringify(streak))
  await redis.expire(streakKey(player), KEEP_SECONDS)
}

export async function dbErasePlayer(
  player: T2,
  posts: Iterable<T3>,
): Promise<void> {
  for (const t3 of posts) {
    await redis.hDel(repairsKey(t3), [player])
    await redis.hDel(paintersKey(t3), [player])
    for (const key of [votesKey(t3), reportsKey(t3)]) {
      const fields = Object.keys(await redis.hGetAll(key)).filter(field =>
        field.split(':').includes(player),
      )
      if (fields.length) await redis.hDel(key, fields)
    }
  }
  await redis.del(streakKey(player))
}
