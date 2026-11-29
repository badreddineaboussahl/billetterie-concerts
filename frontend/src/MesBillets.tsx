import { useEffect, useState } from 'react';
import { lienBillet } from './RecuPaiement';
import type { Compte } from './Authentification';
import { FormulaireRemboursement } from './FormulaireRemboursement';
import type { DonneesRemboursement } from './FormulaireRemboursement';
import { IconeCompte } from './IconeCompte';
import { LogoTickVibe } from './Informations';
import './mes-billets.css';

type Remboursement = 'EN_ATTENTE' | 'ACCEPTE' | 'REFUSE';
type Billet = { concert: string; lieu: string; date: string; zone: string; numero: string; prix: number;
  statut: string; annulable: boolean; remboursement: Remboursement | null; achatLe: string };

const prixMAD = new Intl.NumberFormat('fr-MA', { style: 'currency', currency: 'MAD' });
const dateConcert = new Intl.DateTimeFormat('fr-MA', {
  dateStyle: 'long', timeStyle: 'short', timeZone: 'Africa/Casablanca',
});

export function MesBillets({ compte }: { compte: Compte }) {
  const [billets, setBillets] = useState<Billet[] | null>(null);
  const [erreur, setErreur] = useState('');
  const [essai, setEssai] = useState(0);
  const [billetChoisi, setBilletChoisi] = useState<Billet | null>(null);
  const [annulation, setAnnulation] = useState(false);
  const [erreurAnnulation, setErreurAnnulation] = useState('');

  useEffect(() => {
    const controle = new AbortController();
    fetch('/api/achats/billets', { signal: controle.signal })
      .then(async (reponse) => {
        if (!reponse.ok) throw new Error();
        const resultat: Billet[] = await reponse.json();
        if (!controle.signal.aborted) setBillets(resultat);
      })
      .catch(() => {
        if (!controle.signal.aborted) setErreur('Impossible de charger tes billets.');
      });
    return () => controle.abort();
  }, [essai]);

  async function annuler(billet: Billet, donnees: DonneesRemboursement) {
    if (annulation) return;
    setAnnulation(true);
    setErreurAnnulation('');
    try {
      const reponse = await fetch(`/api/achats/billets/${billet.numero}/annuler`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(donnees),
      });
      if (!reponse.ok) {
        if (reponse.status === 400) throw new Error('Vérifie les champs du formulaire et le montant demandé.');
        if (reponse.status === 409) throw new Error('Ce billet ne peut plus être annulé.');
        throw new Error('Impossible d’envoyer la demande. Réessaie.');
      }
      const resultat: Pick<Billet, 'statut' | 'remboursement'> = await reponse.json();
      setBillets((actuels) => actuels?.map((ligne) => ligne.numero === billet.numero
        ? { ...ligne, ...resultat, annulable: false } : ligne) ?? null);
      setBilletChoisi(null);
    } catch (cause) {
      setErreurAnnulation(cause instanceof Error && !(cause instanceof TypeError)
        ? cause.message : 'Impossible de joindre le serveur.');
    } finally {
      setAnnulation(false);
    }
  }

  return <section className="mes-billets" aria-labelledby="titre-billets">
    <header className="mes-billets-entete">
      <span className="mes-billets-icone" aria-hidden="true"><IconeCompte nom="billets" /></span>
      <h1 id="titre-billets">Mes billets</h1>
    </header>
    {billetChoisi && <FormulaireRemboursement compte={compte} billet={billetChoisi}
      fermer={() => setBilletChoisi(null)} envoyer={(donnees) => void annuler(billetChoisi, donnees)}
      occupe={annulation} erreur={erreurAnnulation} />}
    {erreur ? <>
      <p className="auth-erreur" role="alert">{erreur}</p>
      <button type="button" onClick={() => { setErreur(''); setEssai(essai + 1); }}>Réessayer</button>
    </> : billets === null ? <p className="mes-billets-etat" role="status">Chargement de tes billets…</p>
      : billets.length === 0 ? <div className="mes-billets-etat">
        <p>Tu n’as encore aucun billet.</p>
        <a href="/">Voir les concerts</a>
      </div> : <ul className="billets-liste" role="list">{billets.map((billet) => <li key={billet.numero}>
        <article className={`billet-visuel ${billet.statut === 'EMIS' ? '' : 'billet-annule'}`}>
          <div className="billet-corps">
            <div className="billet-identite">
              <LogoTickVibe />
              <div className="billet-statut" role="status">
                {billet.statut === 'EMIS' ? 'Billet émis' : 'Billet annulé'}
              </div>
            </div>
            <h2>{billet.concert}</h2>
            <p className="billet-date"><time dateTime={billet.date}>{dateConcert.format(new Date(billet.date))}</time></p>
            <p className="billet-lieu">{billet.lieu}</p>
            {billet.statut === 'EMIS' ? <div className="billet-actions">
              <a className="fiche-action billet-action" href={lienBillet(billet.numero)} download
                aria-label={`Télécharger le billet ${billet.numero} (PDF)`}>Télécharger le billet (PDF)</a>
              {billet.annulable && <button type="button" className="bouton-secondaire billet-action"
                onClick={() => { setErreurAnnulation(''); setBilletChoisi(billet); }}>
                Annuler et demander le remboursement
              </button>}
            </div> : <div className="billet-suivi" role="status">
              {billet.remboursement === 'EN_ATTENTE' && <div>Demande de remboursement en attente</div>}
              {billet.remboursement === 'ACCEPTE' && <div>Remboursement simulé accepté</div>}
              {billet.remboursement === 'REFUSE' && <div>Demande de remboursement refusée</div>}
            </div>}
          </div>
          <dl className="billet-talon">
            <div className="billet-zone"><dt>Zone</dt><dd>{billet.zone}</dd></div>
            <div className="billet-prix"><dt>Prix payé</dt><dd>{prixMAD.format(billet.prix)}</dd></div>
            <div className="billet-reference"><dt>Référence du billet</dt><dd>{billet.numero}</dd></div>
          </dl>
        </article>
      </li>)}</ul>}
  </section>;
}
