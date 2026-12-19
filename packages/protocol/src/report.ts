import { LinkError } from './project-wire.ts'

/** Preserve javac's original location and symbol information alongside an actionable category. */
export function projectDiagnostic(error: unknown) {
  const failure =
    error instanceof LinkError ? error : new LinkError('client', 'request', String(error))
  const { message, action, code } = failure
  if (code !== 'compile') return { code, action, message }
  const issues: { category: string; hint: string }[] = []
  if (/Sources changed/.test(message))
    issues.push({
      category: 'sourceChanged',
      hint: 'Review changes, list again and explicitly recompile.',
    })
  if (/\bandroidx?\./.test(message))
    issues.push({
      category: 'android',
      hint: 'Select a desktop-compatible class without Android dependencies.',
    })
  if (/pedropathing|roadrunner|acmerobotics/i.test(message))
    issues.push({
      category: 'roboticsLibrary',
      hint: 'Link bundles Pedro Core 3.0.1 only. Check the API version and remove dependencies on Android, FTC adapters or Road Runner.',
    })
  if (
    /com\.qualcomm\.|org\.firstinspires\.ftc\.(robotcore|vision)|symbol:\s+method|RUN_TO_POSITION/.test(
      message,
    )
  )
    issues.push({
      category: 'sdkOrMethod',
      hint: 'Compare missing device types, constants and methods with the compatibility manifest.',
    })
  if (/package .* does not exist|symbol:\s+class/.test(message))
    issues.push({
      category: 'unresolvedType',
      hint: 'Check package names and authorize any missing trusted source helpers at launch. External artifacts are not fetched.',
    })
  if (!issues.length)
    issues.push({
      category: 'compiler',
      hint: 'Check source syntax, file names and the reported line.',
    })
  return { code, action, message, issues }
}
