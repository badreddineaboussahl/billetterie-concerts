import { useEffect, useRef, useState } from 'react';
import { CarteConcert } from './Catalogue';
import type { Concert } from './Catalogue';
import './artistes.css';

export type Artiste = {
  id: number;
  nom: string;
  discipline?: string | null;
  a_photo: boolean;
  concerts_actifs: number;
};
type ProfilArtiste = Artiste & { concerts: Concert[] };

function utiliserArtistes<T>(url: string) {
  const [donnees, setDonnees] = useState<T | null>(null);
  const [erreur, setErreur] = useState('');
  const [essai, setEssai] = useState(0);

  useEffect(() => {
    const requete = new AbortController();
    fetch(url, { signal: requete.signal })
      .then(async (reponse) => {
        if (!reponse.ok) throw new Error(reponse.status === 404
          ? 'Artiste introuvable.' : 'Impossible de charger les artistes.');
        const resultat: T = await reponse.json();
        if (!requete.signal.aborted) setDonnees(resultat);
      })
      .catch((cause: unknown) => {
        if (!requete.signal.aborted) setErreur(cause instanceof Error && !(cause instanceof TypeError)
          ? cause.message : 'Impossible de joindre le serveur.');
      });
    return () => requete.abort();
  }, [url, essai]);

  function reessayer() {
    setErreur('');
    setEssai((valeur) => valeur + 1);
  }
  return { donnees, erreur, reessayer };
}

function EtatArtistes({ erreur, reessayer }: { erreur: string; reessayer: () => void }) {
  return <div className="etat-catalogue">
    {erreur ? <><p role="alert">{erreur}</p><button type="button" onClick={reessayer}>Réessayer</button></>
      : <p role="status">Chargement…</p>}
  </div>;
}

export function PortraitArtiste({ artiste, revision = 0 }: { artiste: Artiste; revision?: number }) {
  const [echec, setEchec] = useState(false);
  const initiales = artiste.nom.trim().split(/\s+/).slice(0, 2)
    .map((mot) => Array.from(mot)[0]?.toLocaleUpperCase('fr')).join('');
  return <div className="portrait-artiste">
    {artiste.a_photo && !echec
      ? <img src={`/api/artistes/${artiste.id}/photo?v=${revision}`} alt="" loading="lazy" onError={() => setEchec(true)} />
      : <span aria-hidden="true">{initiales}</span>}
  </div>;
}

function normaliser(texte: string) {
  return texte.toLocaleLowerCase('fr').normalize('NFD').replace(/\p{M}/gu, '');
}

function CarteArtiste({ artiste, apercu = false }: { artiste: Artiste; apercu?: boolean }) {
  const Titre = apercu ? 'h3' : 'h2';
  return <a className="artiste-lien" href={`/artistes/${artiste.id}`}>
    <div className="artiste-photo">
      <PortraitArtiste artiste={artiste} />
      {artiste.concerts_actifs > 0 && <span className="artiste-actif">{artiste.concerts_actifs}
        {artiste.concerts_actifs === 1 ? ' concert disponible' : ' concerts disponibles'}</span>}
    </div>
    <Titre>{artiste.nom}</Titre>
    {artiste.discipline && <p>{artiste.discipline}</p>}
  </a>;
}

export function ArtistesAccueil() {
  const chargement = utiliserArtistes<Artiste[]>('/api/artistes');
  const artistes = chargement.donnees;
  const rangee = useRef<HTMLUListElement>(null);
  const [defilement, setDefilement] = useState({ precedent: false, suivant: false });

  useEffect(() => {
    const liste = rangee.current;
    if (!liste) return;
    function actualiser() {
      if (!liste) return;
      const precedent = liste.scrollLeft > 2;
      const suivant = liste.scrollLeft + liste.clientWidth < liste.scrollWidth - 2;
      setDefilement((avant) => avant.precedent === precedent && avant.suivant === suivant ? avant : { precedent, suivant });
    }
    const taille = new ResizeObserver(actualiser);
    taille.observe(liste);
    liste.addEventListener('scroll', actualiser, { passive: true });
    actualiser();
    return () => {
      taille.disconnect();
      liste.removeEventListener('scroll', actualiser);
    };
  }, [artistes]);

  function avancer(sens: number) {
    const liste = rangee.current;
    if (!liste) return;
    const espacement = parseFloat(getComputedStyle(liste).columnGap);
    liste.scrollBy({
      left: sens * (liste.clientWidth + espacement),
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }

  return <section className="artistes-accueil" aria-labelledby="titre-artistes-accueil">
    <header className="artistes-accueil-entete">
      <h2 className="titre-decouverte" id="titre-artistes-accueil">Artistes</h2>
      <div className="artistes-accueil-actions">
        {(defilement.precedent || defilement.suivant) && <>
          <button className="accueil-commande" type="button" aria-controls="rangee-artistes" aria-label="Artistes précédents"
            aria-disabled={!defilement.precedent} onClick={() => { if (defilement.precedent) avancer(-1); }}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg>
          </button>
          <button className="accueil-commande" type="button" aria-controls="rangee-artistes" aria-label="Artistes suivants"
            aria-disabled={!defilement.suivant} onClick={() => { if (defilement.suivant) avancer(1); }}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
          </button>
        </>}
      </div>
    </header>
    {!artistes ? <EtatArtistes {...chargement} />
      : artistes.length === 0 ? <p className="etat-catalogue">Aucun artiste pour le moment.</p>
      : <ul className="artistes-accueil-rangee" id="rangee-artistes" ref={rangee} role="list">
        {artistes.map((artiste) => <li key={artiste.id}><CarteArtiste artiste={artiste} apercu /></li>)}
      </ul>}
  </section>;
}

export function AnnuaireArtistes() {
  const chargement = utiliserArtistes<Artiste[]>('/api/artistes');
  const [recherche, setRecherche] = useState('');
  const [seulementActifs, setSeulementActifs] = useState(false);
  const artistes = chargement.donnees?.filter((artiste) =>
    (!seulementActifs || artiste.concerts_actifs > 0)
    && normaliser(artiste.nom).includes(normaliser(recherche.trim())));

  return <section className="page-artistes" aria-labelledby="titre-artistes">
    <h1 className="titre-decouverte" id="titre-artistes">Artistes</h1>
    <div className="artistes-filtres">
      <label><input type="checkbox" checked={seulementActifs} onChange={(e) => setSeulementActifs(e.target.checked)} />
        Concerts disponibles</label>
      <input type="search" aria-label="Rechercher un artiste" placeholder="Rechercher un artiste"
        value={recherche} onChange={(e) => setRecherche(e.target.value)} />
    </div>
    {!artistes ? <EtatArtistes {...chargement} /> : artistes.length === 0 ? <p className="etat-catalogue" role="status">Aucun artiste trouvé.</p>
      : <ul className="artistes-grille" role="list">{artistes.map((artiste) => <li key={artiste.id}>
        <CarteArtiste artiste={artiste} />
      </li>)}</ul>}
  </section>;
}

export function ConcertsArtiste({ id }: { id: string }) {
  const chargement = utiliserArtistes<ProfilArtiste>(`/api/artistes/${id}`);
  const artiste = chargement.donnees;

  return <section className="page-artistes">
    <a className="retour-concerts" href="/artistes">← Tous les artistes</a>
    {!artiste ? <EtatArtistes {...chargement} /> : <>
      <header className="artiste-fiche-entete">
        <PortraitArtiste artiste={artiste} />
        <div><h1>{artiste.nom}</h1>{artiste.discipline && <p>{artiste.discipline}</p>}</div>
      </header>
      <section className="artiste-concerts" aria-labelledby="titre-concerts-artiste">
        <h2 id="titre-concerts-artiste">Concerts disponibles</h2>
        {artiste.concerts.length > 0 ? <ul className="grille-concerts" role="list">
          {artiste.concerts.map((concert) => <li key={concert.id}><CarteConcert concert={concert} /></li>)}
        </ul> : <p className="etat-catalogue">Aucun concert disponible pour cet artiste.</p>}
      </section>
    </>}
  </section>;
}
