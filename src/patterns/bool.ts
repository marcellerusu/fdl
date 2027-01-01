import fc from 'fast-check'
import { ValuePattern } from './pattern.ts'

/** `true | false` */
export const bool = new ValuePattern('bool', (text) => text === 'true' || text === 'false', fc.boolean().map(String), ['false', 'true'])
