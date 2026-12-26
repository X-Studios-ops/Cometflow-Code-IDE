  const buffer = await page.screenshot({ path: file, type: 'png' })
  blankCheck(buffer)
  if (currentStep) currentStep.screenshots.push(name)
  return name
}
