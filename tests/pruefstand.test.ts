import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { FAULTS, plant } from '../scripts/pruefstand/fehler.ts'
import { createParser } from '../scripts/pruefstand/zaehler.ts'

/** Hält den Selbstbeweis und den Code zusammen: Ändert sich eine Stelle, an der ein Fehler eingebaut wird, fällt das sofort auf und nicht erst beim nächsten vollen Lauf. */
const ROOT = join(import.meta.dirname, '..')

test('Selbstbeweis: Jeder absichtliche Fehler lässt sich noch genau an seiner Stelle einbauen', () => {
  assert.equal(new Set(FAULTS.map(({ id }) => id)).size, FAULTS.length)
  for (const { id, edits } of FAULTS) {
    for (const edit of edits) {
      const source = readFileSync(join(ROOT, edit.file), 'utf8')
      assert.notEqual(plant(source, edit), source, id)
    }
  }
  assert.throws(() => plant('a b a', { file: 'x', find: 'a', replace: 'c' }), /2-mal statt einmal/)
  assert.throws(() => plant('b', { file: 'x', find: 'a', replace: 'c' }), /0-mal statt einmal/)
})

test('Zähler: Jede Anweisung zählt einmal, auch wenn die Nachrichten zerstückelt ankommen', () => {
  const message = (type: string, body: string): Buffer => {
    const head = Buffer.alloc(4)
    head.writeInt32BE(body.length + 4)
    return Buffer.concat([Buffer.from(type), head, Buffer.from(body)])
  }
  // Der Anfang ohne Buchstaben, eine einfache und zwei vorbereitete Anweisungen. Die Buchstaben Q und E im Text zählen nicht.
  const stream = Buffer.concat([message('', 'user=QE'), message('p', 'QQQQ'), message('Q', 'begin'), message('P', 'EEEE'), message('B', ''), message('E', 'Q'), message('S', ''), message('E', ''), message('X', '')])
  for (const size of [1, 3, 7, stream.length]) {
    let count = 0
    const parse = createParser(() => count++)
    for (let at = 0; at < stream.length; at += size) parse(stream.subarray(at, at + size))
    assert.equal(count, 3, `in Stücken zu ${size}`)
  }
})
