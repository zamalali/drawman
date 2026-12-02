import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

const stream = readFileSync(new URL("../src/view/stream.ts", import.meta.url), "utf8")
const onPartial = stream.slice(stream.indexOf("app.ontoolinputpartial"), stream.indexOf("app.ontoolinput ="))
const onResult = stream.slice(stream.indexOf("app.ontoolresult"), stream.indexOf("function showWhole"))
const tail = onResult.slice(onResult.lastIndexOf("resultReady = true"))
const whole = stream.slice(stream.indexOf("function showWhole"), stream.indexOf("function revealAll"))

test("a diagram streamed live keeps drawing at its pace after the result arrives", () => {
  assert.match(onPartial, /streamed = true/, "partial input marks the call as streamed live")
  assert.match(tail, /if \(streamed\) \{\s+if \(!beat\) step\(\)\s+return\s+\}/)
})

test("a finished diagram that never streamed (a reload) shows whole instead of replaying", () => {
  assert.match(tail, /\}\s+showWhole\(\)\s+\}/)
  assert.match(whole, /revealAll\(\)[\s\S]*if \(!state\.done\) finish\(resultStats\)/)
  const reveal = stream.slice(stream.indexOf("function revealAll"))
  assert.match(reveal, /window\.clearTimeout\(beat\)/, "a pending reveal beat is cancelled")
  assert.match(reveal, /shownNodes = Math\.max\(shownNodes, a\.nodes\)/)
  assert.match(reveal, /shownEdges = Math\.max\(shownEdges, a\.edges\)/)
})

// A host's fullscreen can open a fresh copy of the View after the call: it must show the diagram still, edits included.
test("a view that never streamed plays no entrance animation and no edit replay", () => {
  assert.match(whole, /querySelectorAll\("\.enter"\)\)\) node\.classList\.remove\("enter"\)/)
  assert.match(whole, /path\.style\.strokeDasharray = path\.dataset\.dash \?\? ""/)
  assert.match(whole, /fitTo\(state\.current, true\)/, "the camera does not glide")
  const edit = onResult.slice(onResult.indexOf("if (sc?.edit && sc.diagram)"))
  assert.match(edit, /quietly\(\(\) => receive\(sc\.diagram!, true\)\)\s+if \(!streamed\) return showWhole\(\)/)
  const restored = onResult.slice(onResult.indexOf("if (sc?.diagram && (!latest || sc.analysis))"))
  assert.match(restored, /receive\(sc\.diagram, true\)\s+if \(!streamed && !sc\.analysis\) showWhole\(\)/)
})

test("a failed call stops the busy placeholder and says why", () => {
  const dom = readFileSync(new URL("../src/view/dom.ts", import.meta.url), "utf8")
  const status = dom.slice(dom.indexOf("export function setStatus"))
  assert.match(status, /ui\.empty\.classList\.toggle\("failed", kind === "error"\)/)
  assert.match(status, /if \(kind === "error"\) \$<HTMLElement>\("#empty-text"\)\.textContent = text/)
  const css = readFileSync(new URL("../src/view/styles.css", import.meta.url), "utf8")
  assert.match(css, /\.empty\.failed \.pulse \{ animation: none;/)
})

test("an error is final: no pending reveal or edit fetch turns the status back to building", () => {
  const onError = onResult.slice(0, onResult.indexOf("const sc ="))
  assert.match(onError, /if \(result\.isError\) \{\s+[^\n]*\n\s+if \(beat\) window\.clearTimeout\(beat\)\s+beat = 0\s+resultReady = true\s+setStatus\("error"/)
  const fetch = stream.slice(stream.indexOf("function awaitEdit"), stream.indexOf("// Existing items appear"))
  assert.match(fetch, /if \(r\.isError \|\| !sc\?\.diagram \|\| resultReady\) return/, "the edit fetch stops once a result, even an error, is in")
})

test("dashed sequence messages stay dashed when a view shows the diagram whole", () => {
  const seq = readFileSync(new URL("../src/view/render-sequence.ts", import.meta.url), "utf8")
  assert.match(seq, /path\.dataset\.dash = e\.rel === "return" \|\| e\.rel === "create" \? "5 4" : ""\s+path\.style\.strokeDasharray = path\.dataset\.dash/)
})
test("only a drag pins the cards on screen; zooming or panning during a stream changes no layout", () => {
  const ui = readFileSync(new URL("../src/view/interaction.ts", import.meta.url), "utf8")
  const drawFn = stream.slice(stream.indexOf("export function draw("), stream.indexOf("state.current = scene"))
  assert.match(drawFn, /const positions = state\.cardsMoved && state\.current/)
  assert.doesNotMatch(drawFn, /state\.userMoved && state\.current/)
  assert.match(ui, /d\.moved = true\s+state\.userMoved = true\s+state\.cardsMoved = true/, "set when a card or zone drag starts")
  assert.equal((ui.match(/state\.cardsMoved = true/g) ?? []).length, 1, "nothing else sets it (wheel and pan only move the camera)")
  const reset = ui.slice(ui.indexOf("ui.reset.onclick"))
  assert.match(reset, /state\.cardsMoved = false\s+draw\(\)/, "Reset clears it before redrawing")
})
test("a result the view cannot draw from never leaves it busy", () => {
  const tailNoLatest = onResult.slice(onResult.lastIndexOf("resultReady = true"))
  assert.match(tailNoLatest, /if \(!latest\) \{[\s\S]*if \(state\.xml\) \{[\s\S]*setStatus\("done", "Updated · open it in draw\.io"\)[\s\S]*ui\.download\.disabled = ui\.open\.disabled = false/)
})
test("Download is offered only where the view can save a file; otherwise Open in draw.io is the export", () => {
  const view = readFileSync(new URL("../src/view/view.ts", import.meta.url), "utf8")
  assert.match(view, /const canSave = !!app\.getHostCapabilities\(\)\?\.downloadFile \|\| window\.parent === window/)
  assert.match(view, /ui\.download\.parentElement!\.hidden = !canSave/)
  assert.match(view, /ui\.open\.classList\.toggle\("primary", !canSave\)/)
  assert.match(view, /applyContext\(app\.getHostContext\(\)\); exportButtons\(\)/, "decided once connected, when the host's capabilities are known")
  assert.doesNotMatch(view.slice(view.indexOf("ui.download.onclick"), view.indexOf("ui.open.onclick")), /openInDrawio/, "Download never just opens draw.io")
})
// An edit that removes every container turns a grouped diagram into a plain architecture diagram: the layout the view
// fetched while the edit streamed belongs to the old arrangement and must not be kept.
test("an edit result replaces any layout fetched while it streamed", () => {
  const edit = onResult.slice(onResult.indexOf("if (sc?.edit && sc.diagram)"))
  assert.match(edit, /useServerLayout\(sc, true\)[\s\S]*?state\.layout = sc\.final \?\? sc\.layout \?\? null/)
})
test("while a diagram builds, lines on screen keep their routes; the server's final layout is drawn exactly", () => {
  const drawFn = stream.slice(stream.indexOf("export function draw("), stream.indexOf("state.current = scene"))
  assert.match(drawFn, /const building = !state\.done && !state\.layout\?\.routes && state\.current\?\.edges\.length/)
  assert.match(drawFn, /: building \? \{ moved: new Set<string>\(\), previous: building \} : undefined/)
  assert.match(onResult, /if \(sc\?\.final && !state\.cardsMoved\) \{ state\.layout = sc\.final; state\.positions = \{\} \}/, "a fresh view routes nothing")
  assert.match(onResult, /if \(sc\?\.layout \|\| sc\?\.positions \|\| sc\?\.final\) draw\(\)/)
})

test("partial input draws only what changed: a reveal pending, the next complete item or a new title", () => {
  const receive = stream.slice(stream.indexOf("function receive("), stream.indexOf("// Once the model has finished writing"))
  assert.match(receive, /if \(!final\) \{\s+if \(beat\) return\s+const a = available\(args\)\s+if \(shownNodes < a\.nodes \|\| shownEdges < a\.edges\) return step\(\)/)
  assert.match(receive, /if \(head === drawnHead\) return/)
  assert.match(receive, /\}\s+draw\(\)\s+if \(!beat\) step\(\)/, "final input draws at once")
})

test("the progress feed clears itself once the diagram is done or failed", () => {
  const dom = readFileSync(new URL("../src/view/dom.ts", import.meta.url), "utf8")
  const finish = stream.slice(stream.indexOf("function finish("), stream.indexOf("// An edit (edit_diagram)"))
  assert.match(finish, /tick\(`✓ <b>Diagram ready<\/b>[^\n]*\n\s+settleTicker\(\)/)
  assert.match(onResult.slice(0, onResult.indexOf("const sc =")), /setStatus\("error"[^\n]*\n\s+settleTicker\(\)/)
  assert.match(dom, /export function settleTicker\(\) \{ settled = true; fadeLater\(\) \}/)
  assert.match(dom, /if \(settled\) fadeLater\(\)/, "later notices come and go")
  assert.match(dom, /ui\.ticker\.replaceChildren\(\)/)
  assert.match(finish, /if \(streamed\) tick\(`✓ <b>Diagram ready/, "only a view that watched the drawing announces it")
  assert.match(onResult, /if \(!streamed\) ui\.ticker\.replaceChildren\(\)\s+if \(sc\?\.file\) tick/, "a side panel or reload shows no progress lines")
})

test("the data-flow animation is called Animation and is off until the user turns it on", () => {
  const html = readFileSync(new URL("../src/view/view.html", import.meta.url), "utf8")
  const st = readFileSync(new URL("../src/view/state.ts", import.meta.url), "utf8")
  assert.match(html, /<button id="flow"[^>]*>Animation<\/button>/)
  assert.match(st, /flowOn: false,/)
})

test("controls stay clear of what the host draws over the frame (safe-area insets)", () => {
  const host = readFileSync(new URL("../src/view/host.ts", import.meta.url), "utf8")
  const css = readFileSync(new URL("../src/view/styles.css", import.meta.url), "utf8")
  assert.match(host, /setProperty\(`--safe-\$\{side\}`/)
  assert.match(css, /\.bar \{[^}]*calc\(10px \+ var\(--safe-right, 0px\)\)/)
  assert.match(css, /\.suggest \{[^}]*right: calc\(12px \+ var\(--safe-right, 0px\)\)/)
})

// A host whose own frame has the expand control lists only "inline"; a second, view-drawn button is then a duplicate.
test("the fullscreen button shows only where the host lets the view ask for fullscreen, and never as an empty box", () => {
  const host = readFileSync(new URL("../src/view/host.ts", import.meta.url), "utf8")
  const html = readFileSync(new URL("../src/view/view.html", import.meta.url), "utf8")
  assert.match(host, /if \(ctx\.availableDisplayModes\) ui\.fullscreen\.hidden = !ctx\.availableDisplayModes\.includes\("fullscreen"\)/)
  assert.match(html, /<button id="fullscreen"[^>]*><svg /, "an icon that needs no font glyph")
  assert.doesNotMatch(html + host, /[⤢⤡]/)
})

// Download opens a menu: the diagram as PNG, SVG or .drawio, each saved through the host (ui/download-file) where it
// saves files, or a download link on a page of its own.
test("Download offers PNG, SVG and .drawio, exported as drawn and saved through the host", () => {
  const html = readFileSync(new URL("../src/view/view.html", import.meta.url), "utf8")
  const view = readFileSync(new URL("../src/view/view.ts", import.meta.url), "utf8")
  const exporter = readFileSync(new URL("../src/view/export.ts", import.meta.url), "utf8")
  for (const format of ["png", "svg", "drawio"]) assert.match(html, new RegExp(`<button role="menuitem" data-format="${format}">`))
  assert.match(view, /if \(app\.getHostCapabilities\(\)\?\.downloadFile\) \{\s+const res = await app\.downloadFile\(/)
  assert.match(view, /mimeType: "image\/png", blob: await diagramPng\(picture\)/, "PNG goes as base64 data")
  assert.match(exporter, /filter\(\(g\) => g\.id !== "layer-flow"\)/, "no animation dots")
  assert.match(exporter, /classList\.remove\("hot"\)/, "no selection highlight")
  assert.match(exporter, /const GEOMETRY = \["x", "y", "width", "height"/, "CSS sizes become attributes")
  const host = readFileSync(new URL("../src/host/web/main.ts", import.meta.url), "utf8")
  assert.match(host, /Uint8Array\.from\(atob\(r\.blob/, "the local host saves binary files as bytes")
})