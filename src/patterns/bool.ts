import fc from 'fast-check'
import { one } from './join.ts'
import { ValuePattern } from './pattern.ts'

/** `true | false` */
export const bool = new ValuePattern('bool', [one('false'), one('true')], fc.boolean().map(String))
