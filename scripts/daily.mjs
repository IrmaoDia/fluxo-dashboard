import { spawn } from 'node:child_process'
import { backup } from './backup.mjs'
const run = () => backup().catch((e) => console.error('Falha no backup local:', e.message))
await run()
const jobs = () => {
  const child = spawn(process.execPath, ['--import', 'tsx', 'scripts/jobs.ts'], {
    stdio: 'inherit',
    windowsHide: true,
  })
  child.on('error', () => console.error('Falha ao iniciar as rotinas do Fluxo.'))
}
jobs()
setInterval(jobs, 3600000).unref()
setInterval(run, 86400000).unref()
