import styles from './Wordmark.module.css'

/** Zwei angeschnittene Papierformen, die einander misstrauisch ansehen. */
export function Eyes({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 100 74" aria-hidden="true" focusable="false">
      <path d="M5 15 53 4l7 47-49 9Z" fill="#fff8ea" />
      <path d="M15 27.5 31 24a8.4 8.4 0 0 1-16 3.5Z" fill="#102b30" />
      <path d="M36 23 52 19.500a8.400 8.400 0 0 1-16 3.500Z" fill="#102b30" />
      <circle cx="27.300" cy="27.400" r="2.500" fill="#fff8ea" />
      <circle cx="48.300" cy="22.900" r="2.500" fill="#fff8ea" />
      <path d="m47 25 47-5 2 46-45 5Z" fill="#102b30" />
      <path d="m50 28 41-4.500 2 39.500-39.500 4.500Z" fill="#ffd166" />
      <path d="m56 40.500 14-1.500a7.200 7.200 0 0 1-14 1.500Z" fill="#102b30" />
      <path d="m74 38.500 14-1.500a7.200 7.200 0 0 1-14 1.500Z" fill="#102b30" />
      <circle cx="60.200" cy="42.300" r="2.200" fill="#ffd166" />
      <circle cx="78.200" cy="40.300" r="2.200" fill="#ffd166" />
    </svg>
  )
}

export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <span className={styles.mark} data-compact={compact || undefined}>
      <Eyes className={styles.eyes} />
      <span className={styles.text}>
        <span className={styles.small}>Unter</span> <span className={styles.big}>Verdacht!</span>
      </span>
    </span>
  )
}
