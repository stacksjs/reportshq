import { expect, test } from 'bun:test'
import { compare, median } from '../../scripts/performance/compare'
const report = (samples: number[]) => {
  const medianMs = median(samples)
  return { version: 1, bun: 'test', platform: 'test', arch: 'test', cpu: 'test', results: [{ name: 'real work', unit: 'ms/operation', samples, medianMs, madMs: median(samples.map(n => Math.abs(n - medianMs))) }] }
}
test('fails a real slowdown and tolerates small changes', () => {
  const base = report([1, 1, 1, 1, 1])
  expect(compare(base, report([2, 2, 2, 2, 2])).failed).toBe(true)
  expect(compare(base, report([1.1, 1.1, 1.1, 1.1, 1.1])).failed).toBe(false)
})
test('isolated outliers do not produce false regressions', () => {
  expect(compare(report([1, 1, 1, 1, 10]), report([1, 1, 1, 1, 100])).failed).toBe(false)
})
test('missing, malformed, or incompatible measurements cannot pass', () => {
  const base = report([1, 1, 1, 1, 1])
  expect(() => compare(base, { ...base, results: [] })).toThrow()
  expect(() => compare(base, { ...base, bun: 'different' })).toThrow()
  expect(() => compare(base, report([NaN]))).toThrow()
  expect(() => compare(base, { ...base, results: [{ ...base.results[0]!, medianMs: 0.1 }] })).toThrow()
})
