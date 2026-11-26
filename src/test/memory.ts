import {redis} from '@devvit/web/server'

/** What the stand-in Redis holds: each hash by its key. */
export const hashes = new Map<string, Map<string, string>>()
let posts = 0
const STRINGS = 'strings'

/** Swaps the Redis calls the server makes for ones kept in memory. Returns the way back. */
export function useMemoryRedis(): () => void {
  const real = {
    hGet: redis.hGet.bind(redis),
    hSet: redis.hSet.bind(redis),
    hSetNX: redis.hSetNX.bind(redis),
    del: redis.del.bind(redis),
    expire: redis.expire.bind(redis),
    incrBy: redis.incrBy.bind(redis),
    hGetAll: redis.hGetAll.bind(redis),
    get: redis.get.bind(redis),
    set: redis.set.bind(redis),
    hDel: redis.hDel.bind(redis),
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
  redis.hGetAll = async key => Object.fromEntries(hashes.get(key) ?? [])
  redis.get = async key => hashes.get(STRINGS)?.get(key)
  redis.set = async (key, value) => {
    const strings = hashes.get(STRINGS) ?? new Map<string, string>()
    hashes.set(STRINGS, strings)
    strings.set(key, value)
    return 'OK'
  }
  redis.hDel = async (key, fields) => {
    const hash = hashes.get(key)
    let gone = 0
    for (const field of fields) if (hash?.delete(field)) gone++
    if (hash?.size === 0) hashes.delete(key)
    return gone
  }
  redis.incrBy = async (_key, value) => {
    posts += value
    return posts
  }
  return () => void Object.assign(redis, real)
}
