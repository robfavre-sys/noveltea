import { rmSync } from 'node:fs'
export default () => rmSync('.tmp/e2e', { recursive: true, force: true, maxRetries: 3, retryDelay: 300 })
