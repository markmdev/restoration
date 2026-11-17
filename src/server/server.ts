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
  Endpoint,
  EndpointMethod,
  type ErrorRsp,
  type OkRsp,
  type RepairReq,
  type SaveRepairReq,
  type StateRsp,
} from '../shared/api.ts'
import {findPainting, type Painting, paintings} from '../shared/paintings.ts'
import {readRepair} from '../shared/repair.ts'
import {
  dbDeletePost,
  dbDeleteRepair,
  dbGetRepair,
  dbNextPostNumber,
  dbReportRepair,
  dbSaveRepair,
} from './db.ts'

type AnyRsp = StateRsp | OkRsp | UiResponse | TriggerResponse | ErrorRsp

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
  const endpoint = reqMsg.url?.slice(1) as Endpoint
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
    case Endpoint.OnMenuNewPost:
      rsp = await routeMenuNewPost()
      break
    case Endpoint.OnAppInstall:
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

function thisPlayer(): T2 {
  if (!context.userId) throw new Refused(401, 'log in first')
  return context.userId
}

async function routeState(): Promise<StateRsp> {
  const {t3} = thisPost()
  const player = context.userId
  const repair = player && (await dbGetRepair(t3, player))
  return {...(player && {player}), ...(repair && {repair})}
}

async function routeSaveRepair(req: SaveRepairReq): Promise<OkRsp> {
  const {t3, painting} = thisPost()
  const player = thisPlayer()
  const repair = readRepair(req.strokes, painting.colours.length)
  if (!repair) throw new Refused(400, 'not a repair')
  if (!(await dbSaveRepair(t3, player, repair)))
    throw new Refused(409, 'you have repaired this one')
  return {ok: true}
}

async function routeDeleteRepair(req: RepairReq): Promise<OkRsp> {
  const {t3} = thisPost()
  const player = thisPlayer()
  if (req.player !== player && !(await isModerator()))
    throw new Refused(403, 'not your repair')
  if (!(await dbGetRepair(t3, req.player)))
    throw new Refused(404, 'no such repair')
  await dbDeleteRepair(t3, req.player)
  return {ok: true}
}

async function routeReportRepair(req: RepairReq): Promise<OkRsp> {
  const {t3} = thisPost()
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

/** The next painting on the list, as a post of its own. */
async function submitPost(): Promise<{url: string}> {
  const number = await dbNextPostNumber()
  const painting = paintings[number % paintings.length] as Painting
  return reddit.submitCustomPost({
    title: `Restoration: ${painting.title}, ${painting.painter}, ${painting.year}`,
    postData: {painting: painting.id},
  })
}

async function routePostDelete(
  req: OnPostDeleteRequest,
): Promise<TriggerResponse> {
  await dbDeletePost(req.postId as T3)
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
