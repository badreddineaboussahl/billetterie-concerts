import { useEffect, useRef, useState } from 'react';
import type { Compte } from './Authentification';
import { RecuPaiement } from './RecuPaiement';
import type { Recu } from './RecuPaiement';
import { evenementNotifications } from './Notifications';
import { EtatVide } from './EtatVide';

export type LignePanier = { concertId: number; titre: string; zone: string; quantite: number; prix: number };
export type Panier = { id: string; lignes: LignePanier[] };
type Carte = 'VISA' | 'MASTERCARD';

const cartesTest: Record<Carte, string> = {
  VISA: '4242 4242 4242 4242',
  MASTERCARD: '5555 5555 5555 4444',
};

const clePanier = 'billetterie-panier';
const prixMAD = new Intl.NumberFormat('fr-MA', { style: 'currency', currency: 'MAD' });
export const nombreBillets = (panier: Panier) => panier.lignes.reduce((total, ligne) => total + ligne.quantite, 0);

export function lirePanier(): Panier {
  const sauvegarde = sessionStorage.getItem(clePanier);
  if (sauvegarde) {
    try {
      const panier = JSON.parse(sauvegarde) as Panier;
      if (panier?.id && Array.isArray(panier.lignes)) return panier;
    } catch {
      sessionStorage.removeItem(clePanier);
    }
  }
  return { id: crypto.randomUUID(), lignes: [] };
}

export function ajouterAuPanier(panier: Panier, nouvelles: LignePanier[]) {
  const concertId = nouvelles[0]?.concertId;
  return creerPanier([...panier.lignes.filter((ligne) => ligne.concertId !== concertId), ...nouvelles]);
}

export function creerPanier(lignes: LignePanier[]): Panier {
  return { id: crypto.randomUUID(), lignes };
}

export function sauvegarderPanier(panier: Panier) {
  sessionStorage.setItem(clePanier, JSON.stringify(panier));
}

type DisponibiliteConcert = {
  stock_disponible: number;
  date_concert: string;
  zones?: { nom: string; stock_disponible?: number | null; capacite?: number | null }[];
};

export async function billetsIndisponibles(panier: Panier) {
  const ids = [...new Set(panier.lignes.map((ligne) => ligne.concertId))];
  const signal = AbortSignal.timeout(5000);
  const resultats = await Promise.all(ids.map(async (id) => {
    try {
      const reponse = await fetch(`/api/concerts/${id}`, { cache: 'no-store', signal });
      if (reponse.status === 404) return [id, null] as const;
      if (reponse.ok) return [id, await reponse.json() as DisponibiliteConcert] as const;
    } catch {
      // Une réponse indisponible ne suffit pas pour retirer un billet.
    }
    return [id, undefined] as const;
  }));
  const concerts = new Map(resultats);
  return new Set(panier.lignes.filter((ligne) => {
    const concert = concerts.get(ligne.concertId);
    if (concert === null) return true;
    if (!concert) return false;
    if (concert.stock_disponible === 0 || Date.parse(concert.date_concert) <= Date.now()) return true;
    if (!Array.isArray(concert.zones)) return false;
    if (!concert.zones.length) return ligne.zone !== 'Tarif général';
    const zone = concert.zones.find((tarif) => tarif.nom === ligne.zone);
    return !zone || (zone.stock_disponible ?? zone.capacite) === 0;
  }));
}

function montant(ligne: LignePanier) {
  return Math.round(ligne.prix * 100) * ligne.quantite;
}

export function PagePanier({ compte, panier, actualiser, connecter, retour, commander, verification }: {
  compte: Compte | null;
  panier: Panier;
  actualiser: (panier: Panier) => void;
  connecter: () => void;
  retour?: () => void;
  commander?: () => void;
  verification: boolean;
}) {
  const titre = useRef<HTMLHeadingElement>(null);
  const integre = !!retour;
  const [carte, setCarte] = useState<Carte>('VISA');
  const [numero, setNumero] = useState('');
  const [expiration, setExpiration] = useState('');
  const [code, setCode] = useState('');
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState('');
  const [recu, setRecu] = useState<Recu | null>(null);
  const nombre = nombreBillets(panier);
  const total = panier.lignes.reduce((somme, ligne) => somme + montant(ligne), 0) / 100;
  const vide = !verification && panier.lignes.length === 0;

  useEffect(() => {
    if (integre || recu || vide) titre.current?.focus({ preventScroll: vide && !integre });
  }, [integre, recu, vide]);

  async function payer() {
    const [mois, annee] = expiration.split('/').map(Number);
    const maintenant = new Date();
    if (numero.replace(/\s/g, '') !== cartesTest[carte].replace(/\s/g, '') || code !== '123') {
      setErreur('Utilise le numéro de test affiché pour la carte choisie et le code 123.');
      return;
    }
    if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(expiration)
        || (2000 + annee) * 12 + mois <= maintenant.getFullYear() * 12 + maintenant.getMonth()) {
      setErreur('Saisis une date de test valide au format MM/AA.');
      return;
    }
    setEnCours(true);
    setErreur('');
    try {
      const reponse = await fetch('/api/achats', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...panier, carte }),
      });
      if (reponse.status === 401) {
        connecter();
        return;
      }
      if (reponse.status === 404 || reponse.status === 405) {
        setErreur('La route de paiement est indisponible. Redémarre Spring Boot, puis réessaie.');
        return;
      }
      if (reponse.status === 409) {
        const indisponibles = await billetsIndisponibles(panier);
        if (indisponibles.size) {
          actualiser(creerPanier(panier.lignes.filter((ligne) => !indisponibles.has(ligne))));
          setErreur('Les billets indisponibles ont été retirés de ton panier.');
          return;
        }
        setErreur('Le prix ou les places disponibles ont changé. Vérifie ta sélection sur la fiche du concert.');
        return;
      }
      if (!reponse.ok) throw new Error('Paiement indisponible.');
      const resultat: Recu = await reponse.json();
      actualiser(creerPanier([]));
      setRecu(resultat);
      window.dispatchEvent(new Event(evenementNotifications));
    } catch {
      setErreur('Impossible de confirmer le paiement. Réessaie avec ce même panier.');
    } finally {
      setEnCours(false);
    }
  }

  if (recu) return <RecuPaiement recu={recu} titre={titre} integre={integre} />;

  return <section className={`panier${vide ? '' : ' fiche-section'}${integre ? ' paiement-ecran' : ' page-panier'}`}
    id={integre ? 'zones' : undefined} aria-labelledby="titre-panier">
    {retour && !vide && <button className="bouton-secondaire paiement-retour" type="button" disabled={enCours}
      onClick={retour} aria-label="Modifier la sélection">‹</button>}
    <h1 className="titre-decouverte" id="titre-panier" ref={titre} tabIndex={-1}>{integre ? 'Paiement' : 'Mon panier'}</h1>
    {verification ? <p role="status">Vérification des places disponibles…</p>
      : vide ? <EtatVide illustration="panier" titre="Votre panier est vide"
        description="Choisissez un concert pour ajouter des billets à votre panier." message={erreur}
        action={retour && <button type="button" onClick={retour}>Choisir des billets</button>} />
      : <div className="paiement-grille">
      <div className="paiement-panneau">
        <div className="panier-actions">
          <h2>Billets ({nombre})</h2>
          <button type="button" disabled={enCours} className="bouton-secondaire"
            onClick={() => actualiser(creerPanier([]))}>Vider le panier</button>
        </div>
        <ul className="panier-lignes">{panier.lignes.map((ligne, index) => <li key={`${ligne.concertId}-${ligne.zone}`}>
          <div><a href={`/concerts/${ligne.concertId}#zones`}>{ligne.titre}</a><br />
            <span>{ligne.zone} · {ligne.quantite} × {prixMAD.format(ligne.prix)}</span></div>
          <strong>{prixMAD.format(montant(ligne) / 100)}</strong>
          <button type="button" disabled={enCours} className="bouton-secondaire"
            aria-label={`Retirer ${ligne.zone} de ${ligne.titre}`}
            onClick={() => actualiser(creerPanier(panier.lignes.filter((_, position) => position !== index)))}>Retirer</button>
        </li>)}</ul>


      </div>
      <form className="paiement-panneau paiement-formulaire" onSubmit={(evenement) => {
        evenement.preventDefault();
        if (integre && !enCours && compte?.type_compte === 'CLIENT' && nombre <= 50) void payer();
      }}>
        <h2>Récapitulatif de la commande</h2>
        <p className="panier-total"><span>Billets ({nombre})</span><span>{prixMAD.format(total)}</span></p>
        <p className="panier-total paiement-total"><span>Prix total</span><strong>{prixMAD.format(total)}</strong></p>
        {integre && <>
          <fieldset className="paiement-cartes" disabled={enCours}>
            <legend>Moyen de paiement</legend>
            <label><input type="radio" name="carte" value="VISA" checked={carte === 'VISA'}
              onChange={() => { setCarte('VISA'); setNumero(''); setErreur(''); }} /><strong>Visa</strong></label>
            <label><input type="radio" name="carte" value="MASTERCARD" checked={carte === 'MASTERCARD'}
              onChange={() => { setCarte('MASTERCARD'); setNumero(''); setErreur(''); }} /><strong>Mastercard</strong></label>
          </fieldset>
          {compte?.type_compte === 'CLIENT' && <fieldset className="paiement-champs" disabled={enCours}>
            <legend>Carte de test</legend>
            <p id="aide-carte" className="paiement-note">{cartesTest[carte]} · Code 123 · Date valide au format MM/AA</p>
            <label className="paiement-numero">Numéro de carte
              <input inputMode="numeric" autoComplete="off" maxLength={23} required
                aria-describedby="aide-carte" value={numero} onChange={(e) => setNumero(e.target.value)} />
            </label>
            <label>Date d’expiration
              <input inputMode="numeric" autoComplete="off" placeholder="MM/AA" maxLength={5} required
                value={expiration} onChange={(e) => {
                  const chiffres = e.target.value.replace(/\D/g, '').slice(0, 4);
                  setExpiration(chiffres.length > 2 ? chiffres.slice(0, 2) + '/' + chiffres.slice(2) : chiffres);
                }} />
            </label>
            <label>Code de sécurité
              <input type="password" inputMode="numeric" autoComplete="off" maxLength={3} required
                value={code} onChange={(e) => setCode(e.target.value)} />
            </label>
          </fieldset>}
          <p className="paiement-note">Paiement simulé. Utilise uniquement les informations de test.</p>
        </>}
        {erreur && <p className="auth-erreur" role="alert">{erreur}</p>}
        {nombre > 50 ? <p>Le panier peut contenir jusqu’à 50 billets par achat.</p>
          : !compte ? <button type="button" onClick={connecter}>Se connecter pour payer</button>
          : compte.type_compte === 'ADMINISTRATEUR' ? <p>Utilise un compte client pour payer.</p>
          : !integre ? <button className="paiement-valider" type="button" onClick={commander}>Passer au paiement</button>
          : <button className="paiement-valider" type="submit" disabled={enCours}>
            {enCours ? 'Confirmation en cours…' : `Payer · ${prixMAD.format(total)}`}
          </button>}
      </form>
    </div>}
  </section>;
}
