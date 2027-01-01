import fc from 'fast-check'
import { ValuePattern } from './pattern.ts'

/** A whole number from 0 up, written the one way it can be: not `3.0` or `007`. */
export const nat = new ValuePattern('nat', (text) => /^(0|[1-9]\d*)$/.test(text), fc.nat().map(String))
