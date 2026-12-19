import { expect, it } from 'vitest'
import { decode, encode, MAX_REPLY, type Request } from './wire.ts'

const session = 'b'.repeat(32)
const names = ['fl', 'fr', 'rl', 'rr']
const loop: Request = {
  session,
  seq: 4,
  action: 'loop',
  tick: 2,
  encoders: [1, 2, -3, 4],
  pad: { leftX: 0, leftY: -0.5, rightX: 0 },
}
const header = `1 ${session} 4 loop 2`
const batch = `${header} ok 0.5 1 0.5 -1 0.5 1 0.5 -1 YWJj -`

it('serializes a typed snapshot and reads a signed motor batch with telemetry', () => {
  expect(encode(loop)).toBe(`${header} 1 2 -3 4 0 -0.5 0`)
  expect(decode(batch, loop, names)).toEqual({
    kind: 'batch',
    log: '',
    telemetry: 'abc',
    motors: names.map((name, i) => ({ name, power: i % 2 ? -0.5 : 0.5 })),
  })
  const hello: Request = { action: 'hello', session: '-', seq: 0, tick: 0 }
  expect(encode(hello)).toBe('1 - 0 hello 0')
  expect(decode(`1 ${session} 0 hello 0 0.4.0 examples.Drive`, hello, [])).toEqual({
    kind: 'welcome',
    session,
    version: '0.4.0',
    program: 'examples.Drive',
  })
})
it('rejects stale, malformed, unbounded and incompatible responses before use', () => {
  for (const bad of [
    batch.replace(/^1/, '2'),
    batch.replace(session, 'a'.repeat(32)),
    batch.replace('4 loop', '3 loop'),
    batch.replace('loop 2', 'loop 1'),
    batch.replace('loop', 'init'),
    `${batch} extra`,
    batch.replace('0.5', 'NaN'),
    batch.replace('0.5', '1.1'),
    batch.replace('0.5', ''),
    batch.replace('-1', '0'),
    batch.replace('YWJj', '???'),
    batch.slice(0, -2),
    'x'.repeat(MAX_REPLY + 1),
  ])
    expect(() => decode(bad, loop, names)).toThrow()
})
it('rejects invalid gamepads, names and encoder readings', () => {
  expect(() => encode({ ...loop, pad: { leftX: 2, leftY: 0, rightX: 0 } })).toThrow()
  expect(() => encode({ ...loop, encoders: [0, 0, 0, NaN] })).toThrow()
  for (const invalid of [
    ['fl', 'fr', 'rl', 'fl'],
    ['fl', 'fr', 'rl', 'imu'],
    ['fl', 'fr', 'rl', 'x\ny'],
  ])
    expect(() =>
      encode({ action: 'init', session, seq: 1, tick: 0, program: 'Drive', names: invalid }),
    ).toThrow()
})
