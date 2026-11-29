import { useEffect, useId, useRef } from 'react';
import type { FormEvent, ReactNode } from 'react';
import type { Compte } from './Authentification';
import './remboursement.css';

export const questionsRemboursement = [
  ['confirmationAchat', 'As-tu la confirmation d’achat ?'],
  ['conditionsLues', 'As-tu lu les conditions de remboursement ci-dessus ?'],
  ['eligible', 'Penses-tu remplir ces conditions ?'],
] as const;

export type DonneesRemboursement = {
  prenom: string; nom: string; email: string; motif: string;
  confirmationAchat: boolean; conditionsLues: boolean; eligible: boolean;
  montant: string; commentaire: string; consentement: boolean;
};

const dateCasablanca = new Intl.DateTimeFormat('fr-MA', {
  year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Africa/Casablanca',
});
const prixMAD = new Intl.NumberFormat('fr-MA', { style: 'currency', currency: 'MAD' });
export function dateRemboursement(valeur: string | Date) {
  return dateCasablanca.format(new Date(valeur));
}

export function FenetreRemboursement({ titre, fermer, occupe, enfants }: {
  titre: string; fermer: () => void; occupe: boolean; enfants: ReactNode;
}) {
  const identifiant = useId();
  const fenetre = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialogue = fenetre.current;
    dialogue?.showModal();
    return () => dialogue?.close();
  }, []);

  return <dialog className="fenetre-remboursement" ref={fenetre} aria-labelledby={identifiant}
    onCancel={(e) => { e.preventDefault(); if (!occupe) fermer(); }}>
    <div className="remboursement-entete">
      <h2 id={identifiant}>{titre}</h2>
      <button type="button" className="bouton-secondaire" aria-label="Fermer le formulaire"
        disabled={occupe} onClick={fermer}>×</button>
    </div>
    {enfants}
  </dialog>;
}

export function FormulaireRemboursement({ compte, billet, fermer, envoyer, occupe, erreur }: {
  compte: Compte;
  billet: { concert: string; zone: string; numero: string; prix: number; achatLe: string };
  fermer: () => void;
  envoyer: (donnees: DonneesRemboursement) => void;
  occupe: boolean;
  erreur: string;
}) {
  function soumettre(evenement: FormEvent<HTMLFormElement>) {
    evenement.preventDefault();
    const champs = new FormData(evenement.currentTarget);
    const lire = (nom: string) => String(champs.get(nom) ?? '').trim();
    envoyer({
      prenom: lire('prenom'), nom: lire('nom'), email: lire('email'), motif: lire('motif'),
      confirmationAchat: lire('confirmationAchat') === 'oui',
      conditionsLues: lire('conditionsLues') === 'oui', eligible: lire('eligible') === 'oui',
      montant: lire('montant'), commentaire: lire('commentaire'), consentement: champs.has('consentement'),
    });
  }

  return <FenetreRemboursement titre="Formulaire de demande de remboursement" fermer={fermer} occupe={occupe} enfants={
    <form className="remboursement-formulaire" onSubmit={soumettre}>
      <fieldset className="remboursement-champs" disabled={occupe}>
        <div className="remboursement-grille">
          <label>Prénom<input name="prenom" autoComplete="given-name" defaultValue={compte.prenom} maxLength={100} required /></label>
          <label>Nom<input name="nom" autoComplete="family-name" defaultValue={compte.nom} maxLength={100} required /></label>
          <label className="remboursement-large">E-mail<input name="email" type="email" autoComplete="email"
            defaultValue={compte.email} maxLength={254} required /></label>
          <label>Date d’achat<input readOnly value={dateRemboursement(billet.achatLe)} /></label>
          <label>Date de la demande<input readOnly value={dateRemboursement(new Date())} /></label>
          <label>Nom du billet<input readOnly value={`${billet.concert} · ${billet.zone}`} /></label>
          <label>Référence du billet<input readOnly value={billet.numero} /></label>
          <label className="remboursement-large">Motif du remboursement
            <select name="motif" required defaultValue="">
              <option value="" disabled>Choisir un motif</option>
              <option>Je ne peux plus assister au concert</option>
              <option>Erreur lors de l’achat</option>
              <option>Changement concernant le concert</option>
              <option>Autre motif</option>
            </select>
          </label>
        </div>
        <p className="remboursement-conditions"><strong>Conditions de la demande.</strong> Tu peux envoyer la demande avant le début du concert,
          pour un montant au plus égal au prix payé. L’envoi annule le billet et libère la place immédiatement.
          En cas de refus du remboursement, le billet reste annulé.</p>
        <div className="remboursement-questions">
          <h3>Réponds aux trois questions</h3>
          {questionsRemboursement.map(([nom, question]) => <fieldset key={nom}>
            <legend>{question}</legend>
            <label><input type="radio" name={nom} value="oui" required /> Oui</label>
            <label><input type="radio" name={nom} value="non" required /> Non</label>
          </fieldset>)}
        </div>
        <div className="remboursement-grille">
          <label>Montant demandé (MAD)
            <input name="montant" type="number" inputMode="decimal" step="0.01"
              min={billet.prix > 0 ? 0.01 : 0} max={billet.prix} required aria-describedby="remboursement-prix" />
            <small id="remboursement-prix">Prix payé {prixMAD.format(billet.prix)}</small>
          </label>
          <label className="remboursement-large">Commentaire (facultatif)<textarea name="commentaire" maxLength={2000} rows={3} /></label>
        </div>
        <label className="remboursement-consentement"><input name="consentement" type="checkbox" required />
          J’accepte l’annulation définitive du billet et, si la demande est acceptée, un remboursement simulé sur le moyen de paiement d’origine.
        </label>
      </fieldset>
      {erreur && <p className="auth-erreur" role="alert">{erreur}</p>}
      <div className="remboursement-actions">
        <button type="button" className="bouton-secondaire" disabled={occupe} onClick={fermer}>Fermer</button>
        <button type="submit" disabled={occupe}>{occupe ? 'Envoi…' : 'Soumettre la demande'}</button>
      </div>
    </form>
  } />;
}
