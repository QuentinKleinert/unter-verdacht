/** Verbindet Klassennamen und lässt leere Werte weg. */
export const cx = (...names: (string | false | null | undefined)[]) =>
  names.filter(Boolean).join(' ')
