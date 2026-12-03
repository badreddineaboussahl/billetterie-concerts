import { useState } from 'react';
import { lienBillet } from './RecuPaiement';

export type BilletAssistant = {
  reference: string; concertId: number; concert: string; lieu: string; date: string;
  zone: string; prix: string; statut: string; remboursement: string | null;
  telechargeable: boolean; concertAccessible: boolean; aPhoto: boolean;
};

export function estBilletAssistant(valeur: unknown): valeur is BilletAssistant {
  if (!valeur || typeof valeur !== 'object') return false;
  const b = valeur as Record<string, unknown>;
  return typeof b.reference === 'string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(b.reference)
    && Number.isSafeInteger(b.concertId) && Number(b.concertId) > 0
    && typeof b.concert === 'string' && typeof b.lieu === 'string' && typeof b.zone === 'string'
    && typeof b.date === 'string' && !Number.isNaN(Date.parse(b.date))
    && typeof b.prix === 'string' && Number.isFinite(Number(b.prix)) && Number(b.prix) >= 0
    && typeof b.statut === 'string' && typeof b.telechargeable === 'boolean'
    && typeof b.concertAccessible === 'boolean';
}

const dateBillet = new Intl.DateTimeFormat('fr-MA', { day: 'numeric', month: 'short', year: 'numeric',
  hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' });
const prixBillet = new Intl.NumberFormat('fr-MA', { style: 'currency', currency: 'MAD' });

export function AssistantMesBillets({ billets }: { billets: BilletAssistant[] }) {
  const [limite, setLimite] = useState(4);
  return <div className="assistant-billets" aria-label="Tes billets">
    {billets.slice(0, limite).map((billet) => <article className="assistant-billet" key={billet.reference}>
      <div className="assistant-billet-entete"><span>TON BILLET</span>
        <span className={`assistant-billet-statut ${billet.statut === 'EMIS' ? '' : 'assistant-billet-annule'}`}>
          {billet.statut === 'EMIS' ? 'Émis' : 'Annulé'}
        </span>
      </div>
      <h3>{billet.concert}</h3>
      <time dateTime={billet.date}>{dateBillet.format(new Date(billet.date))}</time>
      <p className="assistant-billet-lieu">{billet.lieu}</p>
      <div className="assistant-billet-talon">
        <span>{billet.zone}</span><strong>{prixBillet.format(Number(billet.prix))}</strong>
      </div>
      <p className="assistant-billet-reference"><span>Référence</span><code>{billet.reference}</code></p>
      {billet.remboursement && <p className="assistant-billet-suivi">
        {billet.remboursement === 'ACCEPTE' ? 'Remboursement accepté' : billet.remboursement === 'REFUSE'
          ? 'Remboursement refusé' : 'Remboursement en attente'}
      </p>}
      <div className="assistant-billet-actions">
        {billet.telechargeable && billet.statut === 'EMIS' && <a className="assistant-billet-pdf" href={lienBillet(billet.reference)}
          download aria-label={`Télécharger le PDF de ${billet.concert}, billet ${billet.reference}`}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 3v12m-4-4 4 4 4-4M5 16v5h14v-5" />
          </svg>Télécharger le PDF
        </a>}
        {billet.concertAccessible && <a href={`/concerts/${billet.concertId}`}>Voir le concert</a>}
      </div>
    </article>)}
    {limite < billets.length && <button type="button" className="assistant-billets-plus" onClick={() => setLimite((n) => n + 4)}>
      Afficher les billets suivants ({billets.length - limite})
    </button>}
    <a className="assistant-billets-tous" href="/billets">Ouvrir Mes billets →</a>
  </div>;
}
