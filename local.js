import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import handler from './api/sync.js'

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.gz': 'application/octet-stream',
}
createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname
  if (path === '/api/sync') {
    res.status = (code) => {
      res.statusCode = code
      return res
    }
    res.json = (body) => {
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify(body))
    }
    let body = ''
    for await (const chunk of req) body += chunk
    req.body = body ? JSON.parse(body) : {}
    return handler(req, res)
  }
  const file = path === '/' ? '/index.html' : path
  try {
    const content = await readFile('web' + file)
    res.setHeader('Content-Type', types[extname(file)] || 'text/plain')
    res.end(content)
  } catch {
    res.writeHead(404).end()
  }
}).listen(4271, '127.0.0.1')
