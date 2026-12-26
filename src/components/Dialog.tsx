import { X } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import styles from './Dialog.module.css'
import { Button, IconButton } from './ui.tsx'

/**
 * Modales Fenster auf Basis von <dialog>. Der Browser hält den Fokus im Fenster
 * und schließt mit Escape. Beim Schließen geht der Fokus zurück zum Auslöser.
 * Es hängt direkt am Dokument, damit es keine Farben der hellen Spielkarten erbt.
 */
export function Dialog({
  title,
  onClose,
  children,
  footer,
  size = 'auto',
}: {
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  size?: 'auto' | 'tall' | 'small'
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const close = useRef(onClose)
  const titleId = useId()

  useEffect(() => {
    close.current = onClose
  }, [onClose])

  useLayoutEffect(() => {
    const dialog = ref.current!
    const opener = document.activeElement
    if (!dialog.open) dialog.showModal()
    const cancel = (event: Event) => {
      event.preventDefault()
      close.current()
    }
    dialog.addEventListener('cancel', cancel)
    return () => {
      dialog.removeEventListener('cancel', cancel)
      dialog.close()
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
    }
  }, [])

  return createPortal(
    <dialog
      ref={ref}
      className={styles.dialog}
      data-size={size}
      aria-labelledby={titleId}
      onClick={(event) => {
        if (event.target === ref.current) onClose()
      }}
    >
      <div className={styles.panel}>
        <header className={styles.header}>
          <h2 id={titleId}>{title}</h2>
          <IconButton label="Schließen" onClick={onClose}>
            <X size={24} aria-hidden="true" />
          </IconButton>
        </header>
        <div className={styles.body}>{children}</div>
        {footer && <footer className={styles.footer}>{footer}</footer>}
      </div>
    </dialog>,
    document.body,
  )
}

/** Rückfrage mit sicherem Standardfokus auf der ungefährlichen Aktion. */
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}: {
  title: string
  children: ReactNode
  confirmLabel: string
  cancelLabel: string
  onConfirm: () => void
  onCancel: () => void
}) {
  const safe = useRef<HTMLButtonElement>(null)
  useEffect(() => safe.current?.focus(), [])
  return (
    <Dialog
      title={title}
      onClose={onCancel}
      size="small"
      footer={
        <>
          <Button ref={safe} variant="primary" wide onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button variant="danger" wide onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Dialog>
  )
}
