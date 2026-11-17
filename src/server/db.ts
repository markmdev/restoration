import {redis} from '@devvit/web/server'
import type {T2, T3} from '@devvit/web/shared'
import type {Repair} from '../shared/repair.ts'

// Reddit's rules: what an app stores about a player goes within 30 days.
const KEEP_SECONDS = 30 * 24 * 60 * 60
const DELETED = 'deleted'

const repairsKey = (t3: T3): string => `repairs:${t3}`
const reportsKey = (t3: T3): string => `reports:${t3}`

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
): Promise<boolean> {
  const key = repairsKey(t3)
  const saved = await redis.hSetNX(key, player, JSON.stringify(repair))
  if (saved) await redis.expire(key, KEEP_SECONDS)
  return saved === 1
}

/** The strokes go; that the player has had their go stays. */
export async function dbDeleteRepair(t3: T3, player: T2): Promise<void> {
  await redis.hSet(repairsKey(t3), {[player]: DELETED})
}

export async function dbReportRepair(
  t3: T3,
  player: T2,
  reporter: T2,
): Promise<void> {
  const key = reportsKey(t3)
  await redis.hSet(key, {[`${player}:${reporter}`]: '1'})
  await redis.expire(key, KEEP_SECONDS)
}

export async function dbDeletePost(t3: T3): Promise<void> {
  await redis.del(repairsKey(t3), reportsKey(t3))
}

/** How many posts this subreddit has had before this one. */
export async function dbNextPostNumber(): Promise<number> {
  return (await redis.incrBy('posts', 1)) - 1
}
