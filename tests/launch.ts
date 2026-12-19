import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

export async function launch(
  source: string | string[] = 'examples/java/Drive.java',
  name = 'examples.Drive',
  port = 0,
) {
  const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', 'java') : 'java'
  const child = spawn(
    java,
    [
      '-jar',
      'runtimes/java/build/libs/twin-link.jar',
      ...(typeof source === 'string' ? ['--trust', source, name] : ['--trust-project', ...source]),
    ],
    {
      env: { ...process.env, TWIN_LINK_PORT: String(port) },
    },
  )
  const done = once(child, 'close')
  const timer = setTimeout(() => child.kill(), 20000)
  let diagnostics = ''
  child.stderr.on('data', (chunk) => {
    diagnostics = (diagnostics + chunk).slice(-8192)
  })
  let endpoint = ''
  try {
    for await (const line of createInterface({ input: child.stdout })) {
      if (line.startsWith('TWIN Link')) endpoint = line
      const token = line.match(/^Token: ([a-f0-9]{64})$/)?.[1]
      const address = endpoint.match(/127\.0\.0\.1:(\d+)\/link/)?.[1]
      if (token && address)
        return {
          token,
          port: Number(address),
          async close() {
            child.kill()
            await done
          },
        }
    }
    await done
    throw Error(`Link startup failed · ${diagnostics}`)
  } catch (error) {
    child.kill()
    throw error
  } finally {
    clearTimeout(timer)
  }
}
