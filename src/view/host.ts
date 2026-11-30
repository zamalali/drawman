// The MCP Apps connection to the host and how its theme, fonts and display mode are applied.
import { App, applyDocumentTheme, applyHostFonts, applyHostStyleVariables } from "@modelcontextprotocol/ext-apps"
import type { McpUiHostContext } from "@modelcontextprotocol/ext-apps"
import { ui } from "./dom.js"

export const app = new App({ name: "drawman", version: "0.1.0" }, { availableDisplayModes: ["inline", "fullscreen"] })

export function applyContext(ctx: McpUiHostContext | undefined) {
  if (!ctx) return
  if (ctx.theme) applyDocumentTheme(ctx.theme)
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables)
  if (ctx.styles?.css?.fonts) applyHostFonts(ctx.styles.css.fonts)
  if (ctx.displayMode) document.documentElement.dataset.display = ctx.displayMode
  // Offered only where the host lets the view ask for it; a host that lists only inline (its own frame has the
  // expand control) would otherwise show two. Hosts that list no modes keep the button.
  if (ctx.availableDisplayModes) ui.fullscreen.hidden = !ctx.availableDisplayModes.includes("fullscreen")
  if (ctx.safeAreaInsets) {
    for (const side of ["top", "right", "bottom", "left"] as const) {
      const v = Number(ctx.safeAreaInsets[side])
      document.documentElement.style.setProperty(`--safe-${side}`, `${Number.isFinite(v) && v > 0 ? Math.min(v, 200) : 0}px`)
    }
  }
  const dims = ctx.containerDimensions as { height?: number; maxHeight?: number } | undefined
  const app = document.getElementById("app")!
  if (dims && typeof dims.height === "number") app.style.height = "100vh"
  else app.style.height = `${Math.min(dims?.maxHeight ?? 620, 620)}px`
}
