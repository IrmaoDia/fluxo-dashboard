import './testdb.mjs'
import { spawn } from 'node:child_process'
const server = spawn(
  process.execPath,
  ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', '3101'],
  {
    stdio: 'inherit',
    env: { ...process.env, FLUXO_MODE: 'local', APP_URL: 'http://127.0.0.1:3101', OAUTH_ISSUER: '' },
  },
)
server.on('exit', (code) => process.exit(code || 0))
process.on('SIGTERM', () => server.kill())
