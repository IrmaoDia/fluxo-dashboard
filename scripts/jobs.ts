import { runJobs } from '../src/services/jobs'
import { db } from '../src/services/db'
async function main() {
  try {
    console.log(await runJobs())
  } finally {
    await db().end()
  }
}
main().catch(() => {
  console.error('Falha nas rotinas do Fluxo.')
  process.exitCode = 1
})
