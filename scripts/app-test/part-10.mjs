try {
  await app.close()
} catch {
  // The app may already be closed after a crash.
}
try {
  stub.server.close()
} catch {
  // Already closed.
}
if (failed > 0) {
  process.exitCode = 1
}

if (results.length < 29) {
  console.error(`App test ran only ${results.length} of 29 steps; aborting.`)
  process.exitCode = 1
}
if (failed > 0) {
  process.exitCode = 1
}
