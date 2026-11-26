import list from './paintings.json' with {type: 'json'}

/** Made by tools/cut.py. Rectangles are x, y, width, height as parts of the picture they sit in. */
export type Painting = {
  /** The Met's object number, which also names its pictures in public/art/. */
  id: string
  title: string
  painter: string
  known: string
  year: string
  credit: string
  /** Width and height of the whole painting's picture. */
  shape: [number, number]
  patch: [number, number, number, number]
  patchInView: [number, number, number, number]
  colours: string[]
}

export const paintings = list as Painting[]

export function findPainting(id: unknown): Painting | undefined {
  return paintings.find(painting => painting.id === id)
}
