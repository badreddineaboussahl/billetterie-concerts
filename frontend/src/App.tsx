import { useEffect, useRef, useState } from 'react';
import { Authentification, envoyerAuth } from './Authentification';
import type { Compte } from './Authentification';
import { Catalogue, DetailConcert, MesFavoris } from './Catalogue';
import { AnnuaireArtistes, ArtistesAccueil, ConcertsArtiste } from './Artistes';
import { genresConcert } from './Genres';
import { ajouterAuPanier, billetsIndisponibles, creerPanier, lirePanier, nombreBillets, PagePanier, sauvegarderPanier } from './Panier';
import type { LignePanier } from './Panier';
import { MesBillets } from './MesBillets';
import { ProfilClient } from './ProfilClient';
import { IconeCompte } from './IconeCompte';
import { Notifications } from './Notifications';
import { TableauDeBord } from './TableauDeBord';
import { LogoTickVibe, PageInformation, PiedDePage, titresInformations } from './Informations';
import './catalogue.css';
import { AssistantDiscussion } from './AssistantDiscussion';

type Vue = 'catalogue' | 'connexion' | 'inscription';

function afficherResultats() {
  const titre = document.getElementById('titre-catalogue');
  titre?.focus({ preventScroll: true });
  document.getElementById('catalogue-concerts')?.scrollIntoView();
}

export function App() {
  const [panier, setPanier] = useState(lirePanier);
  const panierInitial = useRef(panier);
  const [verificationPanier, setVerificationPanier] = useState(() => panier.lignes.length > 0);
  const [selectionEnAttente, setSelectionEnAttente] = useState<LignePanier[] | null>(null);
  const [paiementPanier, setPaiementPanier] = useState(false);
  const [paiementConcert, setPaiementConcert] = useState(false);
  const quantitePanier = verificationPanier ? 0 : nombreBillets(panier);
  const [vue, setVue] = useState<Vue>('catalogue');
  const [compte, setCompte] = useState<Compte | null>(null);
  const [emailInscrit, setEmailInscrit] = useState('');
  const [erreur, setErreur] = useState('');
  const [deconnexionEnCours, setDeconnexionEnCours] = useState(false);
  const [sessionEnCours, setSessionEnCours] = useState(true);
  const [recherche, setRecherche] = useState(() => new URLSearchParams(window.location.search).get('q') ?? '');
  const [sombre, setSombre] = useState(() => localStorage.getItem('billetterie-theme') === 'sombre');
  const pagePanier = /^\/panier\/?$/.test(window.location.pathname);
  const pageAdmin = /^\/admin\/?$/.test(window.location.pathname);
  const pageClient = window.location.pathname.match(/^\/(profil|favoris|billets)\/?$/)?.[1];
  const concertId = window.location.pathname.match(/^\/concerts\/(\d+)\/?$/)?.[1];
  const pageArtistes = /^\/artistes\/?$/.test(window.location.pathname);
  const artisteId = window.location.pathname.match(/^\/artistes\/(\d+)\/?$/)?.[1];
  const accueil = window.location.pathname === '/';
  const chemin = window.location.pathname.replace(/\/$/, '');
  const titreInformation = titresInformations.get(chemin);
  const filtreGenre = new URLSearchParams(window.location.search).get('genre');
  const genre = accueil ? genresConcert.find(([cle]) => cle === (filtreGenre === 'andalouse' ? 'chaabi' : filtreGenre)) : undefined;
  const administrateur = compte?.type_compte === 'ADMINISTRATEUR';

  useEffect(() => {
    const initial = panierInitial.current;
    if (!initial.lignes.length) return;
    let actif = true;
    void billetsIndisponibles(initial).then((indisponibles) => {
      if (!actif) return;
      if (indisponibles.size) {
        setPanier((actuel) => {
          const lignes = actuel.lignes.filter((ligne) => !indisponibles.has(ligne));
          return lignes.length === actuel.lignes.length ? actuel : creerPanier(lignes);
        });
      }
      setVerificationPanier(false);
    });
    return () => { actif = false; };
  }, []);

  useEffect(() => {
    sauvegarderPanier(panier);
  }, [panier]);

  useEffect(() => {
    const requete = new AbortController();
    async function retrouverSession() {
      try {
        const reponse = await fetch('/api/auth/session', { signal: requete.signal });
        if (reponse.ok) {
          const profil: Compte = await reponse.json();
          if (!requete.signal.aborted) setCompte((actuel) => actuel ?? profil);
        }
      } catch {
        // Le catalogue est accessible même si la session ne peut pas être vérifiée.
      } finally {
        if (!requete.signal.aborted) setSessionEnCours(false);
      }
    }
    void retrouverSession();
    return () => requete.abort();
  }, []);

  useEffect(() => {
    if (window.location.hash === '#catalogue-concerts' && new URLSearchParams(window.location.search).get('q')?.trim()) {
      afficherResultats();
    }
  }, []);

  function afficher(destination: Vue) {
    setEmailInscrit('');
    setErreur('');
    setVue(destination);
  }

  function ajouter(lignes: LignePanier[]) {
    if (compte?.type_compte === 'CLIENT') {
      setPanier((actuel) => ajouterAuPanier(actuel, lignes));
      setPaiementConcert(true);
    } else {
      setSelectionEnAttente(lignes);
      afficher('connexion');
    }
  }

  function apresInscription(nouveauCompte: Compte) {
    setEmailInscrit(nouveauCompte.email);
    setVue('connexion');
  }

  function apresConnexion(profil: Compte) {
    setCompte(profil);
    if (profil.type_compte === 'CLIENT' && selectionEnAttente) {
      setPanier((actuel) => ajouterAuPanier(actuel, selectionEnAttente));
      setSelectionEnAttente(null);
      setPaiementConcert(true);
    }
    if (profil.type_compte === 'ADMINISTRATEUR' && !pageAdmin) {
      window.location.replace('/admin');
      return;
    }
    if (profil.type_compte === 'CLIENT' && pageAdmin) {
      window.location.replace('/');
      return;
    }
    afficher('catalogue');
  }

  async function deconnecter() {
    setDeconnexionEnCours(true);
    setErreur('');
    try {
      await envoyerAuth('logout', {});
      setCompte(null);
      if (pageAdmin || pageClient) {
        window.location.replace('/');
        return;
      }
      afficher('catalogue');
    } catch {
      setErreur('Impossible de se déconnecter. Réessaie.');
    } finally {
      setDeconnexionEnCours(false);
    }
  }

  if (pageAdmin && administrateur && compte && !sessionEnCours) {
    return <TableauDeBord compte={compte} deconnecter={deconnecter}
      deconnexionEnCours={deconnexionEnCours} erreur={erreur} />;
  }

  return (
    <div className={`site-billetterie ${sombre ? 'theme-sombre' : ''}`}>
      <header className="barre-site">
        <div className="conteneur barre-site-interieur">
          <a className="marque" href="/" onClick={(evenement) => {
            if (accueil && !genre && !evenement.ctrlKey && !evenement.metaKey && !evenement.shiftKey && !evenement.altKey) {
              evenement.preventDefault();
              setRecherche('');
              afficher('catalogue');
            }
          }}>
            <LogoTickVibe />
          </a>
          <form className="recherche-site" role="search" onSubmit={(evenement) => {
            evenement.preventDefault();
            const terme = recherche.trim();
            if (!terme) return;
            if (!accueil || vue !== 'catalogue') {
              window.location.assign(`/?q=${encodeURIComponent(terme)}#catalogue-concerts`);
              return;
            }
            afficherResultats();
          }}>
            <button className="bouton-recherche" type="submit" aria-label="Rechercher" title="Rechercher">
              <span className="loupe" aria-hidden="true" />
            </button>
            <input type="search" aria-label="Rechercher un concert, un lieu ou un artiste"
              placeholder="Rechercher des concerts, des lieux ou des artistes" value={recherche}
              onChange={(evenement) => { setRecherche(evenement.target.value); afficher('catalogue'); }} />
          </form>
          <nav className="menu-compte" aria-label="Compte">
            <a className="icone-compte icone-compte-panier" href="/panier" title="Mon panier"
              aria-label={quantitePanier ? `Mon panier, ${quantitePanier} ${quantitePanier === 1 ? 'billet' : 'billets'}` : 'Mon panier'}
              aria-current={pagePanier ? 'page' : undefined}>
              <IconeCompte nom="panier" />
              {quantitePanier > 0 && <span className="panier-compteur" aria-hidden="true">{quantitePanier}</span>}
            </a>
            <button className="bouton-theme" type="button" aria-label="Mode sombre" aria-pressed={sombre}
              onClick={() => { localStorage.setItem('billetterie-theme', sombre ? 'clair' : 'sombre'); setSombre(!sombre); }}>
              <span aria-hidden="true">{sombre ? '☀' : '☾'}</span>
            </button>
            {compte ? (
              <>
                <Notifications key={compte.id} />
                {administrateur && <span className="compte-nom">{compte.prenom} {compte.nom}</span>}
                {administrateur && !pageAdmin && <a className="lien-admin" href="/admin">Tableau de bord</a>}
                {compte.type_compte === 'CLIENT' && <>
                  <a className="icone-compte" href="/profil" aria-label="Mon profil" title="Mon profil"
                    aria-current={pageClient === 'profil' ? 'page' : undefined}><IconeCompte nom="profil" /></a>
                  <a className="icone-compte" href="/favoris" aria-label="Mes favoris" title="Mes favoris"
                    aria-current={pageClient === 'favoris' ? 'page' : undefined}><IconeCompte nom="favoris" /></a>
                  <a className="icone-compte" href="/billets" aria-label="Mes billets" title="Mes billets"
                    aria-current={pageClient === 'billets' ? 'page' : undefined}><IconeCompte nom="billets" /></a>
                </>}
                <button className="bouton-secondaire" type="button" onClick={deconnecter} disabled={deconnexionEnCours}>
                  Se déconnecter
                </button>
              </>
            ) : (
              <>
                <button className="bouton-secondaire" type="button" onClick={() => afficher('connexion')}>Se connecter</button>
                <button type="button" onClick={() => afficher('inscription')}>Créer un compte</button>
              </>
            )}
          </nav>
        </div>
        <nav className="conteneur barre-genres" aria-label="Genres et artistes">
          <a href="/" aria-current={accueil && !genre && vue === 'catalogue' ? 'page' : undefined}>Tous les événements</a>
          {genresConcert.map(([cle, libelle]) => <a key={cle} href={`/?genre=${cle}`}
            aria-current={genre?.[0] === cle && vue === 'catalogue' ? 'page' : undefined}>{libelle}</a>)}
          <a href="/artistes" aria-current={pageArtistes || artisteId ? 'page' : undefined}>Artistes</a>
        </nav>
      </header>
      <main className="conteneur">
        {erreur && <p className="auth-erreur" role="alert">{erreur}</p>}
        {(pageAdmin || pageClient || pagePanier) && sessionEnCours ? <p role="status">Vérification de la session…</p>
          : vue !== 'catalogue' ? (
          <Authentification key={vue} mode={vue} emailInitial={emailInscrit}
            message={emailInscrit ? 'Compte créé. Tu peux maintenant te connecter.' : ''}
            onSucces={vue === 'inscription' ? apresInscription : apresConnexion} />
          ) : pageAdmin ? (
            <section aria-labelledby="titre-acces-admin">
              <h1 id="titre-acces-admin">Espace administrateur</h1>
              <p>{compte ? 'Ce compte ne peut pas accéder au tableau de bord.' : 'Connecte-toi avec ton compte administrateur.'}</p>
              {!compte && <button type="button" onClick={() => afficher('connexion')}>Se connecter</button>}
            </section>
          ) : pageClient ? (
            compte?.type_compte === 'CLIENT' ? (
              pageClient === 'profil' ? <ProfilClient compte={compte} actualiser={setCompte} />
                : pageClient === 'billets' ? <MesBillets compte={compte} /> : <MesFavoris />
            ) : <section>
              <h1 className={pageClient === 'favoris' ? 'titre-decouverte' : undefined}>
                {pageClient === 'profil' ? 'Mon profil' : pageClient === 'billets' ? 'Mes billets' : 'Mes favoris'}
              </h1>
              <p>Connecte-toi avec un compte client pour accéder à cette page.</p>
              {!compte && <button type="button" onClick={() => afficher('connexion')}>Se connecter</button>}
            </section>
          ) : pagePanier ? <PagePanier compte={compte} panier={panier} actualiser={setPanier} verification={verificationPanier}
            connecter={() => afficher('connexion')}
            commander={() => setPaiementPanier(true)} retour={paiementPanier ? () => setPaiementPanier(false) : undefined} />
          : concertId ? <DetailConcert id={concertId} compte={compte}
            sessionEnCours={sessionEnCours} connecter={apresConnexion} panier={panier}
            ajouter={administrateur ? undefined : ajouter}
            paiement={paiementConcert ? <PagePanier compte={compte} panier={panier} actualiser={setPanier} verification={verificationPanier}
              connecter={() => afficher('connexion')} retour={() => setPaiementConcert(false)} /> : undefined} />
          : titreInformation ? <PageInformation chemin={chemin} titre={titreInformation} />
          : artisteId ? <ConcertsArtiste id={artisteId} />
          : pageArtistes ? <AnnuaireArtistes />
          : <>
            <Catalogue recherche={recherche} genre={genre} />
            {accueil && !genre && !recherche.trim() && <ArtistesAccueil />}
          </>}
      </main>
      <PiedDePage />
      <AssistantDiscussion key={compte ? `${compte.id}-${compte.type_compte}` : 'visiteur'} />
    </div>
  );
}
