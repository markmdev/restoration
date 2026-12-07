import {redis} from '@devvit/web/server'

/** What the stand-in Redis holds: each hash by its key. */
export const hashes = new Map<string, Map<string, string>>()
/** When each key expires, in seconds since 1970, for keys that do. */
export const expiries = new Map<string, number>()
const STRINGS = 'strings'

export function clearMemory(): void {
  hashes.clear()
  expiries.clear()
}

function exists(key: string): boolean {
  return hashes.has(key) || !!hashes.get(STRINGS)?.has(key)
}

function sweep(): void {
  const now = Date.now() / 1000
  for (const [key, at] of expiries) if (at <= now) forget(key)
}

/** Every key Redis would still hold now, hashes and strings alike. */
export function liveKeys(): string[] {
  sweep()
  return [
    ...[...hashes.keys()].filter(key => key !== STRINGS),
    ...(hashes.get(STRINGS)?.keys() ?? []),
  ]
}

function forget(key: string): void {
  hashes.delete(key)
  hashes.get(STRINGS)?.delete(key)
  if (hashes.get(STRINGS)?.size === 0) hashes.delete(STRINGS)
  expiries.delete(key)
}

/** Swaps the Redis calls the server makes for ones kept in memory. Returns the way back. */
export function useMemoryRedis(): () => void {
  const real = {
    hGet: redis.hGet.bind(redis),
    hSet: redis.hSet.bind(redis),
    hSetNX: redis.hSetNX.bind(redis),
    del: redis.del.bind(redis),
    expire: redis.expire.bind(redis),
    expireTime: redis.expireTime.bind(redis),
    incrBy: redis.incrBy.bind(redis),
    hGetAll: redis.hGetAll.bind(redis),
    get: redis.get.bind(redis),
    set: redis.set.bind(redis),
    hDel: redis.hDel.bind(redis),
    exists: redis.exists.bind(redis),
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
    for (const key of keys) forget(key)
  }
  redis.expire = async (key, seconds) => {
    if (exists(key)) expiries.set(key, Math.floor(Date.now() / 1000) + seconds)
  }
  redis.expireTime = async key => (exists(key) ? (expiries.get(key) ?? -1) : -2)
  redis.hGetAll = async key => Object.fromEntries(hashes.get(key) ?? [])
  redis.get = async key => hashes.get(STRINGS)?.get(key)
  redis.set = async (key, value) => {
    const strings = hashes.get(STRINGS) ?? new Map<string, string>()
    hashes.set(STRINGS, strings)
    strings.set(key, value)
    expiries.delete(key)
    return 'OK'
  }
  redis.hDel = async (key, fields) => {
    const hash = hashes.get(key)
    let gone = 0
    for (const field of fields) if (hash?.delete(field)) gone++
    if (hash?.size === 0) forget(key)
    return gone
  }
  redis.incrBy = async (key, value) => {
    const now = Number(hashes.get(STRINGS)?.get(key) ?? 0) + value
    await redis.set(key, `${now}`)
    return now
  }
  redis.exists = async (...keys) => keys.filter(exists).length
  for (const name of Object.keys(real) as (keyof typeof real)[]) {
    const op = redis[name] as (...args: unknown[]) => Promise<unknown>
    Object.assign(redis, {
      [name]: (...args: unknown[]) => {
        sweep()
        return op(...args)
      },
    })
  }
  return () => void Object.assign(redis, real)
}
