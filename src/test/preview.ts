#!/usr/bin/env -S node --experimental-strip-types --no-warnings=ExperimentalWarning
// The game on this computer, outside Reddit, for working on its pages: `npm run preview`, then
//   http://127.0.0.1:8787/post.html                               the feed, logged out, the first painting
//   http://127.0.0.1:8787/paint.html?painting=436532&player=me    the larger view, as a logged-in player
// Repairs last until it stops. Reddit's own parts (opening the larger view from the feed) only work on Reddit.
import {readFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {extname} from 'node:path'
import {type Context, runWithContext} from '@devvit/web/server'
import {onReq} from '../server/server.ts'
import {paintings} from '../shared/paintings.ts'
import {useMemoryRedis} from './memory.ts'

const TYPES: {[ext: string]: string} = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.jpg': 'image/jpeg',
  '.map': 'application/json',
}
let context = {postData: {painting: paintings[0]?.id}, userId: ''}

useMemoryRedis()
createServer(async (req, rsp) => {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1')
  if (/^\/(api|internal)\//.test(url.pathname)) {
    const served = {
      ...context,
      postId: 't3_preview',
      subredditName: 'preview',
      username: context.userId,
    }
    await runWithContext(served as unknown as Context, () => onReq(req, rsp))
    return
  }
  try {
    let body: string | Buffer = await readFile(`public${url.pathname}`)
    if (url.pathname.endsWith('.html')) {
      context = {
        postData: {
          painting: url.searchParams.get('painting') ?? paintings[0]?.id,
        },
        userId: url.searchParams.get('player') ?? '',
      }
      const devvit = JSON.stringify({context})
      body = `<script>globalThis.devvit = ${devvit}</script>${body}`
    }
    rsp.writeHead(200, {'Content-Type': TYPES[extname(url.pathname)] ?? ''})
    rsp.end(body)
  } catch {
    rsp.writeHead(404).end()
  }
}).listen(8787, '127.0.0.1', () =>
  console.log('http://127.0.0.1:8787/post.html'),
)
