// Overlays render outside the page's own tree: into one element of the kit's own, so its styles (all scoped to
// `[data-ui]`) reach them.
let root: HTMLElement | undefined

export function portalRoot(): HTMLElement {
  if (!root?.isConnected) {
    root = document.createElement("div")
    root.dataset.ui = ""
    document.body.append(root)
  }
  return root
}
