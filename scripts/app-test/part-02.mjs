        })
        let index = 0
        let closed = false
        let timer = null
        const finish = () => {
          if (closed) return
          closed = true
          if (timer) clearTimeout(timer)
          requestRecord.aborted = true
          state.abortedStreams += 1
        }
        res.on('close', () => {
          if (!requestRecord.completed) finish()
        })
        const pump = () => {
          if (closed) return
          if (index >= pieces.length) {
            res.write(
              JSON.stringify({
                model: body.model ?? 'stub',
                message: { role: 'assistant', content: '' },
                done: true,
                done_reason: 'stop'
              }) + '\n'
            )
            requestRecord.completed = true
            state.completedStreams += 1
            res.end()
            return
          }
          const content = pieces[index]
          index += 1
          res.write(
            JSON.stringify({
              model: body.model ?? 'stub',
              message: { role: 'assistant', content },
              done: false
            }) + '\n'
          )
          const delay = slow ? 260 : 18
          timer = setTimeout(pump, delay)
        }
        timer = setTimeout(pump, slow ? 220 : 10)
      })
      return
    }
    res.statusCode = 404
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ error: 'not found' }))
  })

  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen))
  const port = server.address().port
  return { server, state, url: `http://127.0.0.1:${port}` }
}

/* ------------------------------------------------------------------ */
/* Workspace fixture                                                    */
/* ------------------------------------------------------------------ */

const README = `# Cometflow App Test

This project is used by the real app test.

## Features

- Fast editor
- Local chat
- Real terminal

\`\`\`ts
console.log('hello')
\`\`\`
`

const INDEX_TS = `export function greet(name: string): string {
  return 'Hello, ' + name
}

export const answer: number = 42
`

const NOTEBOOK = {
  cells: [
    {
      cell_type: 'markdown',
      metadata: {},
      source: ['# Demo notebook\n', 'Some notes for the app test.']
    },
    {
      cell_type: 'code',
      execution_count: 1,
      metadata: {},
      outputs: [{ output_type: 'stream', name: 'stdout', text: ['hello from notebook\n'] }],
      source: ["print('hello from notebook')"]
    }
  ],
  metadata: {
    kernelspec: { display_name: 'Python 3', language: 'python', name: 'python3' },
    language_info: { name: 'python' }
  },
  nbformat: 4,
  nbformat_minor: 5
}

function git(args, cwd) {
  execFileSync('git', args, {
    cwd,
    stdio: 'pipe',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Cometflow Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Cometflow Test',
      GIT_COMMITTER_EMAIL: 'test@example.com'
    }
  })
}

async function createWorkspace() {
  const root = await mkdtemp(join(tmpdir(), 'cometflow-app-test-'))
  const project = join(root, 'project')
  await mkdir(join(project, 'src'), { recursive: true })
  await writeFile(
    join(project, 'index.html'),
    '<!doctype html>\n<html>\n  <head><title>App test</title></head>\n  <body><h1>Hello from the app test</h1></body>\n</html>\n'
  )
  await writeFile(join(project, 'src', 'index.ts'), INDEX_TS)
  await writeFile(join(project, 'src', 'broken.ts'), 'export const broken = (\n')
  await writeFile(
    join(project, 'src', 'long.ts'),
    Array.from({ length: 120 }, (_, i) => `export const line${i + 1} = ${i + 1}`).join('\n') + '\n'
  )
  await writeFile(join(project, 'app.py'), 'def greet(name):\n    return f"Hello, {name}"\n')
  await writeFile(
    join(project, 'styles.css'),
    'body {\n  margin: 0;\n  font-family: sans-serif;\n  background: #f8fafc;\n}\n'
  )
  await writeFile(join(project, 'data.json'), JSON.stringify({ name: 'cometflow-app-test', items: [1, 2, 3] }, null, 2) + '\n')
  await writeFile(join(project, 'README.md'), README)
  await writeFile(join(project, 'notebook.ipynb'), JSON.stringify(NOTEBOOK, null, 2) + '\n')
  await writeFile(
    join(project, 'package.json'),
    JSON.stringify(
      {
        name: 'cometflow-app-test',
        version: '1.0.0',
        private: true,
        dependencies: { typescript: '^5.9.0' }
      },
      null,
      2
    ) + '\n'
  )

  git(['init', '-b', 'main'], project)
  git(['add', '-A'], project)
  git(['commit', '-m', 'Initial commit'], project)
  // One real working tree change so Source control has status to read.
  await appendFile(join(project, 'README.md'), '\nOne change after the first commit.\n')
  return { root, project }
}

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

async function shot(name) {
  const file = join(SHOT_DIR, name)
  await page.waitForTimeout(180)
