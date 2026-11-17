import type {T2} from '@devvit/web/shared'
import type {Repair} from './repair.ts'

export type ErrorRsp = {error: string; status: number}

/** What a post knows about the player who opened it. */
export type StateRsp = {
  /** The player's id, when logged in. A repair is named by its painter's id. */
  player?: T2
  /** The player's repair of this painting, or 'deleted' once they removed it. */
  repair?: Repair | 'deleted'
}

export type SaveRepairReq = {strokes: Repair}
/** Names a repair on this post by the player who painted it. */
export type RepairReq = {player: T2}
export type OkRsp = {ok: true}

export type Endpoint = (typeof Endpoint)[keyof typeof Endpoint]
export const Endpoint = {
  State: 'api/state',
  SaveRepair: 'api/repair',
  DeleteRepair: 'api/repair/delete',
  ReportRepair: 'api/repair/report',
  OnAppInstall: 'internal/on/app/install',
  OnMenuNewPost: 'internal/on/menu/new-post',
  OnPostDelete: 'internal/on/post/delete',
} as const

export const EndpointMethod = {
  [Endpoint.State]: 'GET',
  [Endpoint.SaveRepair]: 'POST',
  [Endpoint.DeleteRepair]: 'POST',
  [Endpoint.ReportRepair]: 'POST',
  [Endpoint.OnAppInstall]: 'POST',
  [Endpoint.OnMenuNewPost]: 'POST',
  [Endpoint.OnPostDelete]: 'POST',
} as const satisfies {[endpoint: string]: 'GET' | 'POST'}
