import type { RefObject } from 'react';

export type Recu = {
  id: string;
  datePaiement: string | null;
  methode: string | null;
  montant: number;
  billets: { concert: string; zone: string; numero: string; prix: number }[];
};

const prix = new Intl.NumberFormat('fr-MA', { style: 'currency', currency: 'MAD' });
const date = new Intl.DateTimeFormat('fr-MA', {
  dateStyle: 'long', timeStyle: 'short', timeZone: 'Africa/Casablanca',
});
const methodes: Record<string, string> = {
  SIMULE_VISA: 'Visa virtuelle',
  SIMULE_MASTERCARD: 'Mastercard virtuelle',
};

export function lienBillet(numero: string) {
  return `/api/achats/billets/${encodeURIComponent(numero)}/pdf`;
}

export function RecuPaiement({ recu, titre, integre }: {
  recu: Recu; titre: RefObject<HTMLHeadingElement | null>; integre: boolean;
}) {
  const unique = recu.billets.length === 1;
  const billet = recu.billets[0];
  const montant = recu.montant ?? recu.billets.reduce((total, ligne) => total + ligne.prix, 0);
  return <section className="fiche-section recu-paiement" id={integre ? 'zones' : undefined}
    aria-labelledby="titre-panier">
    <span className="recu-validation" aria-hidden="true">✓</span>
    <h1 id="titre-panier" ref={titre} tabIndex={-1}>Achat réussi</h1>
    <p>Montant du paiement simulé <strong>{prix.format(montant)}</strong></p>
    <dl className="recu-infos">
      <div><dt>Référence de l’achat</dt><dd>{recu.id}</dd></div>
      {unique && <div><dt>Référence du billet</dt><dd>{billet.numero}</dd></div>}
      {recu.datePaiement && <div><dt>Date et heure du paiement</dt>
        <dd><time dateTime={recu.datePaiement}>{date.format(new Date(recu.datePaiement))}</time></dd></div>}
      <div><dt>Moyen de paiement</dt><dd>{methodes[recu.methode ?? ''] ?? 'Paiement simulé'}</dd></div>
    </dl>
    {unique ? <a className="fiche-action recu-telecharger" href={lienBillet(billet.numero)} download>
      Télécharger le billet (PDF)
    </a> : <ul className="panier-lignes recu-billets">{recu.billets.map((ligne) => <li key={ligne.numero}>
      <div><strong>{ligne.concert}</strong><br />{ligne.zone} · {prix.format(ligne.prix)}<br /><small>{ligne.numero}</small></div>
      <a className="fiche-action" href={lienBillet(ligne.numero)} download
        aria-label={`Télécharger le billet ${ligne.numero} (PDF)`}>Télécharger le billet (PDF)</a>
    </li>)}</ul>}
    <div className="recu-liens"><a href="/billets">Mes billets</a><a href="/">Retour au catalogue</a></div>
  </section>;
}
