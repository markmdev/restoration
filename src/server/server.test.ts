import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import type {AddressInfo, Server} from 'node:net'
import {after, before, beforeEach, test} from 'node:test'
import {type Context, reddit, runWithContext} from '@devvit/web/server'
import {
  Endpoint,
  type PairRsp,
  type StandingsRsp,
  type StateRsp,
  type WallRsp,
} from '../shared/api.ts'
import type {Repair} from '../shared/repair.ts'
import {hashes, useMemoryRedis} from '../test/memory.ts'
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
let realRedis: () => void

before(async () => {
  realRedis = useMemoryRedis()
  reddit.getModerators = ((opts: {username?: string}) => ({
    all: async () => (opts.username === NAMES[MOD] ? [{}] : []),
  })) as unknown as typeof reddit.getModerators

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
  if (!server.listening) return
  await new Promise<void>((resolve, reject) => {
    server.close(err => (err ? reject(err) : resolve()))
  })
})

beforeEach(() => hashes.clear())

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
    repair: REPAIR,
    wall: 1,
  })
  assert.deepEqual(await state(OTHER), {player: OTHER, wall: 1})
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
  assert.equal(hashes.size, 0)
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
