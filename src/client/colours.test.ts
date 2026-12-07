import assert from 'node:assert/strict'
import {test} from 'node:test'
import {colourName} from './colours.ts'

test('a palette colour gets a plain name a screen reader can say', () => {
  assert.deepEqual(
    [
      '#fbf8e3',
      '#57595c',
      '#253f5e',
      '#f3ca43',
      '#ca5929',
      '#5f7831',
      '#55391f',
      '#2d1f15',
      '#1d3235',
      '#7d7257',
    ].map(colourName),
    [
      'white',
      'grey',
      'dark blue',
      'yellow',
      'orange',
      'green',
      'dark brown',
      'dark brown',
      'dark teal',
      'olive',
    ],
  )
})
