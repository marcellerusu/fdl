import fc from 'fast-check'
import { ValuePattern } from './pattern.ts'

// Both match any text, and only generate differently. What they generate is text as a page shows it, or it couldn't be
// found again: not empty, and no spaces to drop.

/** Words, so a failure is easy to read. */
export const text = new ValuePattern('text', () => true, fc.lorem())

/** Any characters. Longer than fast-check's default, which rarely finds an app that doesn't escape its HTML. */
export const rawstring = new ValuePattern(
  'rawstring',
  () => true,
  fc
    .string({ minLength: 1, size: 'medium' })
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => s !== ''),
)
