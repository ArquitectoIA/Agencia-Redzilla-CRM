/** [1] Logos de los canales (dibujados en SVG, sin imágenes externas). */
interface IconoProps {
  className?: string;
}

export function IconoWhatsApp({ className }: IconoProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-label="WhatsApp" role="img">
      <path d="M12 1.5a10.5 10.5 0 0 0-9 15.9L1.6 22.4l5.2-1.4A10.5 10.5 0 1 0 12 1.5Z" fill="#25D366" />
      <g transform="translate(5.4 5.4) scale(0.55)">
        <path
          d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"
          fill="#fff"
        />
      </g>
    </svg>
  );
}

export function IconoInstagram({ className }: IconoProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-label="Instagram" role="img">
      <defs>
        <linearGradient id="ig-grad" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#feda75" />
          <stop offset="0.3" stopColor="#fa7e1e" />
          <stop offset="0.55" stopColor="#d62976" />
          <stop offset="0.8" stopColor="#962fbf" />
          <stop offset="1" stopColor="#4f5bd5" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="20" height="20" rx="6" fill="url(#ig-grad)" />
      <rect x="6.5" y="6.5" width="11" height="11" rx="3.6" fill="none" stroke="#fff" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="2.6" fill="none" stroke="#fff" strokeWidth="1.8" />
      <circle cx="16.3" cy="7.7" r="0.9" fill="#fff" />
    </svg>
  );
}

export function IconoMessenger({ className }: IconoProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-label="Messenger" role="img">
      <defs>
        <linearGradient id="ms-grad" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#0a7cff" />
          <stop offset="1" stopColor="#00b2ff" />
        </linearGradient>
      </defs>
      <path d="M12 2C6.5 2 2 6.2 2 11.4c0 2.9 1.4 5.4 3.6 7.1V22l3.3-1.8c.9.2 1.9.4 3.1.4 5.5 0 10-4.2 10-9.4S17.5 2 12 2Z" fill="url(#ms-grad)" />
      <path d="m5.8 14.2 3.5-5.5 2.7 2.7 3.1-2.7-3.5 5.5-2.7-2.7Z" fill="#fff" />
    </svg>
  );
}

/** [C-5] Logo de Google (Gmail). */
export function IconoGoogle({ className }: IconoProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-label="Google" role="img">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4" />
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
    </svg>
  );
}

/** [C-5] Logo de Facebook. */
export function IconoFacebook({ className }: IconoProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-label="Facebook" role="img">
      <path
        d="M24 12.07C24 5.41 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.04V9.41c0-3.02 1.8-4.7 4.54-4.7 1.31 0 2.68.24 2.68.24v2.97h-1.5c-1.5 0-1.96.93-1.96 1.89v2.26h3.32l-.53 3.5h-2.8V24C19.62 23.1 24 18.1 24 12.07"
        fill="#1877F2"
      />
    </svg>
  );
}
