import { useEffect, useState } from 'react';
import type { Compte } from './Authentification';
import { Administration, appeler } from './Administration';
import { AdministrationArtistes } from './AdministrationArtistes';
import { AdministrationVideos } from './Videos';
import { Notifications } from './Notifications';
import { LogoTickVibe } from './Informations';
import { dateRemboursement, FenetreRemboursement, questionsRemboursement } from './FormulaireRemboursement';
import './tableau-de-bord.css';

const rubriques = [
  ['apercu', 'Vue d’ensemble'],
  ['concerts', 'Gestion des concerts'],
  ['artistes', 'Gestion des artistes'],
  ['videos', 'Bannières vidéo'],
  ['reservations', 'Réservations'],
  ['remboursements', 'Remboursements'],
  ['utilisateurs', 'Utilisateurs'],
] as const;
type Rubrique = (typeof rubriques)[number][0];
type Icone = Rubrique | 'sortie' | 'catalogue' | 'menu' | 'brouillon';

const traces: Record<Icone, string> = {
  videos: 'M3 5h13v14H3z M16 10l5-4v12l-5-4',
  apercu: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  concerts: 'M9 18V5l12-2v13 M9 18a3 3 0 1 1-3-3h3 M21 16a3 3 0 1 1-3-3h3',
  artistes: 'M15 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM5 20v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1M5 6l1 1m12 0 1-1',
  reservations: 'M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4z M15 6v2m0 3v2m0 3v2',
  remboursements: 'M3 10h11a5 5 0 0 1 0 10h-3 M3 10l5-5m-5 5 5 5',
  utilisateurs: 'M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M20 21v-2a4 4 0 0 0-3-4 M14 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M17 3.5a4 4 0 0 1 0 7',
  sortie: 'M10 4H4v16h6 M9 12h12 M17 8l4 4-4 4',
  catalogue: 'M13 5h6v6 M19 5l-8 8 M10 5H5v14h14v-5',
  menu: 'M4 6h16M4 12h16M4 18h16',
  brouillon: 'M6 3h8l4 4v14H6z M14 3v5h4 M9 12h6m-6 4h6',
};

function Pictogramme({ nom }: { nom: Icone }) {
  return <svg className="tb-icone" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={traces[nom]} /></svg>;
}

function lireRubrique(): Rubrique {
  const hash = window.location.hash.slice(1);
  return rubriques.find(([nom]) => nom === hash)?.[0] ?? 'apercu';
}

function utiliserDonnees<T>(route: string) {
  const [donnees, setDonnees] = useState<T | null>(null);
  const [erreur, setErreur] = useState('');
  const [essai, setEssai] = useState(0);
  useEffect(() => {
    const controle = new AbortController();
    appeler<T>(`/api/admin/${route}`, { signal: controle.signal })
      .then((resultat) => { if (!controle.signal.aborted) setDonnees(resultat); })
      .catch((cause: unknown) => {
        if (!controle.signal.aborted) {
          setErreur(cause instanceof Error && !(cause instanceof TypeError)
            ? cause.message : 'Impossible de joindre le serveur.');
        }
      });
    return () => controle.abort();
  }, [route, essai]);
  function reessayer() {
    setErreur('');
    setEssai((actuel) => actuel + 1);
  }
  return { donnees, erreur, reessayer, actualiser: setDonnees };
}

function Chargement({ erreur, reessayer }: { erreur: string; reessayer: () => void }) {
  return <div className="tb-carte tb-etat">
    {erreur ? <><p role="alert">{erreur}</p><button type="button" onClick={reessayer}>Réessayer</button></>
      : <p role="status">Chargement…</p>}
  </div>;
}

const formatDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
const formatNombre = new Intl.NumberFormat('fr-FR');
const formatMontant = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const statuts = [
  ['CONFIRMEE', 'Confirmées', 'confirmees'],
  ['EN_ATTENTE', 'En attente', 'en_attente'],
  ['EXPIREE', 'Expirées', 'expirees'],
  ['ANNULEE', 'Annulées', 'annulees'],
] as const;

type Chiffre = (typeof statuts)[number][2] | 'publies' | 'brouillons' | 'clients' | 'reservations';
type Apercu = {
  chiffres: Record<Chiffre, number>;
  prochains: { id: number; titre: string; artiste: string; lieu: string; date_concert: string; stock_disponible: number }[];
};
type Reservation = {
  id: number; date_creation: string; quantite: number; montant_total: number; statut: string;
  titre: string; prenom: string; nom: string;
};

function VueEnsemble({ compte }: { compte: Compte }) {
  const chargement = utiliserDonnees<Apercu>('apercu');
  const { donnees } = chargement;
  if (!donnees) return <Chargement {...chargement} />;

  const { chiffres, prochains } = donnees;
  const indicateurs = [
    ['Concerts publiés', chiffres.publies, 'concerts', 'orange', 'concerts'],
    ['Concerts en brouillon', chiffres.brouillons, 'brouillon', 'violet', 'concerts'],
    ['Réservations', chiffres.reservations, 'reservations', 'bleu', 'reservations'],
    ['Comptes clients', chiffres.clients, 'utilisateurs', 'vert', 'utilisateurs'],
  ] as const;
  const maximum = Math.max(1, ...statuts.map(([, , cle]) => chiffres[cle]));
  return (
    <>
      <div className="tb-bienvenue tb-carte">
        <div><p>Bonjour, {compte.prenom}</p><span>Bienvenue dans l’espace de gestion de ta billetterie.</span></div>
        <a className="tb-primaire" href="#concerts">Gérer les concerts</a>
      </div>
      <div className="tb-indicateurs">
        {indicateurs.map(([libelle, valeur, icone, couleur, rubrique]) => (
          <a className="tb-carte tb-indicateur" key={libelle} href={`#${rubrique}`}>
            <span className={`tb-pastille ${couleur}`}><Pictogramme nom={icone} /></span>
            <span>{libelle}</span><strong>{formatNombre.format(valeur)}</strong>
          </a>
        ))}
      </div>
      <div className="tb-panneaux">
        <section className="tb-carte tb-panneau">
          <div className="tb-panneau-entete"><h2>Réservations par statut</h2><a href="#reservations">Voir les réservations</a></div>
          <ul className="tb-barres">
            {statuts.map(([, libelle, cle]) => (
              <li key={cle}>
                <span>{libelle}</span>
                <span className="tb-piste" aria-hidden="true"><span className={cle} style={{ width: `${chiffres[cle] / maximum * 100}%` }} /></span>
                <strong>{formatNombre.format(chiffres[cle])}</strong>
              </li>
            ))}
          </ul>
          {chiffres.reservations === 0 && <p className="tb-secondaire">Aucune réservation enregistrée.</p>}
        </section>
        <section className="tb-carte tb-panneau">
          <div className="tb-panneau-entete"><h2>Prochains concerts publiés</h2><a href="#concerts">Voir les concerts</a></div>
          {prochains.length ? <ul className="tb-prochains">
            {prochains.map((concert) => (
              <li key={concert.id}>
                <span className="tb-pastille orange"><Pictogramme nom="concerts" /></span>
                <div><strong>{concert.titre}</strong><small>{concert.artiste} · {concert.lieu}</small>
                  <time dateTime={concert.date_concert}>{formatDate.format(new Date(concert.date_concert))}</time></div>
                {concert.stock_disponible <= 0
                  ? <span className="tb-stock complet">Complet</span>
                  : <span className="tb-stock">{concert.stock_disponible} {concert.stock_disponible === 1 ? 'place' : 'places'}</span>}
              </li>
            ))}
          </ul> : <p className="tb-secondaire">Aucun concert publié à venir.</p>}
        </section>
      </div>
    </>
  );
}

function ListeReservations() {
  const [filtre, setFiltre] = useState('');
  const chargement = utiliserDonnees<Reservation[]>('reservations');
  if (!chargement.donnees) return <Chargement {...chargement} />;
  const reservations = chargement.donnees.filter((reservation) => !filtre || reservation.statut === filtre);
  return <section className="tb-carte tb-panneau" aria-label="Liste des réservations">
    <div className="tb-panneau-entete">
      <h2>Liste des réservations</h2>
      <label className="tb-filtre">Statut
        <select value={filtre} onChange={(evenement) => setFiltre(evenement.target.value)}>
          <option value="">Tous les statuts</option>
          {statuts.map(([valeur, libelle]) => <option key={valeur} value={valeur}>{libelle}</option>)}
        </select>
      </label>
    </div>
    {reservations.length ? <div className="admin-table">
      <table aria-label="Réservations">
        <thead><tr>{['Concert', 'Client', 'Date', 'Billets', 'Montant', 'Statut'].map((titre) => <th key={titre} scope="col">{titre}</th>)}</tr></thead>
        <tbody>{reservations.map((reservation) => {
          const statut = statuts.find(([code]) => code === reservation.statut);
          return <tr key={reservation.id}>
            <th scope="row">{reservation.titre}<small>Réservation nº {reservation.id}</small></th>
            <td>{reservation.prenom} {reservation.nom}</td>
            <td><time dateTime={reservation.date_creation}>{formatDate.format(new Date(reservation.date_creation))}</time></td>
            <td>{reservation.quantite}</td>
            <td>{formatMontant.format(reservation.montant_total)}</td>
            <td><span className={`admin-statut ${statut?.[2] ?? ''}`}>{statut?.[1] ?? reservation.statut}</span></td>
          </tr>;
        })}</tbody>
      </table>
    </div> : <p className="tb-secondaire">{filtre ? 'Aucune réservation avec ce statut.' : 'Aucune réservation enregistrée.'}</p>}
  </section>;
}

type DemandeRemboursement = {
  id: number; titre: string; zone: string; montant: number; reference: string;
  prenom: string; nom: string; email: string; demande_le: string; achat_le: string;
  motif: string | null; commentaire: string | null; consentement: boolean | null;
  confirmation_achat: boolean | null; conditions_lues: boolean | null; eligible: boolean | null;
  statut: 'EN_ATTENTE' | 'ACCEPTE' | 'REFUSE';
};

const statutsRemboursement = { EN_ATTENTE: 'En attente', ACCEPTE: 'Accepté', REFUSE: 'Refusé' };
const reponseRemboursement = (valeur: boolean | null) => valeur == null ? 'Non renseigné' : valeur ? 'Oui' : 'Non';

function ListeRemboursements() {
  const chargement = utiliserDonnees<DemandeRemboursement[]>('remboursements');
  const [enCours, setEnCours] = useState<number | null>(null);
  const [choisie, setChoisie] = useState<number | null>(null);
  const [erreur, setErreur] = useState('');
  if (!chargement.donnees) return <Chargement {...chargement} />;
  const detail = chargement.donnees.find((demande) => demande.id === choisie);

  async function decider(demande: DemandeRemboursement, action: 'accepter' | 'refuser') {
    if (enCours !== null) return;
    setEnCours(demande.id);
    setErreur('');
    try {
      const reponse = await fetch(`/api/admin/remboursements/${demande.id}/${action}`, { method: 'POST' });
      if (reponse.status === 409) {
        chargement.reessayer();
        throw new Error('Cette demande a déjà été traitée.');
      }
      if (!reponse.ok) throw new Error('Impossible d’enregistrer la décision. Réessaie.');
      const resultat: { statut: 'ACCEPTE' | 'REFUSE' } = await reponse.json();
      chargement.actualiser((actuelles) => actuelles?.map((ligne) => ligne.id === demande.id
        ? { ...ligne, statut: resultat.statut } : ligne) ?? null);
    } catch (cause) {
      setErreur(cause instanceof Error && !(cause instanceof TypeError)
        ? cause.message : 'Impossible de joindre le serveur.');
    } finally {
      setEnCours(null);
    }
  }

  return <section className="tb-carte tb-panneau" aria-label="Demandes de remboursement">
    <div className="tb-panneau-entete">
      <p className="tb-secondaire">L’acceptation enregistre un remboursement simulé.</p>
      <button type="button" className="bouton-secondaire" onClick={chargement.reessayer}>Actualiser les demandes</button>
    </div>
    {detail && <FenetreRemboursement titre="Demande de remboursement" fermer={() => setChoisie(null)}
      occupe={enCours !== null} enfants={
        <div className="remboursement-detail">
          <p role="status"><strong>{statutsRemboursement[detail.statut]}</strong></p>
          <dl>
            <dt>Prénom et nom</dt><dd>{detail.prenom} {detail.nom}</dd>
            <dt>E-mail</dt><dd>{detail.email}</dd>
            <dt>Date d’achat</dt><dd>{dateRemboursement(detail.achat_le)}</dd>
            <dt>Date de la demande</dt><dd>{dateRemboursement(detail.demande_le)}</dd>
            <dt>Nom du billet</dt><dd>{detail.titre} · {detail.zone}</dd>
            <dt>Référence</dt><dd>{detail.reference}</dd>
            <dt>Motif</dt><dd>{detail.motif ?? 'Non renseigné'}</dd>
            <dt>{questionsRemboursement[0][1]}</dt><dd>{reponseRemboursement(detail.confirmation_achat)}</dd>
            <dt>{questionsRemboursement[1][1]}</dt><dd>{reponseRemboursement(detail.conditions_lues)}</dd>
            <dt>{questionsRemboursement[2][1]}</dt><dd>{reponseRemboursement(detail.eligible)}</dd>
            <dt>Montant demandé</dt><dd>{formatMontant.format(detail.montant)} MAD</dd>
            <dt>Commentaire</dt><dd>{detail.commentaire || 'Aucun'}</dd>
            <dt>Consentement</dt><dd>{reponseRemboursement(detail.consentement)}</dd>
          </dl>
          {erreur && <p className="auth-erreur" role="alert">{erreur}</p>}
          {detail.statut === 'EN_ATTENTE' && <div className="remboursement-actions">
            <button type="button" className="bouton-secondaire" disabled={enCours !== null}
              onClick={() => void decider(detail, 'refuser')}>Refuser</button>
            <button type="button" disabled={enCours !== null}
              onClick={() => void decider(detail, 'accepter')}>Accepter</button>
          </div>}
        </div>
      } />}
    {chargement.donnees.length ? <div className="admin-table">
      <table aria-label="Demandes de remboursement">
        <thead><tr><th scope="col">Billet</th><th scope="col">Client</th><th scope="col">Demande</th>
          <th scope="col">Montant</th><th scope="col">Statut</th><th scope="col">Action</th></tr></thead>
        <tbody>{chargement.donnees.map((demande) => (
          <tr key={demande.id}>
            <th scope="row">{demande.titre}<small>{demande.zone} · {demande.reference}</small></th>
            <td>{demande.prenom} {demande.nom}</td>
            <td><time dateTime={demande.demande_le}>{formatDate.format(new Date(demande.demande_le))}</time></td>
            <td>{formatMontant.format(demande.montant)} MAD</td>
            <td><span className={`admin-statut ${demande.statut === 'ACCEPTE' ? 'confirmees' : demande.statut === 'REFUSE' ? 'annulees' : ''}`}>
              {statutsRemboursement[demande.statut]}
            </span></td>
            <td><button type="button" className="bouton-secondaire"
              aria-label={`Voir le formulaire du billet ${demande.reference}`}
              onClick={() => { setErreur(''); setChoisie(demande.id); }}>Voir le formulaire</button></td>
          </tr>
        ))}</tbody>
      </table>
    </div> : <p>Aucune demande de remboursement.</p>}
  </section>;
}

function ListeUtilisateurs() {
  const [recherche, setRecherche] = useState('');
  const chargement = utiliserDonnees<Compte[]>('utilisateurs');
  if (!chargement.donnees) return <Chargement {...chargement} />;
  const terme = recherche.trim().toLocaleLowerCase('fr');
  const utilisateurs = chargement.donnees.filter(({ prenom, nom, email }) =>
    `${prenom} ${nom} ${email}`.toLocaleLowerCase('fr').includes(terme));
  return <section className="tb-carte tb-panneau" aria-label="Liste des utilisateurs">
    <div className="tb-panneau-entete">
      <h2>Comptes inscrits</h2>
      <label className="tb-filtre">Rechercher
        <input type="search" placeholder="Nom ou adresse e-mail" value={recherche} onChange={(evenement) => setRecherche(evenement.target.value)} />
      </label>
    </div>
    {utilisateurs.length ? <div className="admin-table">
      <table aria-label="Utilisateurs">
        <thead><tr><th scope="col">Nom</th><th scope="col">Adresse e-mail</th><th scope="col">Rôle</th></tr></thead>
        <tbody>{utilisateurs.map((utilisateur) => (
          <tr key={utilisateur.id}>
            <th scope="row">{utilisateur.prenom} {utilisateur.nom}</th>
            <td>{utilisateur.email}</td>
            <td><span className={`admin-statut ${utilisateur.type_compte === 'ADMINISTRATEUR' ? 'administrateur' : 'client'}`}>
              {utilisateur.type_compte === 'ADMINISTRATEUR' ? 'Administrateur' : 'Client'}
            </span></td>
          </tr>
        ))}</tbody>
      </table>
    </div> : <p className="tb-secondaire">Aucun utilisateur trouvé.</p>}
  </section>;
}

export function TableauDeBord({ compte, deconnecter, deconnexionEnCours, erreur }: {
  compte: Compte;
  deconnecter: () => void;
  deconnexionEnCours: boolean;
  erreur: string;
}) {
  const [rubrique, setRubrique] = useState(lireRubrique);
  const [menuOuvert, setMenuOuvert] = useState(false);
  const titre = rubrique === 'apercu' ? 'Tableau de bord' : rubriques.find(([id]) => id === rubrique)?.[1];

  useEffect(() => {
    function actualiserRubrique() {
      setRubrique(lireRubrique());
      setMenuOuvert(false);
      window.scrollTo(0, 0);
    }
    window.addEventListener('hashchange', actualiserRubrique);
    return () => window.removeEventListener('hashchange', actualiserRubrique);
  }, []);

  useEffect(() => {
    document.title = `${titre} · TickVibe`;
    return () => { document.title = 'Catalogue des concerts · TickVibe'; };
  }, [titre]);

  return (
    <div className="tableau-bord">
      <aside className={`tb-sidebar ${menuOuvert ? 'ouverte' : ''}`}>
        <a className="tb-marque" href="#apercu" onClick={() => setMenuOuvert(false)}>
          <LogoTickVibe />
        </a>
        <button className="tb-menu" type="button" aria-controls="navigation-admin" aria-expanded={menuOuvert}
          aria-label="Menu d’administration" onClick={() => setMenuOuvert((ouvert) => !ouvert)}><Pictogramme nom="menu" /></button>
        <nav id="navigation-admin" className="tb-navigation" aria-label="Administration">
          {rubriques.map(([id, libelle]) => (
            <a key={id} href={`#${id}`} aria-current={rubrique === id ? 'page' : undefined} onClick={() => setMenuOuvert(false)}>
              <Pictogramme nom={id} />{libelle}
            </a>
          ))}
          <button className="tb-deconnexion" type="button" disabled={deconnexionEnCours} onClick={deconnecter}>
            <Pictogramme nom="sortie" />Se déconnecter
          </button>
        </nav>
      </aside>
      <div className="tb-colonne">
        <header className="tb-barre">
          <a href="/"><Pictogramme nom="catalogue" />Catalogue public</a>
          <div className="tb-profil">
            <Notifications key={compte.id} />
            <span className="tb-initiales" aria-hidden="true">{compte.prenom[0]}{compte.nom[0]}</span>
            <span><strong>{compte.prenom} {compte.nom}</strong><small>Administrateur</small></span>
          </div>
        </header>
        <main className="tb-contenu">
          <h1>{titre}</h1>
          {erreur && <p className="auth-erreur" role="alert">{erreur}</p>}
          {rubrique === 'apercu' && <VueEnsemble compte={compte} />}
          {rubrique === 'concerts' && <Administration />}
          {rubrique === 'artistes' && <AdministrationArtistes />}
          {rubrique === 'videos' && <AdministrationVideos />}
          {rubrique === 'reservations' && <ListeReservations />}
          {rubrique === 'remboursements' && <ListeRemboursements />}
          {rubrique === 'utilisateurs' && <ListeUtilisateurs />}
        </main>
      </div>
    </div>
  );
}
