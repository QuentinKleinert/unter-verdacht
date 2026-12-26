/** Weg, ab dem die Karte aufgeht: clamp(64px, 24 % der Kartenhöhe, 124px). */
export function revealThreshold(cardHeight: number): number {
  return Math.min(124, Math.max(64, cardHeight * 0.24))
}

/** Unter die Ausgangslage lässt sich der Deckel nur zäh ziehen. */
export function rubberBand(overshoot: number): number {
  return (overshoot * 24) / (60 + 0.4 * Math.abs(overshoot))
}
