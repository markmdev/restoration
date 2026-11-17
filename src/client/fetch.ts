import {Endpoint, type StateRsp} from '../shared/api.ts'

/** The response's body when the server said yes, or undefined. */
export async function call<Rsp>(
  endpoint: Endpoint,
  body?: unknown,
): Promise<Rsp | undefined> {
  try {
    const rsp = await fetch(`/${endpoint}`, {
      headers: {Accept: 'application/json', 'Content-Type': 'application/json'},
      ...(body !== undefined && {method: 'POST', body: JSON.stringify(body)}),
    })
    if (rsp.ok) return (await rsp.json()) as Rsp
    console.error(`${endpoint}: ${rsp.status} ${await rsp.text()}`)
  } catch (err) {
    console.error(`${endpoint}: ${err}`)
  }
}

export function fetchState(): Promise<StateRsp | undefined> {
  return call<StateRsp>(Endpoint.State)
}
