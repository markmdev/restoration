import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import type {AddressInfo, Server} from 'node:net'
import {after, before, beforeEach, type TestContext, test} from 'node:test'
import {type Context, reddit, runWithContext} from '@devvit/web/server'
import {
  Endpoint,
  type PairRsp,
  type StandingsRsp,
  type StateRsp,
  type WallRsp,
} from '../shared/api.ts'
import {paintings} from '../shared/paintings.ts'
import type {Repair} from '../shared/repair.ts'
import {
  clearMemory,
  expiries,
  hashes,
  liveKeys,
  useMemoryRedis,
} from '../test/memory.ts'
import {onReq} from './server.ts'

const PAINTER = 't2_painter'
const OTHER = 't2_other'
const MOD = 't2_mod'
const NAMES: {[id: string]: string} = {
  [PAINTER]: 'painter',
  [OTHER]: 'other',
  [MOD]: 'mod',
}
const REPAIR: Repair = [
  [0, 1, 10, 10, 200, 200],
  [3, 0, 128, 128],
]

let server: Server
let serverURL: string
const moderators = reddit.getModerators.bind(reddit)
const submit = reddit.submitCustomPost.bind(reddit)
const postById = reddit.getPostById.bind(reddit)
const newPosts = reddit.getNewPosts.bind(reddit)
const submitted: {painting: string; previous?: {post: string}}[] = []
type Listed = {id: string; createdAt: Date}
let listed: Listed[] = []
let listingFails = false
let madeId = 't3_today'
const DAY_MS = 24 * 60 * 60 * 1000
const POSTED = new Date('2026-11-27T13:00:04Z')
let realRedis: () => void

before(async () => {
  realRedis = useMemoryRedis()
  reddit.getModerators = ((opts: {username?: string}) => ({
    all: async () => (opts.username === NAMES[MOD] ? [{}] : []),
  })) as unknown as typeof reddit.getModerators
  reddit.submitCustomPost = (async (opts: {
    postData: (typeof submitted)[number]
  }) => {
    submitted.push(opts.postData)
    return {
      id: madeId,
      url: 'https://www.reddit.com/r/restoration_dev/comments/today/',
    }
  }) as unknown as typeof reddit.submitCustomPost
  reddit.getNewPosts = ((opts: {limit?: number}) => {
    const shown = (): Listed[] => {
      if (listingFails) throw new Error('Reddit is down')
      return listed.slice(0, opts.limit ?? Number.POSITIVE_INFINITY)
    }
    return {
      all: async () => shown(),
      async *[Symbol.asyncIterator]() {
        yield* shown()
      },
    }
  }) as unknown as typeof reddit.getNewPosts
  reddit.getPostById = (async () => ({
    createdAt: POSTED,
  })) as unknown as typeof reddit.getPostById

  server = createServer(async (req, rsp) => {
    const userId = req.headers['x-player'] as string | undefined
    const postId = (req.headers['x-post'] as string | undefined) || 't3_post'
    const previous = req.headers['x-previous'] as string | undefined
    await runWithContext(
      {
        appSlug: 'restoration-daily',
        subredditName: 'restoration_dev',
        postId,
        postData: {
          painting: '45434',
          ...(previous && {previous: {post: previous, painting: '436532'}}),
        },
        userId,
        username: userId && NAMES[userId],
      } as unknown as Context,
      () => onReq(req, rsp),
    )
  })
  await new Promise<void>(resolve => {
    server.listen(0, '127.0.0.1', () => resolve())
  })
  const info = server.address() as AddressInfo
  serverURL = `http://127.0.0.1:${info.port}`
})

after(async () => {
  realRedis()
  reddit.getModerators = moderators
  reddit.submitCustomPost = submit
  reddit.getPostById = postById
  reddit.getNewPosts = newPosts
  if (!server.listening) return
  await new Promise<void>((resolve, reject) => {
    server.close(err => (err ? reject(err) : resolve()))
  })
})

beforeEach(() => {
  clearMemory()
  submitted.length = 0
  listed = []
  listingFails = false
  madeId = 't3_today'
})

type On = {post?: string; previous?: string}

function headers(player: string | undefined, on: On): Record<string, string> {
  return {
    'X-Player': player ?? '',
    'X-Post': on.post ?? '',
    'X-Previous': on.previous ?? '',
  }
}

async function post(
  endpoint: Endpoint,
  player: string | undefined,
  body: unknown,
  on: On = {},
): Promise<number> {
  const rsp = await fetch(`${serverURL}/${endpoint}`, {
    body: JSON.stringify(body),
    headers: {'Content-Type': 'application/json', ...headers(player, on)},
    method: 'POST',
  })
  return rsp.status
}

async function get<T>(
  endpoint: Endpoint,
  player: string | undefined,
  on: On = {},
): Promise<T> {
  const rsp = await fetch(`${serverURL}/${endpoint}`, {
    headers: headers(player, on),
  })
  assert.equal(rsp.status, 200)
  return (await rsp.json()) as T
}

const state = (player: string | undefined, on: On = {}): Promise<StateRsp> =>
  get<StateRsp>(Endpoint.State, player, on)

test('a saved repair comes back to its painter, and to nobody else', async () => {
  assert.equal(await post(Endpoint.SaveRepair, PAINTER, {strokes: REPAIR}), 200)
  assert.deepEqual(await state(PAINTER), {
    player: PAINTER,
    name: 'painter',
    repair: REPAIR,
    wall: 1,
    streak: 1,
  })
  assert.deepEqual(await state(OTHER), {
    player: OTHER,
    name: 'other',
    wall: 1,
  })
  assert.deepEqual(await state(undefined), {wall: 1})
})

test('a logged-out player cannot save a repair', async () => {
  assert.equal(
    await post(Endpoint.SaveRepair, undefined, {strokes: REPAIR}),
    401,
  )
})

test('a player gets one repair of a painting', async () => {
  assert.equal(await post(Endpoint.SaveRepair, PAINTER, {strokes: REPAIR}), 200)
  assert.equal(
    await post(Endpoint.SaveRepair, PAINTER, {strokes: [[1, 1, 5, 5]]}),
    409,
  )
  assert.deepEqual((await state(PAINTER)).repair, REPAIR)
})

test('a repair a brush could not have painted is refused', async () => {
  for (const strokes of [
    [],
    'a picture',
    [[0, 1, 10]],
    [[7, 1, 10, 10]],
    [[0, 2, 10, 10]],
    [[0, 1, 10, 304]],
    [[0, 1, 10.5, 10]],
    [[0, 1, 10, '10']],
  ])
    assert.equal(
      await post(Endpoint.SaveRepair, PAINTER, {strokes}),
      400,
      JSON.stringify(strokes),
    )
  assert.equal((await state(PAINTER)).repair, undefined)
})

test('only its painter or a moderator deletes a repair', async () => {
  assert.equal(await post(Endpoint.SaveRepair, PAINTER, {strokes: REPAIR}), 200)
  assert.equal(await post(Endpoint.DeleteRepair, OTHER, {player: PAINTER}), 403)
  assert.equal(
    await post(Endpoint.DeleteRepair, undefined, {player: PAINTER}),
    401,
  )
  assert.deepEqual((await state(PAINTER)).repair, REPAIR)

  assert.equal(await post(Endpoint.DeleteRepair, MOD, {player: PAINTER}), 200)
  assert.equal((await state(PAINTER)).repair, 'deleted')

  assert.equal(await post(Endpoint.SaveRepair, OTHER, {strokes: REPAIR}), 200)
  assert.equal(await post(Endpoint.DeleteRepair, OTHER, {player: OTHER}), 200)
  assert.equal((await state(OTHER)).repair, 'deleted')
})

test('deleting a repair removes its strokes and gives no second go', async () => {
  assert.equal(await post(Endpoint.SaveRepair, PAINTER, {strokes: REPAIR}), 200)
  assert.equal(
    await post(Endpoint.DeleteRepair, PAINTER, {player: PAINTER}),
    200,
  )
  assert.equal(await post(Endpoint.SaveRepair, PAINTER, {strokes: REPAIR}), 409)
  for (const hash of hashes.values())
    for (const value of hash.values()) assert.doesNotMatch(value, /\[/)
})

test('a logged-in player reports a repair that exists', async () => {
  assert.equal(await post(Endpoint.SaveRepair, PAINTER, {strokes: REPAIR}), 200)
  assert.equal(
    await post(Endpoint.ReportRepair, undefined, {player: PAINTER}),
    401,
  )
  assert.equal(await post(Endpoint.ReportRepair, OTHER, {player: OTHER}), 404)
  assert.equal(await post(Endpoint.ReportRepair, OTHER, {player: PAINTER}), 200)
  assert.equal(hashes.get('reports:t3_post')?.get(`${PAINTER}:${OTHER}`), '1')
})

test("a deleted post's repairs and reports are removed", async () => {
  assert.equal(await post(Endpoint.SaveRepair, PAINTER, {strokes: REPAIR}), 200)
  assert.equal(await post(Endpoint.ReportRepair, OTHER, {player: PAINTER}), 200)
  assert.equal(
    await post(Endpoint.OnPostDelete, undefined, {postId: 't3_post'}),
    200,
  )
  assert.deepEqual(
    [...hashes.keys()].filter(key => key.includes('t3_post')),
    [],
  )
})

test("a vote is one logged-in player choosing between two others on today's wall, once a pair", async () => {
  assert.equal(await post(Endpoint.SaveRepair, PAINTER, {strokes: REPAIR}), 200)
  assert.equal(await post(Endpoint.SaveRepair, OTHER, {strokes: REPAIR}), 200)
  const vote = {a: PAINTER, b: OTHER, winner: PAINTER}
  assert.equal(await post(Endpoint.Vote, undefined, vote), 401)
  assert.equal(await post(Endpoint.Vote, PAINTER, vote), 403)
  assert.equal(await post(Endpoint.Vote, MOD, {...vote, winner: MOD}), 400)
  assert.equal(
    await post(Endpoint.Vote, MOD, {a: PAINTER, b: PAINTER, winner: PAINTER}),
    400,
  )
  assert.equal(await post(Endpoint.Vote, MOD, {...vote, b: 't2_nobody'}), 404)
  assert.equal(await post(Endpoint.Vote, MOD, vote), 200)
  assert.equal(
    await post(Endpoint.Vote, MOD, {a: OTHER, b: PAINTER, winner: OTHER}),
    409,
  )
  assert.equal(hashes.get('votes:t3_post')?.size, 1)
})

test('a player is never asked to judge their own repair, nor a pair they judged', async () => {
  assert.equal(await post(Endpoint.SaveRepair, PAINTER, {strokes: REPAIR}), 200)
  assert.equal(await post(Endpoint.SaveRepair, OTHER, {strokes: REPAIR}), 200)
  assert.equal(await post(Endpoint.SaveRepair, MOD, {strokes: REPAIR}), 200)
  const {pair} = await get<PairRsp>(Endpoint.Pair, MOD)
  assert.deepEqual(
    new Set(pair?.map(print => print.player)),
    new Set([PAINTER, OTHER]),
  )
  assert.equal(
    await post(Endpoint.Vote, MOD, {a: PAINTER, b: OTHER, winner: OTHER}),
    200,
  )
  assert.deepEqual(await get<PairRsp>(Endpoint.Pair, MOD), {judged: 1})
})

test('a deleted repair leaves the wall and its votes stop counting', async () => {
  assert.equal(await post(Endpoint.SaveRepair, PAINTER, {strokes: REPAIR}), 200)
  assert.equal(await post(Endpoint.SaveRepair, OTHER, {strokes: REPAIR}), 200)
  assert.equal(
    await post(Endpoint.Vote, MOD, {a: PAINTER, b: OTHER, winner: PAINTER}),
    200,
  )
  assert.equal(await post(Endpoint.DeleteRepair, MOD, {player: PAINTER}), 200)
  const wall = await get<WallRsp>(Endpoint.Wall, OTHER)
  assert.deepEqual(
    wall.prints.map(print => print.player),
    [OTHER],
  )
  assert.equal(wall.total, 1)
  assert.equal(wall.votes, 0)
  assert.equal(hashes.get('painters:t3_post')?.has(PAINTER), false)
  assert.equal((await state(OTHER)).wall, 1)
})

test("tomorrow's post places yesterday's repairs by the votes they won", async () => {
  const yesterday = {post: 't3_yesterday'}
  for (const player of [PAINTER, OTHER, MOD])
    assert.equal(
      await post(Endpoint.SaveRepair, player, {strokes: REPAIR}, yesterday),
      200,
    )
  assert.equal(
    await post(
      Endpoint.Vote,
      MOD,
      {a: PAINTER, b: OTHER, winner: OTHER},
      yesterday,
    ),
    200,
  )
  const today = {previous: 't3_yesterday'}
  assert.deepEqual((await state(OTHER, today)).yesterday, {
    post: 't3_yesterday',
    painting: '436532',
    repairs: 3,
    place: 1,
    joint: false,
  })
  const standings = await get<StandingsRsp>(Endpoint.Standings, MOD, today)
  assert.deepEqual(
    standings.placed.map(({player, place}) => [player, place]),
    [
      [OTHER, 1],
      [PAINTER, 2],
    ],
  )
  assert.deepEqual(
    standings.unjudged.map(print => print.player),
    [MOD],
  )
  assert.equal(standings.yours?.place, undefined)
  assert.deepEqual(
    standings.placed.map(print => print.name),
    ['other', 'painter'],
  )
})

test("once the next post is made, the one before takes no new repairs or votes, and its card and wall have each player's final place", async () => {
  for (const player of [PAINTER, OTHER, MOD])
    assert.equal(
      await post(Endpoint.SaveRepair, player, {strokes: REPAIR}),
      200,
    )
  assert.equal(
    await post(Endpoint.Vote, MOD, {a: PAINTER, b: OTHER, winner: OTHER}),
    200,
  )
  assert.equal((await state(OTHER)).closed, undefined)

  assert.equal(await post(Endpoint.OnDailyPost, undefined, {}), 200)

  const late = 't2_late'
  assert.equal(await post(Endpoint.SaveRepair, late, {strokes: REPAIR}), 403)
  assert.equal(
    await post(Endpoint.Vote, late, {a: PAINTER, b: MOD, winner: MOD}),
    403,
  )
  const pair = await fetch(`${serverURL}/${Endpoint.Pair}`, {
    headers: headers(late, {}),
  })
  assert.equal(pair.status, 403)
  assert.equal(hashes.get('votes:t3_post')?.size, 1)
  assert.equal(hashes.get('repairs:t3_post')?.has(late), false)

  const today = 't3_today'
  assert.deepEqual((await state(OTHER)).closed, {
    posted: POSTED.getTime(),
    today,
    repairs: 3,
    place: 1,
    joint: false,
  })
  assert.deepEqual((await state(MOD)).closed, {
    posted: POSTED.getTime(),
    today,
    repairs: 3,
  })
  const final = await get<StandingsRsp>(Endpoint.Standings, OTHER)
  assert.deepEqual(
    final.placed.map(({player, place}) => [player, place]),
    [
      [OTHER, 1],
      [PAINTER, 2],
    ],
  )
  assert.deepEqual(
    final.unjudged.map(print => print.player),
    [MOD],
  )
  assert.equal((await state(OTHER, {post: 't3_today'})).closed, undefined)
  assert.equal(
    await post(
      Endpoint.SaveRepair,
      late,
      {strokes: REPAIR},
      {post: 't3_today'},
    ),
    200,
  )

  assert.equal(await post(Endpoint.ReportRepair, late, {player: PAINTER}), 200)
  const reported = (await get<StandingsRsp>(Endpoint.Standings, MOD)).placed
  assert.equal(reported.find(print => print.player === PAINTER)?.reports, 1)
  const unseen = (await get<StandingsRsp>(Endpoint.Standings, OTHER)).placed
  assert.equal(
    unseen.find(print => print.player === PAINTER)?.reports,
    undefined,
  )
  assert.equal(
    await post(Endpoint.DeleteRepair, PAINTER, {player: PAINTER}),
    200,
  )
})

test("yesterday's repairs can still be reported, removed and deleted from today's post, and no other post's", async () => {
  const yesterday = {post: 't3_yesterday'}
  for (const player of [PAINTER, OTHER])
    assert.equal(
      await post(Endpoint.SaveRepair, player, {strokes: REPAIR}, yesterday),
      200,
    )
  const today = {previous: 't3_yesterday'}
  const there = {post: 't3_yesterday'}
  assert.equal(
    await post(Endpoint.ReportRepair, MOD, {player: PAINTER, ...there}, today),
    200,
  )
  assert.equal(hashes.get('reports:t3_yesterday')?.size, 1)
  assert.equal(
    await post(
      Endpoint.DeleteRepair,
      OTHER,
      {player: PAINTER, ...there},
      today,
    ),
    403,
  )
  assert.equal(
    await post(Endpoint.DeleteRepair, OTHER, {player: OTHER, ...there}, today),
    200,
  )
  assert.equal(
    await post(Endpoint.DeleteRepair, MOD, {player: PAINTER, ...there}, today),
    200,
  )
  assert.equal((await state(PAINTER, yesterday)).repair, 'deleted')
  assert.equal(
    await post(
      Endpoint.ReportRepair,
      MOD,
      {player: PAINTER, post: 't3_elsewhere'},
      today,
    ),
    403,
  )
})

test("when today's post is deleted, older posts stay closed and their cards lose the way to it", async () => {
  assert.equal(await post(Endpoint.SaveRepair, PAINTER, {strokes: REPAIR}), 200)
  assert.equal(await post(Endpoint.OnDailyPost, undefined, {}), 200)
  assert.equal(
    await post(Endpoint.OnPostDelete, undefined, {postId: 't3_today'}),
    200,
  )
  const closed = (await state(PAINTER)).closed
  assert.equal(closed?.today, undefined)
  assert.equal(closed?.repairs, 1)
  assert.equal(await post(Endpoint.SaveRepair, OTHER, {strokes: REPAIR}), 403)
})

test('Skip only shows when another pair is left to judge', async () => {
  for (const player of [PAINTER, OTHER, MOD])
    assert.equal(
      await post(Endpoint.SaveRepair, player, {strokes: REPAIR}),
      200,
    )
  const only = await get<PairRsp>(Endpoint.Pair, MOD)
  assert.equal(only.another, false)
  const skipped = await get<PairRsp>(
    `${Endpoint.Pair}?skip=${OTHER}:${PAINTER}` as Endpoint,
    MOD,
  )
  assert.equal(skipped.another, false)

  assert.equal(
    await post(Endpoint.SaveRepair, 't2_fourth', {strokes: REPAIR}),
    200,
  )
  const first = await get<PairRsp>(Endpoint.Pair, MOD)
  assert.equal(first.another, true)
  const [a, b] = (first.pair ?? []).map(print => print.player).sort()
  const next = await get<PairRsp>(
    `${Endpoint.Pair}?skip=${a}:${b}` as Endpoint,
    MOD,
  )
  assert.notDeepEqual(next.pair?.map(print => print.player).sort(), [a, b])
})

async function postDaily(times: number): Promise<string[]> {
  for (let i = 0; i < times; i++)
    assert.equal(await post(Endpoint.OnDailyPost, undefined, {}), 200)
  return submitted.splice(0).map(made => made.painting)
}

test('a new subreddit gets every painting once, in catalogue order, before any comes back', async () => {
  const ids = paintings.map(painting => painting.id)
  assert.deepEqual(await postDaily(ids.length), ids)
  assert.deepEqual(await postDaily(2), ids.slice(0, 2))
})

test('a subreddit that had the first four paintings in turn gets every other painting before a repeat, then the one posted longest ago', async () => {
  hashes.set('strings', new Map([['posts', '9']]))
  const ids = paintings.map(painting => painting.id)
  const fresh = ids.slice(4)
  assert.deepEqual(await postDaily(fresh.length), fresh)
  assert.deepEqual(await postDaily(4), [ids[1], ids[2], ids[3], ids[0]])
})

test("a post's data goes 30 days after the post's first write, whoever writes it and whenever", async () => {
  const before = Math.floor(Date.now() / 1000)
  assert.equal(await post(Endpoint.SaveRepair, PAINTER, {strokes: REPAIR}), 200)
  const thirtyDays = 30 * 24 * 60 * 60
  for (const key of ['repairs:t3_post', 'painters:t3_post'])
    assert.ok((expiries.get(key) as number) >= before + thirtyDays, key)

  const first = before + 1_000
  for (const key of ['repairs:t3_post', 'painters:t3_post'])
    expiries.set(key, first)
  assert.equal(await post(Endpoint.SaveRepair, OTHER, {strokes: REPAIR}), 200)
  assert.equal(await post(Endpoint.SaveRepair, MOD, {strokes: REPAIR}), 200)
  assert.equal(await post(Endpoint.ReportRepair, OTHER, {player: PAINTER}), 200)
  assert.equal(
    await post(Endpoint.Vote, 't2_voter', {
      a: PAINTER,
      b: OTHER,
      winner: OTHER,
    }),
    200,
  )
  assert.equal(
    await post(Endpoint.Vote, 't2_voter', {a: PAINTER, b: MOD, winner: MOD}),
    200,
  )
  for (const key of [
    'repairs:t3_post',
    'painters:t3_post',
    'reports:t3_post',
    'votes:t3_post',
  ])
    assert.equal(expiries.get(key), first, key)
})

function postData(t3: string): string[] {
  return liveKeys().filter(key => key.endsWith(`:${t3}`))
}

async function daily(id: string): Promise<void> {
  madeId = id
  assert.equal(await post(Endpoint.OnDailyPost, undefined, {}), 200)
}

test('a report made on the last days of a post goes with the rest of its data, before the post leaves the list erasing works from', async (t: TestContext) => {
  const start = Date.UTC(2026, 10, 1, 13)
  t.mock.timers.enable({apis: ['Date'], now: start})
  await daily('t3_day0')
  assert.equal(
    await post(
      Endpoint.SaveRepair,
      PAINTER,
      {strokes: REPAIR},
      {post: 't3_day0'},
    ),
    200,
  )
  t.mock.timers.setTime(start + 29 * DAY_MS)
  assert.equal(
    await post(
      Endpoint.ReportRepair,
      OTHER,
      {player: PAINTER},
      {post: 't3_day0'},
    ),
    200,
  )
  assert.equal(expiries.get('reports:t3_day0'), expiries.get('repairs:t3_day0'))
  t.mock.timers.setTime(start + 41 * DAY_MS)
  await daily('t3_day41')
  const made = hashes.get('posts:made')
  for (const key of postData('t3_day0'))
    assert.ok(made?.has('t3_day0'), `${key} outlived its post on the list`)
})

test('a post whose data is still kept stays on the list erasing works from, however old it is', async (t: TestContext) => {
  const start = Date.UTC(2026, 10, 1, 13)
  t.mock.timers.enable({apis: ['Date'], now: start})
  await daily('t3_day0')
  t.mock.timers.setTime(start + 35 * DAY_MS)
  assert.equal(
    await post(
      Endpoint.SaveRepair,
      PAINTER,
      {strokes: REPAIR},
      {post: 't3_day0'},
    ),
    200,
  )
  t.mock.timers.setTime(start + 41 * DAY_MS)
  await daily('t3_day41')
  t.mock.timers.setTime(start + 42 * DAY_MS)
  await daily('t3_day42')
  assert.equal(
    await post(
      Endpoint.EraseMe,
      PAINTER,
      {},
      {post: 't3_day42', previous: 't3_day41'},
    ),
    200,
  )
  assert.equal(hashes.get('repairs:t3_day0')?.has(PAINTER) ?? false, false)
  assert.equal(hashes.get('painters:t3_day0')?.has(PAINTER) ?? false, false)
})

test('a streak counts posts repaired one after another, and starts again after a missed day', async () => {
  assert.equal(
    await post(
      Endpoint.SaveRepair,
      PAINTER,
      {strokes: REPAIR},
      {post: 't3_day1'},
    ),
    200,
  )
  assert.equal(
    await post(
      Endpoint.SaveRepair,
      PAINTER,
      {strokes: REPAIR},
      {post: 't3_day2', previous: 't3_day1'},
    ),
    200,
  )
  assert.equal(
    (await state(PAINTER, {post: 't3_day2', previous: 't3_day1'})).streak,
    2,
  )
  assert.equal((await state(PAINTER, {post: 't3_day1'})).streak, undefined)
  assert.equal(
    (await state(OTHER, {post: 't3_day2', previous: 't3_day1'})).streak,
    undefined,
  )
  assert.equal(
    await post(
      Endpoint.SaveRepair,
      PAINTER,
      {strokes: REPAIR},
      {post: 't3_day4', previous: 't3_day3'},
    ),
    200,
  )
  assert.equal(
    (await state(PAINTER, {post: 't3_day4', previous: 't3_day3'})).streak,
    1,
  )
})

test("erasing a player's data removes their repairs, names, votes, reports and streak from every post, and leaves everyone else's", async () => {
  const today = {post: 't3_post', previous: 't3_yesterday'}
  const yesterday = {post: 't3_yesterday'}
  const made = {post: 't3_made'}
  const listedOnly = {post: 't3_listed'}
  for (const on of [made, listedOnly, yesterday, today])
    for (const player of [PAINTER, OTHER, MOD])
      assert.equal(
        await post(Endpoint.SaveRepair, player, {strokes: REPAIR}, on),
        200,
      )
  assert.equal(
    await post(Endpoint.Vote, PAINTER, {a: OTHER, b: MOD, winner: MOD}, today),
    200,
  )
  assert.equal(
    await post(
      Endpoint.Vote,
      OTHER,
      {a: PAINTER, b: MOD, winner: PAINTER},
      today,
    ),
    200,
  )
  assert.equal(
    await post(Endpoint.Vote, PAINTER, {a: OTHER, b: MOD, winner: OTHER}, made),
    200,
  )
  assert.equal(
    await post(Endpoint.ReportRepair, PAINTER, {player: OTHER}, today),
    200,
  )
  assert.equal(
    await post(Endpoint.ReportRepair, OTHER, {player: PAINTER}, today),
    200,
  )
  assert.equal(
    await post(Endpoint.ReportRepair, MOD, {player: OTHER}, today),
    200,
  )
  hashes.set('posts:made', new Map([['t3_made', `${Date.now()}`]]))
  listed = [{id: 't3_listed', createdAt: new Date()}]

  assert.equal(await post(Endpoint.EraseMe, undefined, {}, today), 401)
  assert.equal(await post(Endpoint.EraseMe, PAINTER, {}, today), 200)

  for (const [key, hash] of hashes)
    for (const [field, value] of hash) {
      assert.doesNotMatch(field, new RegExp(PAINTER), `${key} ${field}`)
      assert.doesNotMatch(value, new RegExp(PAINTER), `${key} ${field}`)
    }
  assert.equal(hashes.has(`streak:${PAINTER}`), false)
  assert.equal(hashes.get('strings')?.has(`streak:${PAINTER}`), false)
  for (const on of ['t3_yesterday', 't3_post', 't3_made', 't3_listed']) {
    assert.deepEqual(
      [...(hashes.get(`repairs:${on}`)?.keys() ?? [])].sort(),
      [MOD, OTHER],
      on,
    )
    assert.deepEqual(
      [...(hashes.get(`painters:${on}`)?.keys() ?? [])].sort(),
      [MOD, OTHER],
      on,
    )
  }
  assert.deepEqual(
    [...(hashes.get('reports:t3_post')?.keys() ?? [])],
    [`${OTHER}:${MOD}`],
  )
  assert.deepEqual((await state(PAINTER, today)).repair, undefined)
  assert.equal((await state(OTHER, today)).streak, 2)
})

test('erasing reaches a post made before the game listed its own posts, however far down the subreddit it is', async () => {
  for (const player of [PAINTER, OTHER])
    assert.equal(
      await post(
        Endpoint.SaveRepair,
        player,
        {strokes: REPAIR},
        {post: 't3_old'},
      ),
      200,
    )
  listed = Array.from({length: 250}, (_, i) => ({
    id: i === 160 ? 't3_old' : `t3_n${i}`,
    createdAt: new Date(Date.now() - i * 3 * 60 * 60 * 1000),
  }))
  assert.equal(
    await post(Endpoint.EraseMe, PAINTER, {}, {post: 't3_post'}),
    200,
  )
  assert.deepEqual([...(hashes.get('repairs:t3_old')?.keys() ?? [])], [OTHER])
  assert.deepEqual([...(hashes.get('painters:t3_old')?.keys() ?? [])], [OTHER])
})

test("when the subreddit's posts can't be read, erasing fails and says so", async () => {
  assert.equal(await post(Endpoint.SaveRepair, PAINTER, {strokes: REPAIR}), 200)
  listingFails = true
  const status = await post(Endpoint.EraseMe, PAINTER, {})
  assert.ok(status >= 500, `${status}`)
  assert.ok(hashes.get('repairs:t3_post')?.has(PAINTER))
})

test('deleting a post ends the streaks it was the last day of, and leaves the rest', async () => {
  const day1 = {post: 't3_day1'}
  const day2 = {post: 't3_day2', previous: 't3_day1'}
  for (const [player, on] of [
    [PAINTER, day1],
    [PAINTER, day2],
    [OTHER, day1],
  ] as const)
    assert.equal(
      await post(Endpoint.SaveRepair, player, {strokes: REPAIR}, on),
      200,
    )
  assert.equal(
    await post(Endpoint.OnPostDelete, undefined, {postId: 't3_day1'}),
    200,
  )
  assert.equal(hashes.get('strings')?.has(`streak:${OTHER}`), false)
  assert.equal((await state(PAINTER, day2)).streak, 2)
})
