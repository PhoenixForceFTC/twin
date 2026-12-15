import { clamp, type Drive } from '@twin/core'

export interface Device {
  name: string
  standard: boolean
  axes: number[]
  triggers: number[]
  buttons: boolean[]
  index: number
}
export function readDevice(pad: Gamepad | undefined): Device | null {
  if (!pad?.connected) return null
  const standard = pad.mapping === 'standard'
  return {
    name: pad.id || 'Unnamed gamepad',
    index: pad.index,
    standard,
    axes: [0, 1, 2, 3].map((i) => (standard ? clamp(pad.axes[i] ?? 0, 1) : 0)),
    triggers: [6, 7].map((i) => (standard ? (pad.buttons[i]?.value ?? 0) : 0)),
    buttons: [0, 3, 4].map((i) => standard && !!pad.buttons[i]?.pressed),
  }
}
export function filter(x: number, zone: number) {
  return (Math.sign(x) * Math.max(0, Math.abs(x) - zone)) / (1 - zone)
}
export function manual(
  keys: Set<string>,
  device: Device | null,
  zone: number,
  gain: number,
  slow: boolean,
): Drive {
  const axis = (a: string, b: string, i: number) => {
    const stick = device ? filter(device.axes[i] ?? 0, zone) : 0
    return (
      clamp(Number(keys.has(a)) - Number(keys.has(b)) - stick, 1) *
      gain *
      (slow || keys.has('shift') || device?.buttons[2] ? 0.3 : 1)
    )
  }
  return { forward: axis('w', 's', 1), left: axis('a', 'd', 0), turn: axis('q', 'e', 2) }
}
