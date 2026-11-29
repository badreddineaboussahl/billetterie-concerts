import { useState } from 'react';
import type { FormEvent } from 'react';
import { envoyerAuth } from './Authentification';
import type { Compte } from './Authentification';
import { IconeCompte } from './IconeCompte';

export function ProfilClient({ compte, actualiser }: {
  compte: Compte; actualiser: (profil: Compte) => void;
}) {
  const [email, setEmail] = useState(compte.email);
  const [edition, setEdition] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState('');
  const [confirme, setConfirme] = useState(false);
  const emailModifie = email.trim().toLowerCase() !== compte.email;

  function afficherEdition(active: boolean) {
    setEmail(compte.email);
    setErreur('');
    setConfirme(false);
    setEdition(active);
  }

  async function enregistrer(evenement: FormEvent<HTMLFormElement>) {
    evenement.preventDefault();
    if (enCours) return;
    const champs = new FormData(evenement.currentTarget);
    setEnCours(true);
    setErreur('');
    setConfirme(false);
    try {
      const reponse = await envoyerAuth('profil', Object.fromEntries(champs));
      const profil: Compte = await reponse.json();
      setEmail(profil.email);
      actualiser(profil);
      setConfirme(true);
      setEdition(false);
    } catch (cause) {
      setErreur(cause instanceof Error && !(cause instanceof TypeError)
        ? cause.message : 'Impossible de joindre le serveur. Réessaie.');
    } finally {
      setEnCours(false);
    }
  }

  return <section className="auth profil-client" aria-label="Mon profil">
    <div className="profil-avatar"><IconeCompte nom="profil" /></div>
    {confirme && <p className="auth-succes" role="status">Profil enregistré.</p>}
    {!edition ? <>
      <dl className="profil-donnees">
        <div><dt>Prénom</dt><dd>{compte.prenom}</dd></div>
        <div><dt>Nom</dt><dd>{compte.nom}</dd></div>
        <div><dt>Adresse e-mail</dt><dd>{compte.email}</dd></div>
        <div><dt>Numéro de téléphone</dt><dd>{compte.telephone || 'Non renseigné'}</dd></div>
      </dl>
      <button className="profil-modifier" type="button" onClick={() => afficherEdition(true)}>Modifier</button>
    </> : <form onSubmit={enregistrer}>
      <div className="champs-nom">
        <label>Prénom<input name="prenom" autoComplete="given-name" defaultValue={compte.prenom} maxLength={100} required autoFocus /></label>
        <label>Nom<input name="nom" autoComplete="family-name" defaultValue={compte.nom} maxLength={100} required /></label>
      </div>
      <label>Adresse e-mail<input name="email" type="email" autoComplete="email" value={email}
        onChange={(evenement) => setEmail(evenement.target.value)} maxLength={254} required /></label>
      <label>Numéro de téléphone<input name="telephone" type="tel" autoComplete="tel"
        defaultValue={compte.telephone ?? ''} maxLength={30} /></label>
      {emailModifie && <label>Mot de passe actuel pour confirmer le changement d’e-mail
        <input name="motDePasseActuel" type="password" autoComplete="current-password" required />
      </label>}
      {erreur && <p className="auth-erreur" role="alert">{erreur}</p>}
      <div className="profil-actions">
        <button type="submit" disabled={enCours}>{enCours ? 'Enregistrement…' : 'Enregistrer les modifications'}</button>
        <button className="bouton-secondaire" type="button" disabled={enCours} onClick={() => afficherEdition(false)}>Annuler</button>
      </div>
    </form>}
  </section>;
}
