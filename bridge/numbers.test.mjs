import assert from 'node:assert/strict'
import {normalize,askNumber} from './numbers.mjs'
for (const input of ['03001234567','+92 300 1234567','00923001234567','923001234567']) assert.equal(normalize(input),'+923001234567')
for (const input of ['+92','+923002','', '03']) assert.equal(normalize(input),null)
const answers=['+92','03001234567','03011234567']
assert.equal(await askNumber({question:async()=>answers.shift()},'Recipient','+923001234567'),'+923011234567')
console.log('Number and retry checks passed')
