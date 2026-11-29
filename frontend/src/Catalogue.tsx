import { useEffect, useId, useRef, useState } from 'react';
import { FavoriConcert } from './FavoriConcert';
import { EtatVide } from './EtatVide';
import { AccueilVideos } from './Videos';
import type { Compte } from './Authentification';

import type { genresConcert } from './Genres';

export type Concert = {
  id: number;
  titre: string;
  artiste: string;
  description: string;
  date_concert: string;
  lieu: string;
  prix_billet: number;
  prix_minimum?: number;
  stock_disponible: number;
  a_photo: boolean;
  genre?: string | null;
};

import type { LignePanier, Panier } from './Panier';
import type { ReactNode } from 'react';

type Tarif = { nom: string; prix: number; capacite?: number | null; stock_disponible?: number | null };

type Fiche = Concert & {
  adresse?: string;
  latitude?: number | null;
  longitude?: number | null;
  zones?: Tarif[];
  similaires?: Concert[];
};

const zone = 'Africa/Casablanca';
const jourCle = new Intl.DateTimeFormat('sv-SE', { timeZone: zone });
const dateCarte = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: zone });
const dateCarteDetail = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: zone,
});
const dateComplete = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full', timeStyle: 'short', timeZone: zone });
const semaine = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', timeZone: 'UTC' });
const mois = new Intl.DateTimeFormat('fr-FR', { month: 'long', timeZone: 'UTC' });
const prix = new Intl.NumberFormat('fr-MA', { style: 'currency', currency: 'MAD' });
const imageParDefaut = '/concert-generique.png';

const erreursConcerts = { 0: 'Impossible de charger les concerts.', 404: 'Ce concert est introuvable.' };

function utiliserConcerts<T>(chemin: string, messages: Partial<Record<number, string>> = erreursConcerts) {
  const [donnees, setDonnees] = useState<T | null>(null);
  const [erreur, setErreur] = useState('');
  const [essai, setEssai] = useState(0);
  useEffect(() => {
    const requete = new AbortController();
    async function charger() {
      try {
        const reponse = await fetch(chemin, { signal: requete.signal });
        if (!reponse.ok) {
          throw new Error(messages[reponse.status] ?? messages[0]);
        }
        const resultat: T = await reponse.json();
        if (!requete.signal.aborted) setDonnees(resultat);
      } catch (cause) {
        if (!requete.signal.aborted) {
          setErreur(cause instanceof Error && !(cause instanceof TypeError)
            ? cause.message : 'Impossible de joindre le serveur.');
        }
      }
    }
    void charger();
    return () => requete.abort();
  }, [chemin, essai, messages]);

  function reessayer() {
    setErreur('');
    setEssai((valeur) => valeur + 1);
  }
  return { donnees, erreur, reessayer };
}

function EtatChargement({ erreur, reessayer }: { erreur: string; reessayer: () => void }) {
  return <div className="etat-catalogue">
    {erreur ? <><p role="alert">{erreur}</p><button type="button" onClick={reessayer}>Réessayer</button></>
      : <p role="status">Chargement des concerts…</p>}
  </div>;
}

function Affiche({ concert, prioritaire = false }: { concert: Concert; prioritaire?: boolean }) {
  const [echec, setEchec] = useState(false);
  const source = concert.a_photo && !echec ? `/api/concerts/${concert.id}/photo` : imageParDefaut;
  return <img className="affiche-concert" src={source} alt="" loading={prioritaire ? 'eager' : 'lazy'}
    onError={() => setEchec(true)} />;
}

function animerAEntree(element: HTMLElement | null) {
  if (!element || !('IntersectionObserver' in window)
    || !window.matchMedia('(prefers-reduced-motion: no-preference)').matches) return;

  const observateur = new IntersectionObserver(([entree]) => {
    if (!entree.isIntersecting) return;
    element.classList.add('apparition-visible');
    observateur.disconnect();
  });
  observateur.observe(element);
  return () => observateur.disconnect();
}

export function CarteConcert({ concert }: { concert: Concert }) {
  return <article className="carte-concert">
    <a href={`/concerts/${concert.id}`}>
      <Affiche concert={concert} />
      <div className="carte-concert-infos">
        <h2>{concert.titre}</h2>
        <p className="carte-concert-meta">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" />
          </svg>
          <span>{concert.lieu}</span>
        </p>
        <p className="carte-concert-meta">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
            <rect x="3" y="5" width="18" height="16" rx="3" /><path d="M7 3v4m10-4v4M3 11h18M7 15h1m3 0h1m3 0h1" />
          </svg>
          <time dateTime={concert.date_concert}>{dateCarteDetail.format(new Date(concert.date_concert))}</time>
        </p>
        <div className="carte-concert-pied">
          <strong>{concert.stock_disponible ? prix.format(concert.prix_minimum ?? concert.prix_billet) : 'Complet'}</strong>
        </div>
      </div>
    </a>
  </article>;
}

function AfficheCarrousel({ concert }: { concert: Concert }) {
  return <>
    <div className="carrousel-fond" aria-hidden="true"><Affiche concert={concert} prioritaire /></div>
    <Affiche concert={concert} prioritaire />
  </>;
}

function CarrouselAccueil({ concerts }: { concerts: Concert[] }) {
  const [position, setPosition] = useState({ index: 0, precedent: null as number | null, sens: 1 });
  const [pause, setPause] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [survol, setSurvol] = useState(false);
  const [focusDiapositive, setFocusDiapositive] = useState(false);
  const nombre = concerts.length + 1;

  function avancer(sens: number) {
    setPosition((actuelle) => ({
      index: (actuelle.index + sens + nombre) % nombre,
      precedent: actuelle.index,
      sens,
    }));
  }

  useEffect(() => {
    if (nombre < 2 || pause || survol || focusDiapositive) return;
    const minuteur = window.setTimeout(() => {
      if (document.hidden) return;
      setPosition((actuelle) => ({
        index: (actuelle.index + 1) % nombre,
        precedent: actuelle.index,
        sens: 1,
      }));
    }, 3000);
    const reprendreAuRetour = () => {
      if (!document.hidden) setPosition((actuelle) => ({ ...actuelle }));
    };
    document.addEventListener('visibilitychange', reprendreAuRetour);
    return () => {
      window.clearTimeout(minuteur);
      document.removeEventListener('visibilitychange', reprendreAuRetour);
    };
  }, [nombre, pause, survol, focusDiapositive, position]);

  const diapositives = position.precedent === null ? [position.index] : [position.precedent, position.index];
  return <section className="carrousel-accueil" aria-label="Concerts à découvrir"
    onMouseEnter={() => setSurvol(true)} onMouseLeave={() => setSurvol(false)}
    onFocus={() => setFocusDiapositive(true)}
    onBlur={(evenement) => {
      if (!evenement.currentTarget.contains(evenement.relatedTarget)) setFocusDiapositive(false);
    }}>
    <div className={`carrousel-vue ${position.sens < 0 ? 'carrousel-inverse' : ''}`}>
      {diapositives.map((index) => {
        const active = index === position.index;
        const concert = concerts[index - 1];
        const classe = position.precedent === null ? '' : active ? 'diapositive-entrante' : 'diapositive-sortante';
        return <div key={index} className={`carrousel-diapositive ${classe}`} inert={!active} aria-hidden={!active}>
          {concert ? <a className="carrousel-concert" href={`/concerts/${concert.id}`}>
            <AfficheCarrousel key={concert.id} concert={concert} />
            <div className="carrousel-concert-infos">
              <div>
                <h2>{concert.titre}</h2>
                <p><time dateTime={concert.date_concert}>{dateCarte.format(new Date(concert.date_concert))}</time>
                  <span aria-hidden="true"> · </span>{concert.lieu}</p>
              </div>
              <strong>À partir de {prix.format(concert.prix_minimum ?? concert.prix_billet)}</strong>
            </div>
          </a> : <div className="banniere-accueil">
            <img src="/concert-accueil.png" alt="" fetchPriority="high" />
            <div className="banniere-contenu">
              <h2>TON PROCHAIN <span>CONCERT COMMENCE ICI</span></h2>
              <a className="fiche-action" href="#catalogue-concerts">Explorer les concerts <span aria-hidden="true">→</span></a>
            </div>
          </div>}
        </div>;
      })}
    </div>
    {nombre > 1 && <>
      <button className="carrousel-commande carrousel-precedent" type="button" aria-label="Affiche précédente" onClick={() => avancer(-1)}>‹</button>
      <button className="carrousel-commande carrousel-suivant" type="button" aria-label="Affiche suivante" onClick={() => avancer(1)}>›</button>
      <button className="carrousel-commande carrousel-pause" type="button"
        aria-label={pause ? 'Lancer le défilement automatique' : 'Mettre le défilement en pause'}
        onClick={() => setPause((actuelle) => !actuelle)}>{pause ? '▶' : 'Ⅱ'}</button>
    </>}
  </section>;
}

const erreursFavoris = {
  0: 'Impossible de charger tes favoris.',
  401: 'Ta session a expiré. Reconnecte-toi pour voir tes favoris.',
  403: 'Connecte-toi avec un compte client pour voir tes favoris.',
  404: 'La liste des favoris est indisponible. Relance Spring Boot puis réessaie.',
};

export function MesFavoris() {
  const chargement = utiliserConcerts<Concert[]>('/api/favoris', erreursFavoris);
  const [retires, setRetires] = useState<number[]>([]);
  const [enCours, setEnCours] = useState<number | null>(null);
  const [erreur, setErreur] = useState('');
  const [confirmation, setConfirmation] = useState('');

  async function retirer(concert: Concert) {
    setEnCours(concert.id);
    setErreur('');
    setConfirmation('');
    try {
      const reponse = await fetch(`/api/favoris/${concert.id}`, { method: 'DELETE' });
      if (reponse.status === 401) {
        setErreur('Ta session a expiré. Reconnecte-toi pour modifier tes favoris.');
      } else if (!reponse.ok) {
        throw new Error();
      } else {
        setRetires((actuels) => [...actuels, concert.id]);
        setConfirmation(`${concert.titre} a été retiré de tes favoris.`);
      }
    } catch {
      setErreur('Impossible de retirer ce concert. Réessaie.');
    } finally {
      setEnCours(null);
    }
  }

  const concerts = chargement.donnees?.filter((concert) => !retires.includes(concert.id));
  return <section className="section-catalogue" aria-labelledby="titre-favoris">
    <h1 className="titre-decouverte" id="titre-favoris">Mes favoris</h1>
    {erreur && <p className="auth-erreur" role="alert">{erreur}</p>}
    {confirmation && <p className="auth-succes" role="status">{confirmation}</p>}
    {!concerts ? <EtatChargement {...chargement} /> : concerts.length ? (
      <ul className="grille-concerts">{concerts.map((concert) => <li className="favori-liste" key={concert.id}>
        <CarteConcert concert={concert} />
        <button type="button" className="fiche-favori" aria-label={`Retirer ${concert.titre} des favoris`}
          aria-pressed="true" disabled={enCours !== null} onClick={() => void retirer(concert)}>♥</button>
      </li>)}</ul>
    ) : <EtatVide illustration="favoris" titre="Vous n’avez pas encore de favoris"
      description="Cliquez sur le cœur d’un concert pour le retrouver ici." />}
  </section>;
}

function Calendrier({ date, choisir, datesConcert, debut, setDebut }: {
  date: string; choisir: (date: string) => void; datesConcert: Set<string>;
  debut: string; setDebut: (date: string) => void;
}) {
  const ruban = useRef<HTMLDivElement>(null);
  const dates = Array.from({ length: 60 }, (_, index) => nouvelleDate(debut, index));

  useEffect(() => {
    if (ruban.current) ruban.current.scrollLeft = 0;
  }, [debut]);

  function nouvelleDate(cle: string, decalage: number) {
    const valeur = new Date(`${cle}T12:00:00Z`);
    valeur.setUTCDate(valeur.getUTCDate() + decalage);
    return valeur.toISOString().slice(0, 10);
  }

  function defiler(sens: number) {
    const element = ruban.current;
    if (!element) return;
    const amplitude = element.clientWidth * .8;
    const auBout = sens > 0
      ? element.scrollLeft + element.clientWidth >= element.scrollWidth - 2
      : element.scrollLeft <= 2;
    if (auBout) {
      setDebut(nouvelleDate(debut, sens * 60));
    } else {
      element.scrollBy({ left: sens * amplitude, behavior: 'smooth' });
    }
  }

  return <div className="calendrier-concerts" aria-label="Calendrier des concerts">
    <button type="button" className="calendrier-fleche" aria-label="Dates précédentes" onClick={() => defiler(-1)}>‹</button>
    <div className="calendrier-ruban" ref={ruban}>
      {dates.map((cle, index) => {
        const valeur = new Date(`${cle}T12:00:00Z`);
        const weekEnd = valeur.getUTCDay() === 0 || valeur.getUTCDay() === 6;
        const nouveauMois = index === 0 || valeur.getUTCDate() === 1;
        return <div className="calendrier-case" key={cle}>
          {nouveauMois && <span className="calendrier-mois">{mois.format(valeur)}</span>}
          <button type="button" className={`calendrier-jour ${weekEnd ? 'week-end' : ''}`}
            aria-label={dateCarte.format(valeur)} aria-pressed={cle === date}
            onClick={() => choisir(cle === date ? '' : cle)}>
            <span>{semaine.format(valeur)}</span><strong>{valeur.getUTCDate()}</strong>
            {datesConcert.has(cle) && <i aria-hidden="true" />}
          </button>
        </div>;
      })}
    </div>
    <button type="button" className="calendrier-fleche" aria-label="Dates suivantes" onClick={() => defiler(1)}>›</button>
  </div>;
}

function normaliser(texte: string) {
  return texte.toLocaleLowerCase('fr').normalize('NFD').replace(/\p{Diacritic}/gu, '').trim();
}

const concertsParPage = 8;

function ConcertsPagines({ concerts }: { concerts: Concert[] }) {
  const [pageDemandee, setPage] = useState(0);
  const [sens, setSens] = useState(0);
  const titrePage = useRef<HTMLParagraphElement>(null);
  const nombrePages = Math.ceil(concerts.length / concertsParPage);
  const page = Math.min(pageDemandee, nombrePages - 1);
  const debut = page * concertsParPage;

  function changerPage(cible: number) {
    setSens(cible > page ? 1 : -1);
    setPage(cible);
    titrePage.current?.focus({ preventScroll: true });
    document.getElementById('titre-catalogue')?.scrollIntoView({ block: 'start' });
  }

  return <>
    {nombrePages > 1 && <p ref={titrePage} tabIndex={-1} role="status" className="catalogue-page-annonce">
      Concerts {debut + 1} à {Math.min(debut + concertsParPage, concerts.length)} sur {concerts.length}
    </p>}
    <div className="catalogue-fenetre">
      <ul key={page} className={`grille-concerts catalogue-grille-paginee${sens ? sens > 0 ? ' catalogue-page-suivante' : ' catalogue-page-precedente' : ''}`}>
        {concerts.slice(debut, debut + concertsParPage).map((concert) => <li key={concert.id}><CarteConcert concert={concert} /></li>)}
      </ul>
    </div>
    {nombrePages > 1 && <nav className="catalogue-pagination" aria-label="Pages du catalogue">
      <button type="button" className="accueil-commande" aria-label="Page précédente" disabled={page === 0} onClick={() => changerPage(page - 1)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg>
      </button>
      <button type="button" className="accueil-commande" aria-label="Page suivante" disabled={page === nombrePages - 1} onClick={() => changerPage(page + 1)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
      </button>
    </nav>}
  </>;
}

export function Catalogue({ recherche, genre }: { recherche: string; genre?: (typeof genresConcert)[number] }) {
  const chargement = utiliserConcerts<Concert[]>('/api/concerts');
  const [date, setDate] = useState('');
  const [debut, setDebut] = useState(() => jourCle.format(new Date()));
  const [lieu, setLieu] = useState('');
  const [ordre, setOrdre] = useState('date');
  const tous = chargement.donnees ?? [];
  const concerts = genre ? tous.filter((concert) => concert.genre === genre[0]) : tous;
  const lieux = [...new Set(concerts.map((concert) => concert.lieu))].sort((a, b) => a.localeCompare(b, 'fr'));
  const datesConcert = new Set(concerts.map((concert) => jourCle.format(new Date(concert.date_concert))));
  const terme = normaliser(recherche);
  const resultats = concerts.filter((concert) =>
    normaliser(`${concert.titre} ${concert.artiste} ${concert.lieu}`).includes(terme)
    && (!date || jourCle.format(new Date(concert.date_concert)) === date)
    && (!lieu || concert.lieu === lieu));
  if (ordre !== 'date') {
    const sens = ordre === 'prix' ? 1 : -1;
    resultats.sort((a, b) => sens * ((a.prix_minimum ?? a.prix_billet) - (b.prix_minimum ?? b.prix_billet)));
  }

  return <>
    {!genre && <AccueilVideos><CarrouselAccueil concerts={concerts.filter((concert) =>
      concert.stock_disponible > 0 && new Date(concert.date_concert).getTime() >= Date.now())} /></AccueilVideos>}
    <section className="filtres-catalogue" aria-label="Filtres du catalogue">
      <Calendrier date={date} choisir={setDate} datesConcert={datesConcert} debut={debut} setDebut={setDebut} />
      <div className="filtres-catalogue-ligne">
        <label>Date <input type="date" aria-label="Choisir une date" value={date} onChange={(evenement) => {
          const valeur = evenement.target.value;
          setDate(valeur);
          if (valeur) setDebut(valeur);
        }} /></label>
        <label>Prix <select aria-label="Tri par prix" value={ordre} onChange={(evenement) => setOrdre(evenement.target.value)}>
          <option value="date">Par date</option><option value="prix">Croissant</option><option value="prix-desc">Décroissant</option>
        </select></label>
        <label>Lieu <select aria-label="Filtrer par lieu" value={lieu} onChange={(evenement) => setLieu(evenement.target.value)}>
          <option value="">Tous les lieux</option>{lieux.map((nom) => <option key={nom}>{nom}</option>)}
        </select></label>
        {(date || lieu || ordre !== 'date') && <button type="button" onClick={() => { setDate(''); setLieu(''); setOrdre('date'); }}>Réinitialiser</button>}
      </div>
    </section>
    <section className="section-catalogue" id="catalogue-concerts" aria-labelledby="titre-catalogue">
      <h1 className="titre-decouverte" id="titre-catalogue" tabIndex={-1}>{genre ? `Concerts · ${genre[1]}` : 'Catalogue des concerts'}</h1>
      {!chargement.donnees ? <EtatChargement {...chargement} /> : resultats.length
        ? <ConcertsPagines key={JSON.stringify([terme, date, lieu, ordre, genre?.[0]])} concerts={resultats} />
        : <p className="etat-catalogue" role="status">{concerts.length ? 'Aucun concert ne correspond à ces filtres.'
          : genre ? 'Aucun concert publié dans ce genre pour le moment.' : 'Aucun concert publié pour le moment.'}</p>}
    </section>
  </>;
}

const couleursTarifs = ['#61c171', '#d6a2e3', '#ffdc3b', '#ff806a', '#86b9ff', '#eea957'];

function SelectionZones({ tarifs, stock, concert, panier, ajouter }: {
  tarifs: Tarif[]; stock: number; concert: Concert; panier: Panier; ajouter?: (lignes: LignePanier[]) => void;
}) {
  const [quantites, setQuantites] = useState<Record<string, number>>(() => {
    let restant = stock;
    const lignes = panier.lignes.filter((ligne) => ligne.concertId === concert.id);
    return Object.fromEntries(tarifs.map((tarif) => {
      const quantite = Math.min(restant, tarif.stock_disponible ?? tarif.capacite ?? stock,
        lignes.find((ligne) => ligne.zone === tarif.nom)?.quantite ?? 0);
      restant -= quantite;
      return [tarif.nom, quantite];
    }));
  });
  const stockReparti = tarifs.every(({ capacite }) => capacite != null)
    && tarifs.reduce((total, { capacite }) => total + (capacite ?? 0), 0) === stock;
  const selection = tarifs.map((tarif) => ({
    ...tarif, quantite: quantites[tarif.nom] ?? 0, maximum: Math.min(stock, tarif.stock_disponible ?? tarif.capacite ?? stock),
  }));
  const nombre = selection.reduce((total, tarif) => total + tarif.quantite, 0);
  const totalCentimes = selection.reduce((total, tarif) => total + Math.round(tarif.prix * 100) * tarif.quantite, 0);
  const prixDistincts = [...new Set(tarifs.map((tarif) => tarif.prix))].sort((a, b) => a - b);
  const couleur = (montant: number) => couleursTarifs[prixDistincts.indexOf(montant) % couleursTarifs.length];

  function ajuster(nom: string, variation: number, maximum: number) {
    setQuantites((actuelles) => {
      const total = Object.values(actuelles).reduce((somme, quantite) => somme + quantite, 0);
      const nouvelle = (actuelles[nom] ?? 0) + variation;
      if (nouvelle < 0 || nouvelle > maximum || total + variation > stock) return actuelles;
      return { ...actuelles, [nom]: nouvelle };
    });
  }

  return <section className="fiche-section fiche-selection" ref={animerAEntree} id="zones" aria-labelledby="titre-zones">
    <h2 id="titre-zones">Choisir une zone</h2>
    <ul className="fiche-legende" aria-label="Tarifs disponibles">
      {prixDistincts.map((montant) => <li key={montant}>
        <span style={{ backgroundColor: couleur(montant) }} aria-hidden="true" />{prix.format(montant)}
      </li>)}
    </ul>
    <ul className="fiche-zones">{selection.map((tarif) => (
      <li key={tarif.nom} className={tarif.quantite > 0 ? 'zone-selectionnee' : undefined}>
        <div className="zone-entete">
          <h3><span style={{ backgroundColor: couleur(tarif.prix) }} aria-hidden="true" />{tarif.nom}</h3>
          <strong>{prix.format(tarif.prix)}</strong>
        </div>
        {tarif.maximum > 0 ? <>
          <p className="zone-stock">{tarif.capacite == null ? 'Places selon le stock du concert'
            : tarif.stock_disponible != null || stockReparti ? `${tarif.maximum} ${tarif.maximum === 1 ? 'place disponible' : 'places disponibles'}`
            : `Jusqu’à ${tarif.maximum} ${tarif.maximum === 1 ? 'place' : 'places'}`}</p>
          <div className="zone-quantite">
            <button type="button" aria-label={`Retirer un billet pour ${tarif.nom}`}
            disabled={tarif.quantite === 0} onClick={() => ajuster(tarif.nom, -1, tarif.maximum)}>−</button>
            <output aria-label={`Quantité pour ${tarif.nom}`}>{tarif.quantite}</output>
            <button type="button" aria-label={`Ajouter un billet pour ${tarif.nom}`}
            disabled={nombre >= stock || tarif.quantite >= tarif.maximum} onClick={() => ajuster(tarif.nom, 1, tarif.maximum)}>+</button>
          </div>
        </> : <p className="zone-complet">Complet · 0 place disponible</p>}
      </li>
    ))}</ul>
    {stock > 0 && <div className="fiche-total">
      <span>{stock} {stock === 1 ? 'place disponible' : 'places disponibles'} au total</span>
      <output>{nombre} {nombre === 1 ? 'billet sélectionné' : 'billets sélectionnés'} · <strong>{prix.format(totalCentimes / 100)}</strong></output>
      {ajouter && <button type="button" disabled={nombre === 0} onClick={() =>
        ajouter(selection.filter(({ quantite }) => quantite > 0).map((tarif) => ({
          concertId: concert.id, titre: concert.titre, zone: tarif.nom, prix: tarif.prix, quantite: tarif.quantite,
        }))
      )}>Ajouter au panier</button>}
    </div>}
  </section>;
}

function DescriptionConcert({ texte, artiste }: { texte: string; artiste: string }) {
  const id = useId();
  const [deployee, setDeployee] = useState(false);
  const description = texte.trim();
  const lignes = description.split(/\r?\n/);
  const extrait = lignes.slice(0, 4).join('\n');
  const limite = 320;
  const tropLong = extrait.length > limite || lignes.length > 4;
  const fragment = extrait.slice(0, limite);
  const dernierEspace = fragment.search(/\s+\S*$/u);
  const apercu = extrait.length > limite && dernierEspace > limite / 2 ? fragment.slice(0, dernierEspace) : fragment;

  return <section className="fiche-section fiche-texte fiche-description" ref={animerAEntree}
    aria-labelledby={`${id}-titre`}>
    <h2 id={`${id}-titre`}>Description</h2>
    {artiste && <p className="fiche-artiste"><span>Artiste</span> {artiste}</p>}
    <p className="detail-description" id={id}>
      {description ? tropLong && !deployee ? `${apercu.trimEnd()}…` : description : 'Aucune description pour ce concert.'}
    </p>
    {tropLong && <button type="button" className="bouton-secondaire fiche-voir-plus" aria-expanded={deployee}
      aria-controls={id} onClick={() => setDeployee(!deployee)}>
      {deployee ? 'Voir moins' : 'Voir plus'} <span aria-hidden="true" />
    </button>}
  </section>;
}

export function DetailConcert({ id, compte, sessionEnCours, connecter, panier, ajouter, paiement }: {
  id: string;
  compte: Compte | null;
  sessionEnCours: boolean;
  connecter: (compte: Compte) => void;
  panier: Panier;
  ajouter?: (lignes: LignePanier[]) => void;
  paiement?: ReactNode;
}) {
  const chargement = utiliserConcerts<Fiche>(`/api/concerts/${id}`);
  const concert = chargement.donnees;
  if (!concert) return <section className="detail-concert">
    <EtatChargement {...chargement} />
  </section>;

  const tarifs = concert.zones?.length ? concert.zones : [{ nom: 'Tarif général', prix: concert.prix_billet, capacite: concert.stock_disponible }];
  const complet = concert.stock_disponible <= 0
    || tarifs.every((tarif) => (tarif.stock_disponible ?? tarif.capacite ?? concert.stock_disponible) <= 0);
  const minimum = Math.min(...tarifs.map((tarif) => tarif.prix));
  const maximum = Math.max(...tarifs.map((tarif) => tarif.prix));
  const fourchette = minimum === maximum ? prix.format(minimum) : `${minimum.toLocaleString('fr-MA')}–${prix.format(maximum)}`;
  const coordonnees = concert.latitude != null && concert.longitude != null
    ? { latitude: concert.latitude, longitude: concert.longitude } : null;
  const destination = coordonnees ? `${coordonnees.latitude},${coordonnees.longitude}`
    : [concert.lieu, concert.adresse].filter(Boolean).join(', ');
  const localisation = `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: destination })}`;
  const carte = coordonnees && `https://www.openstreetmap.org/export/embed.html?${new URLSearchParams({
    bbox: [coordonnees.longitude - .008, coordonnees.latitude - .005,
      coordonnees.longitude + .008, coordonnees.latitude + .005].join(','),
    layer: 'mapnik',
    marker: destination,
  })}`;
  return <section className="detail-concert">
    <article className="fiche-entete fiche-entree">
      <FavoriConcert key={id} concertId={id} compte={compte}
        sessionEnCours={sessionEnCours} connecter={connecter} />
      <div className="fiche-fond" aria-hidden="true"><Affiche concert={concert} prioritaire /></div>
      <div className="fiche-affiche"><Affiche concert={concert} prioritaire /></div>
      <span className="fiche-perforation" aria-hidden="true" />
      <div className="fiche-infos">
        <h1>{concert.titre}</h1>
        <p className="fiche-date"><time dateTime={concert.date_concert}>{dateComplete.format(new Date(concert.date_concert))}</time>
          <span aria-hidden="true">·</span><a href="#localisation">{concert.lieu}</a></p>
        <p className="fiche-tarif">{complet ? 'Complet' : fourchette}</p>
        {(paiement || !complet) && <a className="fiche-action" href="#zones">
          {paiement ? 'Voir mon panier' : 'Choisir mes billets'}
        </a>}
      </div>
    </article>
    {paiement ?? (!complet && (Array.isArray(concert.zones)
      ? <SelectionZones key={concert.id} tarifs={tarifs} stock={concert.stock_disponible} concert={concert}
        panier={panier} ajouter={ajouter} />
      : <section className="fiche-section" ref={animerAEntree} id="zones">
        <h2>Choisir une zone</h2>
        <p role="alert">Les zones de ce concert sont indisponibles. Réessaie après avoir rechargé la page.</p>
      </section>))}
    <DescriptionConcert key={concert.id} texte={concert.description} artiste={concert.artiste} />
    <section className={`fiche-section fiche-texte fiche-localisation${carte ? ' avec-carte' : ''}`}
      ref={animerAEntree} id="localisation" aria-label="Lieu du concert">
      <div className="fiche-lieu-infos">
        <h2 className="fiche-lieu-nom">{concert.lieu}</h2>
        <div className="fiche-adresse-ligne">
          {concert.adresse && <p className="fiche-lieu-adresse">{concert.adresse}</p>}
          <a className="fiche-localiser" href={localisation} target="_blank" rel="noopener noreferrer"
            aria-label={`Voir ${concert.lieu} sur Google Maps`} title="Voir sur Google Maps">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" />
            </svg>
          </a>
        </div>
      </div>
      {carte && <div className="fiche-carte"><iframe src={carte} title={`Carte de ${concert.lieu}`} loading="lazy" /></div>}
    </section>
    <section className="fiche-section" ref={animerAEntree}>
      <h2>Concerts similaires</h2>
      {concert.similaires?.length ? (
        <ul className="grille-concerts">{concert.similaires.map((autre) => <li key={autre.id} ref={animerAEntree}><CarteConcert concert={autre} /></li>)}</ul>
      ) : <p>Aucun autre concert à venir pour le moment.</p>}
    </section>
  </section>;
}
