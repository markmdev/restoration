import {once} from 'node:events'
import type {IncomingMessage, ServerResponse} from 'node:http'
import {context, reddit} from '@devvit/web/server'
import type {
  OnPostDeleteRequest,
  PartialJsonValue,
  T2,
  T3,
  TriggerResponse,
  UiResponse,
} from '@devvit/web/shared'
import {
  type Closed,
  Endpoint,
  EndpointMethod,
  type ErrorRsp,
  type OkRsp,
  type PairRsp,
  type Print,
  type RepairReq,
  type SaveRepairReq,
  type StandingsRsp,
  type StateRsp,
  type VoteReq,
  type WallRsp,
  type Yesterday,
} from '../shared/api.ts'
import {findPainting, type Painting, paintings} from '../shared/paintings.ts'
import type {Repair} from '../shared/repair.ts'
import {readRepair} from '../shared/repair.ts'
import {
  dbAddMadePosts,
  dbDeletePost,
  dbDeleteRepair,
  dbErasePlayer,
  dbForgetMadePosts,
  dbGetRepair,
  dbLastPost,
  dbMadePosts,
  dbNextPostNumber,
  dbPainters,
  dbPostedPaintings,
  dbPostHasData,
  dbRepairs,
  dbReportRepair,
  dbReports,
  dbSaveRepair,
  dbSaveVote,
  dbSetLastPost,
  dbSetPosted,
  dbSetStreak,
  dbStreak,
  dbVotes,
  type Painter,
  type PostRef,
} from './db.ts'
import {nextPainting, postedInRotation} from './schedule.ts'
import {nextPair, pairKey, standings} from './wall.ts'

const PAGE = 24
const RECENT_MS = 40 * 24 * 60 * 60 * 1000

type AnyRsp =
  | StateRsp
  | OkRsp
  | WallRsp
  | PairRsp
  | StandingsRsp
  | UiResponse
  | TriggerResponse
  | ErrorRsp

class Refused extends Error {
  status: number
  constructor(status: number, why: string) {
    super(why)
    this.status = status
  }
}

export async function onReq(
  reqMsg: IncomingMessage,
  rspMsg: ServerResponse,
): Promise<void> {
  try {
    await route(reqMsg, rspMsg)
  } catch (err) {
    if (err instanceof Refused) {
      writeJson<ErrorRsp>(
        err.status,
        {error: err.message, status: err.status},
        rspMsg,
      )
      return
    }
    const msg = `server error; ${err instanceof Error ? err.stack : err}`
    console.error(msg)
    writeJson<ErrorRsp>(500, {error: msg, status: 500}, rspMsg)
  }
}

async function route(
  reqMsg: IncomingMessage,
  rspMsg: ServerResponse,
): Promise<void> {
  const url = new URL(reqMsg.url ?? '/', 'http://app')
  const endpoint = url.pathname.slice(1) as Endpoint
  const from = Math.max(
    0,
    Number.parseInt(url.searchParams.get('from') ?? '0', 10) || 0,
  )
  if (EndpointMethod[endpoint] !== reqMsg.method)
    throw new Refused(404, 'not found')

  let rsp: AnyRsp
  switch (endpoint) {
    case Endpoint.State:
      rsp = await routeState()
      break
    case Endpoint.SaveRepair:
      rsp = await routeSaveRepair(await readJson(reqMsg))
      break
    case Endpoint.DeleteRepair:
      rsp = await routeDeleteRepair(await readJson(reqMsg))
      break
    case Endpoint.ReportRepair:
      rsp = await routeReportRepair(await readJson(reqMsg))
      break
    case Endpoint.Wall:
      rsp = await routeWall(from)
      break
    case Endpoint.Pair:
      rsp = await routePair(url.searchParams.get('skip') ?? undefined)
      break
    case Endpoint.Vote:
      rsp = await routeVote(await readJson(reqMsg))
      break
    case Endpoint.Standings:
      rsp = await routeStandings(from)
      break
    case Endpoint.EraseMe:
      rsp = await routeEraseMe()
      break
    case Endpoint.OnMenuNewPost:
      rsp = await routeMenuNewPost()
      break
    case Endpoint.OnAppInstall:
    case Endpoint.OnDailyPost:
      await submitPost()
      rsp = {}
      break
    case Endpoint.OnPostDelete:
      rsp = await routePostDelete(await readJson(reqMsg))
      break
    default:
      endpoint satisfies never
      throw new Refused(404, 'not found')
  }
  writeJson<PartialJsonValue>(200, rsp, rspMsg)
}

function thisPost(): {t3: T3; painting: Painting} {
  const painting = findPainting(context.postData?.painting)
  if (!context.postId || !painting) throw new Refused(404, 'no painting here')
  return {t3: context.postId, painting}
}

async function isClosed(t3: T3): Promise<boolean> {
  const newest = await dbLastPost()
  return newest !== undefined && newest.post !== t3
}

async function openPost(): Promise<{t3: T3; painting: Painting}> {
  const here = thisPost()
  if (await isClosed(here.t3)) throw new Refused(403, 'this painting is closed')
  return here
}

function thisPlayer(): T2 {
  if (!context.userId) throw new Refused(401, 'log in first')
  return context.userId
}

function previousPost(): PostRef | undefined {
  const previous = context.postData?.previous as PostRef | undefined
  return previous?.post && findPainting(previous.painting)
    ? previous
    : undefined
}

async function routeState(): Promise<StateRsp> {
  const {t3} = thisPost()
  const player = context.userId
  const repair = player && (await dbGetRepair(t3, player))
  const wall = (await dbRepairs(t3)).size
  const streak = player && (await dbStreak(player))
  const yesterday = await yesterdayOf(player)
  const closed = await closedOf(t3, player)
  return {
    ...(player && {player}),
    ...(player && context.username && {name: context.username}),
    ...(repair && {repair}),
    wall,
    ...(streak && streak.post === t3 && {streak: streak.days}),
    ...(yesterday && {yesterday}),
    ...(closed && {closed}),
  }
}

async function closedOf(
  t3: T3,
  player: T2 | undefined,
): Promise<Closed | undefined> {
  const newest = await dbLastPost()
  if (!newest || newest.post === t3) return
  const repairs = await dbRepairs(t3)
  const {order} = standings([...repairs.keys()], await dbVotes(t3))
  const mine = player && order.find(placed => placed.player === player)
  const post = await reddit.getPostById(t3)
  return {
    posted: post.createdAt.getTime(),
    ...(!newest.gone && {today: newest.post}),
    repairs: repairs.size,
    ...(mine && {place: mine.place, joint: mine.joint}),
  }
}

async function yesterdayOf(
  player: T2 | undefined,
): Promise<Yesterday | undefined> {
  const previous = previousPost()
  if (!previous) return
  const repairs = await dbRepairs(previous.post)
  if (repairs.size === 0) return
  const {order} = standings([...repairs.keys()], await dbVotes(previous.post))
  const mine = player && order.find(placed => placed.player === player)
  return {
    post: previous.post,
    painting: previous.painting,
    repairs: repairs.size,
    ...(mine && {place: mine.place, joint: mine.joint}),
  }
}

async function namesOf(
  t3: T3,
  players: readonly T2[],
): Promise<Map<T2, string>> {
  const painters = await dbPainters(t3)
  const names = new Map<T2, string>()
  for (const player of players) {
    const known = painters.get(player)?.name
    const name = known ?? (await reddit.getUserById(player))?.username
    names.set(player, name ?? '')
  }
  return names
}

async function prints(
  t3: T3,
  players: readonly T2[],
  repairs: Map<T2, Repair>,
): Promise<Print[]> {
  const names = await namesOf(t3, players)
  return players.map(player => ({
    player,
    name: names.get(player) ?? '',
    repair: repairs.get(player) as Repair,
  }))
}

async function routeWall(from: number): Promise<WallRsp> {
  const {t3} = thisPost()
  const player = context.userId
  const repairs = await dbRepairs(t3)
  const painters = await dbPainters(t3)
  const at = (who: T2): number => painters.get(who)?.at ?? 0
  const order = [...repairs.keys()].sort((x, y) =>
    x === player ? -1 : y === player ? 1 : at(y) - at(x),
  )
  const page = order.slice(from, from + PAGE)
  const next = from + PAGE < order.length ? from + PAGE : undefined
  const votes = (await dbVotes(t3)).filter(
    vote => repairs.has(vote.a) && repairs.has(vote.b),
  ).length
  const moderator = await isModerator()
  const reports = moderator ? await dbReports(t3) : new Map<T2, number>()
  const shown = (await prints(t3, page, repairs)).map(print => {
    const times = reports.get(print.player)
    return times ? {...print, reports: times} : print
  })
  return {
    prints: shown,
    total: order.length,
    votes,
    ...(next !== undefined && {next}),
    moderator,
  }
}

async function routePair(skip: string | undefined): Promise<PairRsp> {
  const {t3} = await openPost()
  const voter = thisPlayer()
  const repairs = await dbRepairs(t3)
  const votes = await dbVotes(t3)
  const judged = votes.filter(vote => vote.voter === voter).length
  const players = [...repairs.keys()]
  const pair =
    nextPair(players, voter, votes, Math.random, skip) ??
    nextPair(players, voter, votes)
  if (!pair) return {judged}
  const another =
    nextPair(players, voter, votes, Math.random, pairKey(...pair)) !== undefined
  const [a, b] = pair.map(player => ({
    player,
    repair: repairs.get(player) as Repair,
  })) as [Omit<Print, 'name'>, Omit<Print, 'name'>]
  return {pair: [a, b], another, judged}
}

async function routeVote(req: VoteReq): Promise<OkRsp> {
  const {t3} = await openPost()
  const voter = thisPlayer()
  const repairs = await dbRepairs(t3)
  const {a, b, winner} = req
  if (a === b || (winner !== a && winner !== b))
    throw new Refused(400, 'not a vote')
  if (!repairs.has(a) || !repairs.has(b))
    throw new Refused(404, 'no such repair')
  if (a === voter || b === voter)
    throw new Refused(403, 'not on your own repair')
  if (!(await dbSaveVote(t3, {voter, a, b, winner})))
    throw new Refused(409, 'you judged this pair')
  return {ok: true}
}

async function routeStandings(from: number): Promise<StandingsRsp> {
  const here = thisPost()
  const previous = (await isClosed(here.t3))
    ? {post: here.t3, painting: here.painting.id}
    : previousPost()
  if (!previous) throw new Refused(404, 'no wall yesterday')
  const t3 = previous.post
  const player = context.userId
  const repairs = await dbRepairs(t3)
  const votes = await dbVotes(t3)
  const {order, unjudged} = standings([...repairs.keys()], votes)
  const placedPage = order.slice(from, from + PAGE)
  const unjudgedFrom = Math.max(0, from - order.length)
  const unjudgedPage = unjudged.slice(
    unjudgedFrom,
    unjudgedFrom + PAGE - placedPage.length,
  )
  const shown = placedPage.length + unjudgedPage.length
  const next =
    from + shown < order.length + unjudged.length ? from + shown : undefined
  const moderator = await isModerator()
  const reports = moderator ? await dbReports(t3) : new Map<T2, number>()
  const named = (
    await prints(
      t3,
      [...placedPage.map(placed => placed.player), ...unjudgedPage],
      repairs,
    )
  ).map(print => {
    const times = reports.get(print.player)
    return times ? {...print, reports: times} : print
  })
  const mine = player && order.find(placed => placed.player === player)
  const myRepair = player && repairs.get(player)
  return {
    post: t3,
    moderator,
    painting: previous.painting,
    repairs: repairs.size,
    votes: votes.filter(vote => repairs.has(vote.a) && repairs.has(vote.b))
      .length,
    placed: placedPage.map((placed, i) => ({
      ...(named[i] as Print),
      place: placed.place,
      joint: placed.joint,
    })),
    unjudged: named.slice(placedPage.length),
    ...(next !== undefined && {next}),
    ...(myRepair && {
      yours: {
        ...(mine && {place: mine.place, joint: mine.joint}),
        level: mine
          ? order.filter(other => other.place === mine.place).length - 1
          : 0,
        repair: myRepair,
      },
    }),
  }
}

async function routeSaveRepair(req: SaveRepairReq): Promise<OkRsp> {
  const {t3, painting} = await openPost()
  const player = thisPlayer()
  const repair = readRepair(req.strokes, painting.colours.length)
  if (!repair) throw new Refused(400, 'not a repair')
  const painter: Painter = {name: context.username ?? '', at: Date.now()}
  if (!(await dbSaveRepair(t3, player, repair, painter)))
    throw new Refused(409, 'you have repaired this one')
  const before = previousPost()?.post
  const streak = await dbStreak(player)
  const days = before && streak?.post === before ? streak.days + 1 : 1
  await dbSetStreak(player, {post: t3, days})
  return {ok: true}
}

async function routeEraseMe(): Promise<OkRsp> {
  const player = thisPlayer()
  const posts = new Set((await dbMadePosts()).keys())
  const since = Date.now() - RECENT_MS
  const listed = reddit.getNewPosts({
    subredditName: context.subredditName,
    pageSize: 100,
  })
  for await (const post of listed) {
    if (post.createdAt.getTime() < since) break
    posts.add(post.id)
  }
  if (context.postId) posts.add(context.postId)
  const before = previousPost()?.post
  if (before) posts.add(before)
  await dbErasePlayer(player, posts)
  return {ok: true}
}

async function rememberMadePost(t3: T3, at: number): Promise<void> {
  const gone: T3[] = []
  for (const [made, when] of await dbMadePosts())
    if (when < at - RECENT_MS && !(await dbPostHasData(made))) gone.push(made)
  await dbForgetMadePosts(gone)
  await dbAddMadePosts(new Map([[t3, at]]))
}

function repairPost(req: RepairReq): T3 {
  const here = thisPost().t3
  if (!req.post || req.post === here) return here
  if (req.post === previousPost()?.post) return req.post
  throw new Refused(403, "not a repair on this post or yesterday's")
}

async function routeDeleteRepair(req: RepairReq): Promise<OkRsp> {
  const t3 = repairPost(req)
  const player = thisPlayer()
  if (req.player !== player && !(await isModerator()))
    throw new Refused(403, 'not your repair')
  if (!(await dbGetRepair(t3, req.player)))
    throw new Refused(404, 'no such repair')
  await dbDeleteRepair(t3, req.player)
  return {ok: true}
}

async function routeReportRepair(req: RepairReq): Promise<OkRsp> {
  const t3 = repairPost(req)
  const reporter = thisPlayer()
  const repair = await dbGetRepair(t3, req.player)
  if (!repair || repair === 'deleted') throw new Refused(404, 'no such repair')
  await dbReportRepair(t3, req.player, reporter)
  return {ok: true}
}

async function isModerator(): Promise<boolean> {
  const {subredditName, username} = context
  if (!username) return false
  const found = await reddit.getModerators({subredditName, username}).all()
  return found.length > 0
}

async function routeMenuNewPost(): Promise<UiResponse> {
  const post = await submitPost()
  return {navigateTo: post.url}
}

/** The painting posted longest ago, or never, as a post of its own. */
async function submitPost(): Promise<{url: string}> {
  const number = await dbNextPostNumber()
  const catalogue = paintings.map(painting => painting.id)
  let posted = await dbPostedPaintings()
  if (!posted.size && number) {
    posted = postedInRotation(catalogue, number)
    await dbSetPosted(posted)
  }
  const painting = findPainting(nextPainting(catalogue, posted)) as Painting
  const newest = await dbLastPost()
  const previous = newest &&
    !newest.gone && {post: newest.post, painting: newest.painting}
  const post = await reddit.submitCustomPost({
    title: `Restoration: ${painting.title}, ${painting.painter}, ${painting.year}`,
    postData: {painting: painting.id, ...(previous && {previous})},
  })
  const now = Date.now()
  await dbSetLastPost({post: post.id, painting: painting.id})
  await dbSetPosted(new Map([[painting.id, now]]))
  await rememberMadePost(post.id, now)
  return post
}

async function routePostDelete(
  req: OnPostDeleteRequest,
): Promise<TriggerResponse> {
  const t3 = req.postId as T3
  await dbDeletePost(t3)
  await dbForgetMadePosts([t3])
  const newest = await dbLastPost()
  if (newest?.post === t3) await dbSetLastPost({...newest, gone: true})
  return {}
}

async function readJson<T>(reqMsg: IncomingMessage): Promise<T> {
  const chunks: Uint8Array[] = []
  reqMsg.on('data', chunk => chunks.push(chunk))
  await once(reqMsg, 'end')
  try {
    return JSON.parse(`${Buffer.concat(chunks)}`)
  } catch {
    throw new Refused(400, 'not JSON')
  }
}

function writeJson<T extends PartialJsonValue>(
  status: number,
  json: Readonly<T>,
  rsp: ServerResponse,
): void {
  const body = JSON.stringify(json)
  const len = Buffer.byteLength(body)
  rsp.writeHead(status, {
    'Content-Length': len,
    'Content-Type': 'application/json',
  })
  rsp.end(body)
}
