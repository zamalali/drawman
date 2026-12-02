// Picture exports of the diagram as it is drawn: a standalone SVG (computed styles inlined, so it needs no stylesheet) and
// a PNG rendered from it.

// Presentation properties the view sets through its stylesheet; everything else is already an attribute.
const STYLE = [
  "display", "visibility", "opacity", "fill", "fill-opacity", "stroke", "stroke-width", "stroke-opacity", "stroke-dasharray",
  "stroke-linecap", "stroke-linejoin", "font-family", "font-size", "font-weight", "font-style", "letter-spacing",
  "text-anchor", "dominant-baseline",
] as const
// Geometry the view animates through CSS (zone and frame sizes); attributes elsewhere.
const GEOMETRY = ["x", "y", "width", "height", "rx", "ry", "cx", "cy", "r"] as const
const SHAPES = new Set(["rect", "circle", "ellipse", "image"])
const PAD = 24
// Large enough for print, small enough for every browser's canvas limit.
const MAX_PNG_SIDE = 8192

export interface Picture { svg: string; width: number; height: number }

// The diagram's layers without the camera, the animation dots or a selection highlight, cropped to what is drawn.
export function diagramSvg(): Picture | null {
  const canvas = document.getElementById("canvas") as unknown as SVGSVGElement
  const layers = [...document.querySelectorAll<SVGGElement>("#world > g")].filter((g) => g.id !== "layer-flow")
  const boxes = layers.map((g) => g.getBBox()).filter((b) => b.width > 0 && b.height > 0)
  if (!boxes.length) return null
  const x = Math.floor(Math.min(...boxes.map((b) => b.x))) - PAD, y = Math.floor(Math.min(...boxes.map((b) => b.y))) - PAD
  const width = Math.ceil(Math.max(...boxes.map((b) => b.x + b.width)) - x + PAD)
  const height = Math.ceil(Math.max(...boxes.map((b) => b.y + b.height)) - y + PAD)

  const hot = [...document.querySelectorAll("#world .hot")]
  for (const el of hot) el.classList.remove("hot")
  try {
    const out = document.createElementNS("http://www.w3.org/2000/svg", "svg")
    out.setAttribute("xmlns", "http://www.w3.org/2000/svg")
    out.setAttribute("viewBox", `${x} ${y} ${width} ${height}`)
    out.setAttribute("width", String(width))
    out.setAttribute("height", String(height))
    out.append(canvas.querySelector("defs")!.cloneNode(true))
    const background = getComputedStyle(document.getElementById("stage")!).backgroundColor
    const bg = document.createElementNS("http://www.w3.org/2000/svg", "rect")
    for (const [k, v] of Object.entries({ x, y, width, height })) bg.setAttribute(k, String(v))
    bg.setAttribute("fill", background && background !== "rgba(0, 0, 0, 0)" ? background : "#ffffff")
    out.append(bg)
    for (const layer of layers) out.append(inlined(layer))
    return { svg: new XMLSerializer().serializeToString(out), width, height }
  } finally {
    for (const el of hot) el.classList.add("hot")
  }
}

// A copy of the element with its computed look as attributes. Transforms and sizes set through CSS (card positions,
// growing zones) become SVG attributes, which every SVG reader understands.
function inlined(source: Element): Element {
  const copy = source.cloneNode(false) as Element
  copy.removeAttribute("class")
  copy.removeAttribute("style")
  const css = getComputedStyle(source)
  if (css.display === "none") return copy
  for (const p of STYLE) {
    const v = css.getPropertyValue(p)
    if (v && v !== "normal" && v !== "auto") copy.setAttribute(p, v)
  }
  if (SHAPES.has(source.localName)) {
    for (const p of GEOMETRY) {
      const v = css.getPropertyValue(p)
      if (v.endsWith("px")) copy.setAttribute(p, String(Number.parseFloat(v)))
    }
  }
  if (css.transform && css.transform !== "none") copy.setAttribute("transform", css.transform)
  for (const child of source.childNodes) {
    copy.append(child.nodeType === Node.ELEMENT_NODE ? inlined(child as Element) : child.cloneNode(true))
  }
  return copy
}

// The SVG rendered at twice its size (less for very large diagrams), as base64 PNG data.
export async function diagramPng({ svg, width, height }: Picture): Promise<string> {
  const scale = Math.min(2, MAX_PNG_SIDE / Math.max(width, height))
  const img = new Image()
  img.src = `data:image/svg+xml;base64,${base64(new TextEncoder().encode(svg))}`
  await img.decode()
  const canvas = document.createElement("canvas")
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL("image/png").slice("data:image/png;base64,".length)
}

export function base64(bytes: Uint8Array): string {
  let bin = ""
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}
