// Entry point of the MCP App: wires the toolbar and connects to the host.
import "./styles.css"
import { ICONS, buildDrawio } from "../engine/index.js"
import { escHtml, setStatus, tick, ui } from "./dom.js"
import { fitTo } from "./camera.js"
import { base64, diagramPng, diagramSvg } from "./export.js"
import { app, applyContext } from "./host.js"
import { drawFlow } from "./render.js"
import { state } from "./state.js"
import "./interaction.js"
import "./stream.js"

app.ontoolcancelled = ({ reason }) => setStatus("error", `Cancelled${reason ? `: ${reason}` : ""}`)
app.onhostcontextchanged = (ctx) => applyContext({ ...app.getHostContext(), ...ctx })
app.onteardown = async () => ({})

ui.fit.onclick = () => { state.userMoved = false; fitTo(state.current) }
ui.flow.onclick = () => { state.flowOn = !state.flowOn; ui.flow.classList.toggle("on", state.flowOn); drawFlow() }
ui.fullscreen.onclick = async () => {
  const mode = document.documentElement.dataset.display === "fullscreen" ? "inline" : "fullscreen"
  try {
    const res = await app.requestDisplayMode({ mode })
    document.documentElement.dataset.display = res.mode
    setTimeout(() => { state.userMoved = false; fitTo(state.current) }, 120)
  } catch { /* host refused */ }
}
const fileName = (ext = "drawio") => `${(state.current?.facts.title || "architecture").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.${ext}`
// The server's draw.io file (or, after a drag, the view's own); if neither arrived, the diagram exactly as it is shown.
const exportXml = () => state.xml || (state.current?.cards.length ? buildDrawio(state.current).xml : "")
async function openInDrawio(xml: string) {
  const bytes = new TextEncoder().encode(encodeURIComponent(xml))
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"))
  const buf = new Uint8Array(await new Response(stream).arrayBuffer())
  const url = `https://app.diagrams.net/?title=${encodeURIComponent(fileName())}#R${encodeURIComponent(base64(buf))}`
  try { await app.openLink({ url }); return true } catch { tick("Host blocked opening the link"); return false }
}
type Saved = { name: string; mimeType: string } & ({ text: string } | { blob: string })
async function exported(format: string): Promise<Saved | null> {
  if (format === "drawio") {
    const xml = exportXml()
    return xml ? { name: fileName(), mimeType: "application/vnd.jgraph.mxfile", text: xml } : null
  }
  const picture = diagramSvg()
  if (!picture) return null
  if (format === "svg") return { name: fileName("svg"), mimeType: "image/svg+xml", text: picture.svg }
  return { name: fileName("png"), mimeType: "image/png", blob: await diagramPng(picture) }
}
// Through the host where it saves files; a page of its own (the local web host) downloads directly.
async function save(file: Saved) {
  const { name, mimeType, ...data } = file
  if (app.getHostCapabilities()?.downloadFile) {
    const res = await app.downloadFile({ contents: [{ type: "resource", resource: { uri: `file:///${name}`, mimeType, ...data } }] }).catch(() => ({ isError: true }))
    if (!res.isError) tick(`⬇ <b>${escHtml(name)}</b> downloaded`)
    return
  }
  const bytes = "blob" in data ? Uint8Array.from(atob(data.blob), (c) => c.charCodeAt(0)) : data.text
  const a = document.createElement("a")
  a.href = URL.createObjectURL(new Blob([bytes], { type: mimeType }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
const menu = document.getElementById("download-menu")!
const showMenu = (open: boolean) => { menu.hidden = !open; ui.download.setAttribute("aria-expanded", String(open)) }
ui.download.onclick = () => {
  showMenu(menu.hidden !== false)
  if (!menu.hidden) menu.querySelector<HTMLButtonElement>("button")?.focus()
}
menu.onclick = async (event) => {
  const format = (event.target as HTMLElement).closest<HTMLElement>("[data-format]")?.dataset.format
  if (!format) return
  showMenu(false)
  try {
    const file = await exported(format)
    if (file) await save(file)
  } catch (error) {
    tick(`Export failed: ${escHtml((error as Error).message)}`)
  }
}
document.addEventListener("click", (event) => { if (!menu.hidden && !(event.target as Element).closest(".menu-wrap")) showMenu(false) })
document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !menu.hidden) { showMenu(false); ui.download.focus() } })
ui.open.onclick = async () => {
  const xml = exportXml()
  if (xml) await openInDrawio(xml)
}
// A host that embeds the view without file downloads sandboxes it, where a download link does nothing: there the only
// export is draw.io (which saves .drawio, PNG, SVG and PDF), so it becomes the main button.
function exportButtons() {
  const canSave = !!app.getHostCapabilities()?.downloadFile || window.parent === window
  ui.download.parentElement!.hidden = !canSave
  ui.open.classList.toggle("primary", !canSave)
  if (!canSave) ui.open.title = "Open in draw.io to edit it, or save it there as .drawio, PNG, SVG or PDF"
}

fitTo(null, true)
void ICONS
app.connect().then(() => { applyContext(app.getHostContext()); exportButtons() }).catch(() => setStatus("error", "No MCP Apps host connection"))
