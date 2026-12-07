const HUES: [number, string][] = [
  [15, 'red'],
  [40, 'orange'],
  [65, 'yellow'],
  [165, 'green'],
  [200, 'teal'],
  [255, 'blue'],
  [290, 'purple'],
  [340, 'pink'],
  [360, 'red'],
]

export function colourName(hex: string): string {
  const [r, g, b] = [1, 3, 5].map(
    at => Number.parseInt(hex.slice(at, at + 2), 16) / 255,
  ) as [number, number, number]
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const light = (max + min) / 2
  const chroma = max - min
  if (light > 0.9) return 'white'
  if (light < 0.08) return 'black'
  if (chroma / (1 - Math.abs(2 * light - 1)) < 0.15)
    return light > 0.6 ? 'light grey' : light < 0.3 ? 'dark grey' : 'grey'
  const hue =
    max === r
      ? (60 * ((g - b) / chroma) + 360) % 360
      : max === g
        ? 60 * ((b - r) / chroma) + 120
        : 60 * ((r - g) / chroma) + 240
  let name = HUES.find(([upTo]) => hue < upTo)?.[1] ?? 'red'
  if ((name === 'orange' || name === 'red') && light < 0.45) name = 'brown'
  if (name === 'yellow' && light < 0.5) name = 'olive'
  const shade = light > 0.75 ? 'pale ' : light < 0.3 ? 'dark ' : ''
  return `${shade}${name}`
}
