import { useId } from 'react';
import type { ReactNode } from 'react';
import { IconeCompte } from './IconeCompte';

export function EtatVide({ illustration, titre, description, message, action }: {
  illustration: 'panier' | 'favoris';
  titre: string;
  description: string;
  message?: string;
  action?: ReactNode;
}) {
  const id = useId();
  return <section className={`etat-vide${action ? ' etat-vide-integre' : ''}`} aria-labelledby={id}>
    <div className={`etat-vide-illustration etat-vide-illustration-${illustration}`} aria-hidden="true">
      {illustration === 'panier' ? <><span /><span /><span /><span /></>
        : <div className="etat-vide-coeur"><IconeCompte nom="favoris" /></div>}
    </div>
    <h2 id={id}>{titre}</h2>
    <p>{description}</p>
    {message && <p className="etat-vide-message" role="status">{message}</p>}
    <div className="etat-vide-action">
      {action ?? <a className="fiche-action" href="/">Explorer les concerts</a>}
    </div>
  </section>;
}
