import { useState } from 'react';
import type { FormEvent } from 'react';

export type Compte = {
  id: number;
  prenom: string;
  nom: string;
  email: string;
  telephone?: string | null;
  type_compte: 'CLIENT' | 'ADMINISTRATEUR';
};

type Mode = 'connexion' | 'inscription';

export async function envoyerAuth(route: 'login' | 'register' | 'logout' | 'profil', donnees: object) {
  const reponse = await fetch(`/api/auth/${route}`, {
    method: route === 'profil' ? 'PUT' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(donnees),
  });
  if (!reponse.ok) {
    const erreur = await reponse.json().catch(() => null);
    throw new Error(typeof erreur?.message === 'string' && erreur.message
      ? erreur.message
      : 'Le service de compte est momentanément indisponible.');
  }
  return reponse;
}

export function Authentification({ mode, emailInitial, message, onSucces, dansFenetre = false }: {
  mode: Mode;
  emailInitial: string;
  message: string;
  onSucces: (compte: Compte) => void;
  dansFenetre?: boolean;
}) {
  const [erreur, setErreur] = useState('');
  const [enCours, setEnCours] = useState(false);
  const [motDePasseVisible, setMotDePasseVisible] = useState(false);
  const inscription = mode === 'inscription';
  const titre = inscription ? 'Créer un compte' : 'Se connecter';

  async function envoyer(evenement: FormEvent<HTMLFormElement>) {
    evenement.preventDefault();
    if (enCours) return;
    const formulaire = new FormData(evenement.currentTarget);
    setErreur('');
    setEnCours(true);
    try {
      const reponse = await envoyerAuth(inscription ? 'register' : 'login', Object.fromEntries(formulaire));
      const compte: Compte = await reponse.json();
      onSucces(compte);
    } catch (cause) {
      const messageErreur = cause instanceof Error && !(cause instanceof TypeError)
        ? cause.message
        : 'Connexion au serveur impossible. Réessaie.';
      setErreur(messageErreur);
    } finally {
      setEnCours(false);
    }
  }

  return (
    <section className="auth" aria-labelledby="titre-auth">
      {dansFenetre ? <h2 id="titre-auth">{inscription ? titre : 'Connexion'}</h2> : <h1 id="titre-auth">{titre}</h1>}
      {message && <p className="auth-succes" role="status">{message}</p>}
      <form onSubmit={envoyer}>
        {inscription && (
          <div className="champs-nom">
            <label>Prénom<input name="prenom" autoComplete="given-name" required autoFocus /></label>
            <label>Nom<input name="nom" autoComplete="family-name" required /></label>
          </div>
        )}
        <label>Adresse e-mail
          <input name="email" type="email" autoComplete="username" required maxLength={254}
            defaultValue={emailInitial} autoFocus={!inscription} />
        </label>
        {inscription && <label>Numéro de téléphone (facultatif)
          <input name="telephone" type="tel" autoComplete="tel" maxLength={30} />
        </label>}
        <div className="auth-mot-de-passe">
          <label>Mot de passe
            <input name="motDePasse" type={motDePasseVisible ? 'text' : 'password'} required minLength={inscription ? 8 : undefined}
              autoComplete={inscription ? 'new-password' : 'current-password'} />
          </label>
          {dansFenetre && <button type="button" className="auth-voir" aria-label="Afficher le mot de passe"
            aria-pressed={motDePasseVisible} onClick={() => setMotDePasseVisible(!motDePasseVisible)}>
            {motDePasseVisible ? 'Masquer' : 'Afficher'}
          </button>}
        </div>
        {erreur && <p className="auth-erreur" role="alert">{erreur}</p>}
        <button type="submit" disabled={enCours}>{enCours ? 'Envoi en cours…' : titre}</button>
      </form>
    </section>
  );
}
