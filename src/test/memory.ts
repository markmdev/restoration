import {redis} from '@devvit/web/server'

/** What the stand-in Redis holds: each hash by its key. */
export const hashes = new Map<string, Map<string, string>>()
let posts = 0

/** Swaps the Redis calls the server makes for ones kept in memory. Returns the way back. */
export function useMemoryRedis(): () => void {
  const real = {
    hGet: redis.hGet.bind(redis),
    hSet: redis.hSet.bind(redis),
    hSetNX: redis.hSetNX.bind(redis),
    del: redis.del.bind(redis),
    expire: redis.expire.bind(redis),
    incrBy: redis.incrBy.bind(redis),
  }
  redis.hGet = async (key, field) => hashes.get(key)?.get(field)
  redis.hSet = async (key, fieldValues) => {
    const hash = hashes.get(key) ?? new Map<string, string>()
    hashes.set(key, hash)
    for (const [field, value] of Object.entries(fieldValues))
      hash.set(field, value)
    return Object.keys(fieldValues).length
  }
  redis.hSetNX = async (key, field, value) => {
    if (hashes.get(key)?.has(field)) return 0
    await redis.hSet(key, {[field]: value})
    return 1
  }
  redis.del = async (...keys) => {
    for (const key of keys) hashes.delete(key)
  }
  redis.expire = async () => {}
  redis.incrBy = async (_key, value) => {
    posts += value
    return posts
  }
  return () => void Object.assign(redis, real)
}
