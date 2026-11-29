import { useEffect, useRef, useState } from 'react';
import { Authentification } from './Authentification';
import type { Compte } from './Authentification';

type Props = {
  concertId: string;
  compte: Compte | null;
  sessionEnCours: boolean;
  connecter: (compte: Compte) => void;
};

export function FavoriConcert({ concertId, compte, sessionEnCours, connecter }: Props) {
  const url = `/api/favoris/${concertId}`;
  const clientId = compte?.type_compte === 'CLIENT' ? compte.id : null;
  const [etat, setEtat] = useState<{ clientId: number; favori: boolean } | null>(null);
  const [erreur, setErreur] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [enCours, setEnCours] = useState(false);
  const [mode, setMode] = useState<'connexion' | 'inscription' | null>(null);
  const [emailInscrit, setEmailInscrit] = useState('');
  const fenetre = useRef<HTMLDialogElement>(null);
  const coeur = useRef<HTMLButtonElement>(null);
  const favori = clientId !== null && etat?.clientId === clientId && etat.favori;

  useEffect(() => {
    if (clientId === null) {
      setEtat(null);
      setConfirmation('');
      setErreur('');
      return;
    }
    const controle = new AbortController();
    fetch(url, { signal: controle.signal })
      .then(async (reponse) => {
        if (!reponse.ok) throw new Error();
        const { favori }: { favori: boolean } = await reponse.json();
        if (!controle.signal.aborted) setEtat((actuel) => actuel?.clientId === clientId ? actuel : { clientId, favori });
      })
      .catch(() => {
        if (!controle.signal.aborted) setErreur('Impossible de lire tes favoris. Réessaie.');
      });
    return () => controle.abort();
  }, [clientId, url]);

  useEffect(() => {
    const dialogue = fenetre.current;
    if (mode && dialogue && !dialogue.open) dialogue.showModal();
  }, [mode]);

  function demanderConnexion() {
    setEmailInscrit('');
    setMode('connexion');
  }

  async function modifier(ajouter: boolean, id: number) {
    setEnCours(true);
    setErreur('');
    setConfirmation('');
    try {
      const reponse = await fetch(url, ajouter
        ? { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{}' }
        : { method: 'DELETE' });
      if (reponse.status === 401) {
        demanderConnexion();
      } else if (reponse.ok) {
        setEtat({ clientId: id, favori: ajouter });
        setConfirmation(ajouter ? 'Concert ajouté à tes favoris.' : 'Concert retiré de tes favoris.');
      } else {
        throw new Error();
      }
    } catch {
      setErreur('Impossible de modifier tes favoris. Réessaie.');
    } finally {
      setEnCours(false);
    }
  }

  function cliquer() {
    if (clientId !== null) {
      void modifier(!favori, clientId);
    } else if (!compte) {
      demanderConnexion();
    } else {
      setErreur('Connecte-toi avec un compte client pour ajouter ce concert à tes favoris.');
    }
  }

  return <>
    <button ref={coeur} type="button" className="fiche-favori"
      aria-label={favori ? 'Retirer des favoris' : 'Ajouter aux favoris'}
      aria-pressed={favori} disabled={sessionEnCours || enCours || (clientId !== null && etat?.clientId !== clientId && !erreur)}
      onClick={cliquer}>
      <svg viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" strokeWidth="1.8"
        fill={favori ? 'currentColor' : 'none'} strokeLinejoin="round">
        <path d="M12 21 3.9 13a5.2 5.2 0 0 1 7.4-7.4l.7.7.7-.7a5.2 5.2 0 0 1 7.4 7.4Z" />
      </svg>
    </button>
    {erreur && <p className="fiche-favori-message" role="alert">{erreur}</p>}
    {confirmation && <p className="fiche-favori-message" role="status">{confirmation}</p>}
    <dialog ref={fenetre} className="fenetre-favori" aria-labelledby="titre-auth"
      onClose={() => { setMode(null); coeur.current?.focus(); }}
      onClick={(evenement) => {
        if (evenement.target === evenement.currentTarget) fenetre.current?.close();
      }}>
      {mode && <div className="fenetre-favori-interieur">
        <button type="button" className="fenetre-fermer" aria-label="Fermer la fenêtre" onClick={() => fenetre.current?.close()}>×</button>
        <Authentification key={mode} mode={mode} emailInitial={emailInscrit} dansFenetre
          message={emailInscrit ? 'Compte créé. Connecte-toi pour ajouter ce concert.' : ''}
          onSucces={(profil) => {
            if (mode === 'inscription') {
              setEmailInscrit(profil.email);
              setMode('connexion');
              return;
            }
            fenetre.current?.close();
            connecter(profil);
            if (profil.type_compte === 'CLIENT') void modifier(true, profil.id);
          }} />
        <p className="fenetre-favori-pied">
          {mode === 'connexion' ? 'Tu n’as pas de compte ?' : 'Tu as déjà un compte ?'}{' '}
          <button type="button" onClick={() => setMode(mode === 'connexion' ? 'inscription' : 'connexion')}>
            {mode === 'connexion' ? 'S’inscrire' : 'Se connecter'}
          </button>
        </p>
      </div>}
    </dialog>
  </>;
}
