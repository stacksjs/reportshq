import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { delimiter, resolve } from 'node:path'

// bunfig's run.bun=true puts a Bun-backed `node` shim on PATH for package
// scripts. Lighthouse must run on Node, without the application's Bun preload.
// Remove only directories whose node executable resolves to this Bun binary.
const bunExecutable = realpathSync(process.execPath)
const lighthouseEnv = {
  ...process.env,
  PATH: (process.env.PATH || '').split(delimiter).filter((directory) => {
    const executable = resolve(directory, 'node')
    return !existsSync(executable) || realpathSync(executable) !== bunExecutable
  }).join(delimiter),
}
const runtime = Bun.spawn(['node', '-p', 'process.versions.bun ? "bun" : process.version'], {
  env: lighthouseEnv,
  stdout: 'pipe',
  stderr: 'inherit',
})
const nodeVersion = (await new Response(runtime.stdout).text()).trim()
if (await runtime.exited !== 0 || !/^v\d+\./.test(nodeVersion))
  throw new Error('Lighthouse requires Node.js, not the Bun node shim.')
console.log(`Lighthouse runtime: Node.js ${nodeVersion}`)

const categories = ['performance', 'accessibility', 'best-practices', 'seo'] as const
const output = resolve('storage/logs/lighthouse')
const runs = 3
const minimum = 0.95
const target = process.env.LIGHTHOUSE_URL
mkdirSync(output, { recursive: true })

// Test the same request-time renderer used in production, including SSR routes.
const port = 15000 + Math.floor(Math.random() * 1000)
const url = target || `http://127.0.0.1:${port}/`
const server = target ? undefined : Bun.spawn(['bun', 'node_modules/@stacksjs/buddy/dist/cli.js', 'serve', '--port', String(port)], {
  stdout: 'ignore',
  stderr: 'inherit',
})

async function waitForHomepage() {
  const deadline = Date.now() + 90_000
  while (Date.now() < deadline) {
    if (server && server.exitCode !== null)
      throw new Error(`Homepage server exited with code ${server.exitCode}`)
    const response = await fetch(url, {
      headers: { accept: 'text/html' },
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null)
    if (response?.ok && (await response.text()).includes('Reports that build themselves'))
      return
    await Bun.sleep(500)
  }
  throw new Error(`Expected homepage did not load at ${url}`)
}

const results: Array<{ profile: string, run: number, scores: Record<string, number> }> = []
const failures: string[] = []

async function audit(auditUrl: string, path: string, profile: string, retryTrace = true): Promise<{ categories: Record<string, { score: number }> }> {
  const command = ['npx', '--yes', 'lighthouse@13.0.3', auditUrl,
    '--chrome-flags=--headless --no-sandbox', '--save-assets', '--output=json', '--output=html',
    `--output-path=${path}`, '--quiet']
  if (profile === 'desktop') command.push('--preset=desktop')
  const file = `${path}.report.json`
  rmSync(file, { force: true })
  const child = Bun.spawn(command, { env: lighthouseEnv, stdout: 'inherit', stderr: 'inherit' })
  const code = await child.exited
  if (!existsSync(file)) throw new Error(`Lighthouse produced no report: ${path}`)
  const report = JSON.parse(readFileSync(file, 'utf8'))
  // Chrome occasionally omits navigationStart entirely. Keep that failed
  // trace and allow one replacement only when no performance score exists.
  if (retryTrace && report.runtimeError?.code === 'NO_NAVSTART' && report.categories?.performance?.score == null) {
    console.warn(`Missing navigation timing in ${file}. Recording one new trace.`)
    return audit(auditUrl, `${path}-new-trace`, profile, false)
  }
  if (code !== 0) throw new Error(`Lighthouse failed: ${path}`)
  if (report.runtimeError) throw new Error(JSON.stringify(report.runtimeError))
  if (report.finalDisplayedUrl !== new URL(auditUrl).href)
    throw new Error(`Homepage redirected to ${report.finalDisplayedUrl}`)
  return report
}

try {
  await waitForHomepage()
  // Exercise Lighthouse's browser instrumentation on an unrelated document.
  // This loads no application code, fonts or assets. The readiness report is
  // retained separately; every scored application run still gets a fresh
  // Chrome profile and must pass. This also exposes slow audit-host startup.
  const readiness = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: () => new Response('<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width"><title>Audit readiness</title></head><body><main><h1>Browser readiness</h1><p>This document loads no application resources.</p></main></body></html>', {
      headers: { 'Content-Type': 'text/html' },
    }),
  })
  // That page has nothing to be slow about, so anything under 100 is the host
  // still busy starting up (a fresh CI runner, the server's first work). A
  // scored run started then is measuring the runner, not the app: every CI
  // failure of mobile run 1 so far came after a readiness score of 80 to 97,
  // and every pass after 100. So wait for a quiet host, a bounded number of
  // times, and say so loudly if it never settles. The scored runs below are
  // unchanged and every one of them must still pass.
  const readinessAttempts = 6
  try {
    for (let attempt = 1; ; attempt++) {
      const report = await audit(`http://127.0.0.1:${readiness.port}/`, resolve(output, `harness-readiness-${attempt}`), 'mobile')
      const score = Math.round(report.categories.performance!.score * 100)
      console.log(`Unrelated readiness page performance: ${score} (attempt ${attempt})`)
      if (score === 100)
        break
      if (attempt === readinessAttempts)
        throw new Error(`The audit host never settled: the empty readiness page scored ${score} after ${readinessAttempts} attempts.`)
      await Bun.sleep(5_000)
    }
  }
  finally {
    readiness.stop(true)
  }

  for (const profile of ['mobile', 'desktop']) {
    for (let run = 1; run <= runs; run++) {
      const path = resolve(output, `${profile}-${run}`)
      const report = await audit(url, path, profile)
      const scores: Record<string, number> = {}
      for (const category of categories) {
        const score = report.categories?.[category]?.score
        if (typeof score !== 'number') throw new Error(`Missing ${category} score`)
        scores[category] = Math.round(score * 100)
        if (score < minimum) failures.push(`${profile} run ${run}: ${category} ${scores[category]} < 95`)
      }
      results.push({ profile, run, scores })
      console.log(`${profile} run ${run}: ${JSON.stringify(scores)}`)
    }
  }
}
finally {
  server?.kill()
  writeFileSync(resolve(output, 'summary.json'), `${JSON.stringify({ url, minimum: 95, runs, results, failures }, null, 2)}\n`)
  const lines = ['## Lighthouse', '', 'All four categories must reach 95 in **every** run. Mobile uses Lighthouse’s default simulated throttling.', '',
    '| Profile | Run | Performance | Accessibility | Best practices | SEO |', '|---|---:|---:|---:|---:|---:|',
    ...results.map(result => `| ${result.profile} | ${result.run} | ${categories.map(category => result.scores[category]).join(' | ')} |`), '', ...failures]
  const summary = `${lines.join('\n').trimEnd()}\n`
  writeFileSync(resolve(output, 'summary.md'), summary)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary)
}
if (failures.length) throw new Error(failures.join('\n'))
