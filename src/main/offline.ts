import { app, protocol, session } from 'electron'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize, sep } from 'node:path'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8'
}
const CSP = "default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; form-action 'none'; base-uri 'none'; frame-ancestors 'none'"

/** Pages held in memory for printing and PDF export. */
export const printPages = new Map<string, string>()

/** Must run before the app is ready. */
export function lockDown(): void {
  protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }])
  app.commandLine.appendSwitch('disable-background-networking')
  app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND')
}

/** Serves the interface from disk and refuses every other request. */
export function serveLocally(root: string): void {
  session.defaultSession.webRequest.onBeforeRequest(({ url }, done) =>
    done({ cancel: !/^(app|devtools|data|blob):/.test(url) }))
  session.defaultSession.setPermissionRequestHandler((_, permission, done) => done(permission === 'clipboard-sanitized-write' || permission === 'clipboard-read'))
  protocol.handle('app', async (request) => {
    const { host, pathname } = new URL(request.url)
    const respond = (body: BodyInit, type: string) =>
      new Response(body, { headers: { 'content-type': type, 'content-security-policy': CSP } })
    if (host === 'print') {
      const html = printPages.get(pathname.slice(1))
      return html ? respond(html, TYPES['.html']) : new Response(null, { status: 404 })
    }
    const file = normalize(join(root, decodeURIComponent(pathname)))
    if (host !== 'noveltea' || !file.startsWith(root + sep)) return new Response(null, { status: 404 })
    try {
      return respond(new Uint8Array(await readFile(file)), TYPES[extname(file)] ?? 'application/octet-stream')
    } catch {
      return new Response(null, { status: 404 })
    }
  })
}
