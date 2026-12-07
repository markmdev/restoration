#!/usr/bin/env -S node --experimental-strip-types --no-warnings=ExperimentalWarning
import {readFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {extname} from 'node:path'
import {type Context, reddit, runWithContext} from '@devvit/web/server'
import type {T2, T3} from '@devvit/web/shared'
import {
  dbSaveRepair,
  dbSaveVote,
  dbSetLastPost,
  dbSetStreak,
} from '../server/db.ts'
import {onReq} from '../server/server.ts'
import {findPainting, paintings} from '../shared/paintings.ts'
import type {Repair} from '../shared/repair.ts'
import {useMemoryRedis} from './memory.ts'

const PORT = Number(process.env.PORT ?? 8787)
const USAGE = `The game outside Reddit, for working on its pages, on 127.0.0.1:${PORT} (PORT= changes it). Repairs last until it stops.
  http://127.0.0.1:8787/post.html                                 the feed, logged out, the first painting
  http://127.0.0.1:8787/paint.html?painting=436532&player=me      the larger view, as a logged-in player
  …&wall=37                                                       37 made-up repairs on today's wall
  …&yesterday=37&votes=96                                         yesterday's post with 37 repairs and 96 votes
  …&streak=3                                                      the player's repair today is their third day in a row
  …&mod=1                                                         the player moderates the subreddit
  …&closed=1                                                      a newer post exists, so this one is closed
  wall.html, judge.html and yesterday.html open those views. Reddit's own parts (opening one view from another) only work on Reddit.`

const TODAY = 't3_preview' as T3
const YESTERDAY = 't3_yesterday' as T3
const NEWER = 't3_newer' as T3
const TYPES: {[ext: string]: string} = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.jpg': 'image/jpeg',
  '.map': 'application/json',
  '.woff2': 'font/woff2',
}
const WORDS = [
  'tidepool',
  'inkwell',
  'brushwork',
  'moss_and_wool',
  'late_bloomer',
  'printshop',
  'quietgull',
  'northsea',
  'saltmarsh',
  'ferryboat',
  'drizzle',
  'kelpcake',
  'harbourlight',
  'oddsock',
  'cobalt_kid',
  'slow_tide',
]
type Served = {
  painting: string
  player: string
  previous: string | undefined
  moderator: boolean
}
let served: Served = {
  painting: paintings[0]?.id ?? '',
  player: '',
  previous: undefined,
  moderator: false,
}
const filled = new Set<string>()

useMemoryRedis()
reddit.getModerators = (() => ({
  all: async () => (served.moderator ? [{}] : []),
})) as unknown as typeof reddit.getModerators
reddit.getUserById = (async (id: string) => ({
  username: id.slice(3),
})) as unknown as typeof reddit.getUserById
reddit.getNewPosts = (() => ({
  async *[Symbol.asyncIterator]() {},
})) as unknown as typeof reddit.getNewPosts
reddit.getPostById = (async () => ({
  createdAt: new Date(Date.now() - 86_400_000),
})) as unknown as typeof reddit.getPostById

function random(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function madeUpRepair(next: () => number, colours: number): Repair {
  const strokes: Repair = []
  for (let y = 40; y < 280; y += 30 + Math.floor(next() * 30)) {
    const stroke = [Math.floor(next() * colours), next() < 0.5 ? 1 : 0]
    for (let x = 20; x <= 290; x += 30)
      stroke.push(
        x,
        Math.min(303, Math.max(0, Math.round(y + (next() - 0.5) * 24))),
      )
    strokes.push(stroke as Repair[number])
  }
  return strokes
}

async function fill(
  t3: T3,
  painting: string,
  repairs: number,
  votes: number,
  also?: T2,
): Promise<T2[]> {
  const players: T2[] = []
  const key = `${t3}:${repairs}:${votes}`
  const colours = findPainting(painting)?.colours.length ?? 1
  const next = random(repairs * 31 + votes)
  for (let i = 0; i < repairs; i++)
    players.push(`t2_${WORDS[i % WORDS.length]}_${i}` as T2)
  if (also) players.splice(Math.floor(repairs / 3), 1, also)
  if (filled.has(key)) return players
  filled.add(key)
  for (const [i, player] of players.entries())
    await dbSaveRepair(t3, player, madeUpRepair(next, colours), {
      name: player.slice(3),
      at: i,
    })
  for (let v = 0; v < votes; v++) {
    const a = players[Math.floor(next() * players.length)] as T2
    const b = players[Math.floor(next() * players.length)] as T2
    if (a === b) continue
    const better = players.indexOf(a) < players.indexOf(b) ? a : b
    const winner = next() < 0.8 ? better : better === a ? b : a
    const voter = `t2_voter_${v}` as T2
    await dbSaveVote(t3, {voter, a, b, winner})
  }
  return players
}

createServer(async (req, rsp) => {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1')
  if (/^\/(api|internal)\//.test(url.pathname)) {
    const context = {
      postId: TODAY,
      postData: {
        painting: served.painting,
        ...(served.previous && {
          previous: {post: YESTERDAY, painting: served.previous},
        }),
      },
      subredditName: 'preview',
      userId: served.player || undefined,
      username: served.player.replace(/^t2_/, '') || undefined,
    }
    await runWithContext(context as unknown as Context, () => onReq(req, rsp))
    return
  }
  try {
    let body: string | Buffer = await readFile(`public${url.pathname}`)
    if (url.pathname.endsWith('.html')) {
      const query = url.searchParams
      const painting = query.get('painting') ?? paintings[0]?.id ?? ''
      const index = paintings.findIndex(known => known.id === painting)
      const before = paintings.at(index - 1)?.id
      const player = query.get('player')
      served = {
        painting,
        player: player ? `t2_${player}` : '',
        previous: query.has('yesterday') ? before : undefined,
        moderator: query.get('mod') === '1',
      }
      await dbSetLastPost({
        post: query.get('closed') === '1' ? NEWER : TODAY,
        painting,
      })
      const streak = Number(query.get('streak') ?? 0)
      if (streak && served.player)
        await dbSetStreak(served.player as T2, {post: TODAY, days: streak})
      const wall = Number(query.get('wall') ?? 0)
      if (wall)
        await fill(
          TODAY,
          painting,
          wall,
          Number(query.get('today-votes') ?? 0),
          (served.player || undefined) as T2 | undefined,
        )
      if (served.previous)
        await fill(
          YESTERDAY,
          served.previous,
          Number(query.get('yesterday')),
          Number(query.get('votes') ?? 0),
          (served.player || undefined) as T2 | undefined,
        )
      const devvit = JSON.stringify({
        context: {
          postData: {painting},
          userId: served.player || undefined,
        },
      })
      body = `<script>globalThis.devvit = ${devvit}</script>${body}`
    }
    rsp.writeHead(200, {'Content-Type': TYPES[extname(url.pathname)] ?? ''})
    rsp.end(body)
  } catch {
    rsp.writeHead(404).end()
  }
}).listen(PORT, '127.0.0.1', () => console.log(USAGE))
