/** Neutrales Zeitsignal. Es erklingt nur bei eingeschaltetem Ton und nie rollenabhängig. */
let context: AudioContext | null = null

/** Browser erlauben Ton erst nach einer Berührung. Deshalb beim Start der Uhr vorbereiten. */
export function primeSound(): void {
  try {
    context ??= new AudioContext()
    void context.resume()
  } catch {
    context = null
  }
}

export function playTimeUp(): void {
  if (!context || context.state !== 'running') return
  const start = context.currentTime
  ;[587.33, 440, 587.33].forEach((frequency, i) => {
    const oscillator = context!.createOscillator()
    const gain = context!.createGain()
    const at = start + i * 0.28
    oscillator.type = 'triangle'
    oscillator.frequency.value = frequency
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(0.35, at + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.26)
    oscillator.connect(gain).connect(context!.destination)
    oscillator.start(at)
    oscillator.stop(at + 0.28)
  })
}
