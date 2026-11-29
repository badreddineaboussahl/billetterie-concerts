export function IconeCompte({ nom }: { nom: 'profil' | 'favoris' | 'panier' | 'billets' | 'notification' }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {nom === 'profil' ? <>
      <circle cx="12" cy="7.5" r="3.5" />
      <path d="M4.5 21v-2a4 4 0 0 1 4-4h7a4 4 0 0 1 4 4v2" />
    </> : nom === 'panier' ? <>
      <path d="M2 4h3l2.5 11h11l2-8H6" />
      <circle cx="9" cy="20" r="1" /><circle cx="18" cy="20" r="1" />
    </> : nom === 'billets' ? <path d="M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4V6Zm12 3v1m0 4v1" />
    : nom === 'notification' ? <path d="M18 8a6 6 0 0 0-12 0c0 6-3 7-3 9h18c0-2-3-3-3-9M10 21h4" />
    : <path d="M20.8 5.8a5 5 0 0 0-7.1 0L12 7.5l-1.7-1.7a5 5 0 0 0-7.1 7.1L12 21l8.8-8.1a5 5 0 0 0 0-7.1Z" />}
  </svg>;
}
