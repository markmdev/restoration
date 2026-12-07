import type {T2, T3} from '@devvit/web/shared'
import type {Repair} from './repair.ts'

export type ErrorRsp = {error: string; status: number}

/** What a post knows about the player who opened it. */
export type StateRsp = {
  /** The player's id, when logged in. A repair is named by its painter's id. */
  player?: T2
  name?: string
  /** The player's repair of this painting, or 'deleted' once they removed it. */
  repair?: Repair | 'deleted'
  wall: number
  /** Posts in a row the player has repaired, ending with this one. */
  streak?: number
  yesterday?: Yesterday
  closed?: Closed
}

export type Closed = {
  posted: number
  today?: T3
  repairs: number
  place?: number
  joint?: boolean
}

export type Yesterday = {
  post: T3
  painting: string
  repairs: number
  place?: number
  joint?: boolean
}

export type Print = {player: T2; name: string; repair: Repair; reports?: number}
export type WallRsp = {
  prints: Print[]
  total: number
  votes: number
  next?: number
  moderator: boolean
}
export type PairRsp = {
  pair?: [Omit<Print, 'name'>, Omit<Print, 'name'>]
  /** Whether skipping this pair would show a different one. */
  another?: boolean
  judged: number
}
export type VoteReq = {a: T2; b: T2; winner: T2}
export type PlacedPrint = Print & {place: number; joint: boolean}
export type StandingsRsp = {
  post: T3
  moderator: boolean
  painting: string
  repairs: number
  votes: number
  placed: PlacedPrint[]
  unjudged: Print[]
  next?: number
  yours?: {place?: number; joint?: boolean; level: number; repair: Repair}
}

export type SaveRepairReq = {strokes: Repair}
/** Names a repair on this post by the player who painted it. */
export type RepairReq = {player: T2; post?: T3}
export type OkRsp = {ok: true}

export type Endpoint = (typeof Endpoint)[keyof typeof Endpoint]
export const Endpoint = {
  State: 'api/state',
  SaveRepair: 'api/repair',
  DeleteRepair: 'api/repair/delete',
  ReportRepair: 'api/repair/report',
  Wall: 'api/wall',
  Pair: 'api/pair',
  Vote: 'api/vote',
  Standings: 'api/standings',
  EraseMe: 'api/me/erase',
  OnAppInstall: 'internal/on/app/install',
  OnMenuNewPost: 'internal/on/menu/new-post',
  OnPostDelete: 'internal/on/post/delete',
  OnDailyPost: 'internal/cron/daily-post',
} as const

export const EndpointMethod = {
  [Endpoint.State]: 'GET',
  [Endpoint.SaveRepair]: 'POST',
  [Endpoint.DeleteRepair]: 'POST',
  [Endpoint.ReportRepair]: 'POST',
  [Endpoint.Wall]: 'GET',
  [Endpoint.Pair]: 'GET',
  [Endpoint.Vote]: 'POST',
  [Endpoint.Standings]: 'GET',
  [Endpoint.EraseMe]: 'POST',
  [Endpoint.OnAppInstall]: 'POST',
  [Endpoint.OnMenuNewPost]: 'POST',
  [Endpoint.OnPostDelete]: 'POST',
  [Endpoint.OnDailyPost]: 'POST',
} as const satisfies {[endpoint: string]: 'GET' | 'POST'}
