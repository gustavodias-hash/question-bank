"use client"

import * as React from "react"

type FocusHandlers = {
  onOpenAutoFocus?: (event: Event) => void
  onCloseAutoFocus?: (event: Event) => void
}

/**
 * Radix gives the focus back only to its own Trigger, and most dialogs here open from state.
 * Remembers what had the focus and returns to it, or to the page content when it is gone.
 * Do not put `autoFocus` on a field of the dialog: it takes the focus before this can see who had
 * it. Focus the field in `onOpenAutoFocus` instead.
 */
export function useDialogFocus({ onOpenAutoFocus, onCloseAutoFocus }: FocusHandlers) {
  const opener = React.useRef<HTMLElement | null>(null)
  return {
    onOpenAutoFocus(event: Event) {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      onOpenAutoFocus?.(event)
      if (event.defaultPrevented) return
      // Radix focuses Cancel; while it is disabled the focus would stay behind the dialog.
      const content = event.currentTarget as HTMLElement
      if (content.querySelector("[data-slot=alert-dialog-cancel]:disabled")) {
        event.preventDefault()
        content.focus()
      }
    },
    onCloseAutoFocus(event: Event) {
      onCloseAutoFocus?.(event)
      if (event.defaultPrevented) return
      event.preventDefault()
      // The page may have moved the focus already, for example to the item after a deleted one.
      if (document.activeElement && document.activeElement !== document.body) return
      const target = opener.current
      if (target?.isConnected && target !== document.body) target.focus()
      if (document.activeElement === document.body) document.getElementById("conteudo")?.focus({ preventScroll: true })
    },
  }
}
