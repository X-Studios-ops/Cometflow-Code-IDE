function activate(api) {
  api.registerCommand('hello', async () => {
    const stamp = new Date().toISOString()
    api.showMessage(`Timestamp: ${stamp}`)
    await api.storage.write('lastRun', stamp)
  })
}

module.exports = { activate }