import { useEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import './assistant-discussion.css';
import { AssistantMesBillets, estBilletAssistant } from './AssistantMesBillets';
import type { BilletAssistant } from './AssistantMesBillets';

type Source = { document: string; passage: number };
type CarteConcert = { id: number; titre: string; artiste: string; lieu: string; dateConcert: string;
  prix: string; stockDisponible: number; aPhoto: boolean; genre: string };
type Message = { id: number; role: 'client' | 'assistant'; texte: string; sources?: Source[]; concerts?: CarteConcert[];
  billets?: BilletAssistant[]; prive?: boolean; connexionRequise?: boolean };
const questions = [
  ['Mes billets', 'Quels sont mes billets ?'],
  ['Concerts ce week-end', 'Il y a des concerts ce week-end ?'],
  ['Mon billet PDF', 'Comment récupérer mon billet PDF ?'],
  ['Un remboursement', 'Comment demander le remboursement de mon billet ?'],
  ['Le paiement', 'Comment fonctionne le paiement sur TickVibe ?'],
];

function Robot({ petit = false }: { petit?: boolean }) {
  return <svg className={`assistant-robot ${petit ? 'assistant-robot-petit' : ''}`} viewBox="0 0 80 80" fill="none" aria-hidden="true">
    <path d="M40 15V9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    <circle cx="40" cy="7" r="4" fill="currentColor" />
    <rect x="5" y="33" width="9" height="17" rx="4.5" fill="currentColor" />
    <rect x="66" y="33" width="9" height="17" rx="4.5" fill="currentColor" />
    <rect x="13" y="19" width="54" height="45" rx="18" fill="currentColor" />
    <rect x="20" y="27" width="40" height="28" rx="11" fill="#202128" />
    <g className="assistant-robot-yeux" fill="#ffda22">
      <rect x="28" y="35" width="5" height="9" rx="2.5" />
      <rect x="47" y="35" width="5" height="9" rx="2.5" />
    </g>
    <path d="M36 47Q40 50 44 47" stroke="#ffda22" strokeWidth="2" strokeLinecap="round" />
    <path d="M27 67H53L56 73H24L27 67Z" fill="currentColor" />
    <path d="M63 16V10M60 13H66" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>;
}

function Icone({ nom }: { nom: 'fermer' | 'envoyer' | 'fleche' }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {nom === 'fermer' ? <path d="m6 6 12 12M18 6 6 18" />
      : nom === 'envoyer' ? <><path d="m4 4 17 8-17 8 3-8-3-8Z" /><path d="M7 12h14" /></>
        : <path d="m9 5 7 7-7 7" />}
  </svg>;
}

function MiniCatalogue({ concerts }: { concerts: CarteConcert[] }) {
  return <div className="assistant-catalogue" aria-label="Concerts trouvés">
    {concerts.map((concert) => {
      const date = new Date(concert.dateConcert);
      const dateLisible = Number.isNaN(date.getTime()) ? 'Date à consulter' : new Intl.DateTimeFormat('fr-MA', {
        day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca',
      }).format(date);
      const prix = new Intl.NumberFormat('fr-MA', { style: 'currency', currency: 'MAD', maximumFractionDigits: 0 }).format(Number(concert.prix));
      return <a className="assistant-carte" key={concert.id} href={`/concerts/${concert.id}`}
        aria-label={`Voir ${concert.titre}, ${dateLisible}, ${prix}`}>
        <img src={concert.aPhoto ? `/api/concerts/${concert.id}/photo` : '/concert-generique.png'} alt="" loading="lazy"
          onError={(evenement) => { evenement.currentTarget.onerror = null;
            if (!evenement.currentTarget.src.endsWith('/concert-generique.png')) evenement.currentTarget.src = '/concert-generique.png'; }} />
        <div className="assistant-carte-infos">
          <span className="assistant-carte-titre">{concert.titre}</span>
          <time dateTime={concert.dateConcert}>{dateLisible}</time>
          <span className="assistant-carte-lieu">{concert.lieu}</span>
          <span className="assistant-carte-bas"><strong>{prix}</strong>
            {concert.stockDisponible <= 0 && <span className="assistant-carte-complet">Complet</span>}</span>
          <span className="assistant-carte-lien">Voir le concert <Icone nom="fleche" /></span>
        </div>
      </a>;
    })}
  </div>;
}

export function AssistantDiscussion() {
  const [ouvert, setOuvert] = useState(false);
  const [brouillon, setBrouillon] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState('');
  const [questionEchouee, setQuestionEchouee] = useState('');
  const declencheur = useRef<HTMLButtonElement>(null);
  const saisie = useRef<HTMLTextAreaElement>(null);
  const fil = useRef<HTMLDivElement>(null);
  const requete = useRef<AbortController | null>(null);
  const identifiant = useRef(0);

  useEffect(() => () => { requete.current?.abort(); }, []);

  useEffect(() => {
    if (ouvert) saisie.current?.focus({ preventScroll: true });
  }, [ouvert]);

  useEffect(() => {
    if (!ouvert || !fil.current) return;
    const dernier = fil.current.querySelector<HTMLElement>('.assistant-message:last-child');
    if (!enCours && dernier && dernier.offsetHeight > fil.current.clientHeight * .75) {
      fil.current.scrollTop += dernier.getBoundingClientRect().top - fil.current.getBoundingClientRect().top - 12;
    } else fil.current.scrollTop = messages.length || enCours || erreur ? fil.current.scrollHeight : 0;
  }, [ouvert, messages, enCours, erreur]);

  function fermer() {
    setOuvert(false);
    declencheur.current?.focus({ preventScroll: true });
  }

  async function envoyer(question: string, reessai = false) {
    const texte = question.trim();
    if (!texte || texte.length > 2000 || requete.current) return;
    const controleur = new AbortController();
    requete.current = controleur;
    setEnCours(true);
    setErreur('');
    setQuestionEchouee('');
    setBrouillon('');
    if (!reessai) setMessages((actuels) => [...actuels, { id: ++identifiant.current, role: 'client', texte }]);
    const delai = window.setTimeout(() => controleur.abort(), 225_000);
    try {
      const reponse = await fetch('/api/assistant/discuter', {
        method: 'POST',
        credentials: 'same-origin', cache: 'no-store',
        headers: { 'Content-Type': 'application/json; charset=utf-8', Accept: 'application/json' },
        body: JSON.stringify({ question: texte, historique: (reessai ? messages.slice(0, -1) : messages)
          .filter((message) => message.role === 'client' || !message.prive).slice(-8)
          .map((message) => ({ role: message.role === 'client' ? 'user' : 'assistant', contenu: message.texte.slice(0, 2000) })) }),
        signal: controleur.signal,
      });
      const resultat: unknown = await reponse.json().catch(() => null);
      const donnees = resultat && typeof resultat === 'object' ? resultat as Record<string, unknown> : null;
      if (!reponse.ok) {
        throw new Error(typeof donnees?.detail === 'string' ? donnees.detail
          : 'L’assistant est momentanément indisponible. Réessaie dans quelques instants.');
      }
      if (donnees?.versionAssistant !== 'catalogue-billets-v5') {
        throw new Error('Cette fonctionnalité nécessite la nouvelle version du backend. Redémarre Spring Boot, puis actualise TickVibe.');
      }
      if (typeof donnees?.reponse !== 'string' || !donnees.reponse.trim()) {
        throw new Error('L’assistant n’a pas renvoyé de réponse. Tu peux réessayer.');
      }
      const sources: Source[] = Array.isArray(donnees.sources) ? donnees.sources.filter((source): source is Source =>
        source !== null && typeof source === 'object' && typeof source.document === 'string'
        && Number.isInteger(source.passage) && source.passage >= 0) : [];
      const concerts: CarteConcert[] = Array.isArray(donnees.concerts) ? donnees.concerts.filter((concert): concert is CarteConcert =>
        concert !== null && typeof concert === 'object' && Number.isSafeInteger(concert.id) && concert.id > 0
        && typeof concert.titre === 'string' && typeof concert.lieu === 'string' && typeof concert.dateConcert === 'string'
        && typeof concert.prix === 'string' && Number.isFinite(Number(concert.prix)) && Number(concert.prix) >= 0
        && Number.isInteger(concert.stockDisponible)).slice(0, 8) : [];
      const billets = Array.isArray(donnees.billets) ? donnees.billets.filter(estBilletAssistant) : [];
      const message: Message = { id: ++identifiant.current, role: 'assistant', texte: donnees.reponse, sources, concerts,
        billets, prive: donnees.prive === true, connexionRequise: donnees.connexionRequise === true };
      setMessages((actuels) => [...(message.prive ? actuels.filter((m) => !m.prive) : actuels), message]);
    } catch (incident) {
      setQuestionEchouee(texte);
      setErreur(controleur.signal.aborted ? 'La réponse prend trop de temps. Réessaie dans quelques instants.'
        : incident instanceof TypeError ? 'Impossible de joindre l’assistant. Vérifie ta connexion et réessaie.'
          : incident instanceof Error ? incident.message : 'Impossible de recevoir la réponse. Réessaie.');
    } finally {
      window.clearTimeout(delai);
      requete.current = null;
      setEnCours(false);
    }
  }

  function soumettre(evenement: FormEvent<HTMLFormElement>) {
    evenement.preventDefault();
    void envoyer(brouillon);
  }

  function clavier(evenement: KeyboardEvent<HTMLTextAreaElement>) {
    if (evenement.key === 'Enter' && !evenement.shiftKey && !evenement.nativeEvent.isComposing) {
      evenement.preventDefault();
      void envoyer(brouillon);
    }
  }

  return <aside className="assistant-widget" aria-label="Aide TickVibe">
    {ouvert && <section className="assistant-panneau" role="dialog" aria-modal="false"
      aria-labelledby="assistant-titre" id="assistant-discussion" onKeyDown={(evenement) => {
        if (evenement.key === 'Escape') { evenement.stopPropagation(); fermer(); }
      }}>
      <header className="assistant-entete">
        <span className="assistant-avatar"><Robot petit /></span>
        <div className="assistant-identite">
          <h2 id="assistant-titre">L’assistant TickVibe</h2>
          <p><span className="assistant-point" />Concerts, billets et aide</p>
        </div>
        <button type="button" className="assistant-fermer" onClick={fermer} aria-label="Fermer la discussion">
          <Icone nom="fermer" />
        </button>
      </header>

      <div className="assistant-fil" ref={fil}>
        {messages.length === 0 && <div className="assistant-bienvenue">
          <div className="assistant-illustration"><span /><Robot /></div>
          <p className="assistant-surtitre">BIENVENUE CHEZ TICKVIBE</p>
          <h3>Un coup de main<br />pour tes billets ?</h3>
          <p>Je t’aide à trouver les concerts à venir, retrouver ton billet ou demander un remboursement.</p>
          <div className="assistant-suggestions" aria-label="Questions rapides">
            {questions.map(([libelle, question]) => <button type="button" key={libelle} onClick={() => void envoyer(question)}>
              {libelle}<Icone nom="fleche" />
            </button>)}
          </div>
        </div>}
        <div className="assistant-messages" role="log" aria-label="Messages de la discussion" aria-live="polite" aria-relevant="additions text">
          {messages.map((message) => <article className={`assistant-message assistant-message-${message.role}`} key={message.id}>
            <span className="assistant-auteur">{message.role === 'client' ? 'Toi' : 'TickVibe'}</span>
            <p>{message.concerts?.length ? message.texte.split('\n\n')[0] : message.texte}</p>
            {!!message.concerts?.length && <MiniCatalogue concerts={message.concerts} />}
            {!!message.billets?.length && <AssistantMesBillets billets={message.billets} />}
            {message.prive && !message.billets?.length && <a className="assistant-billets-tous" href={message.connexionRequise ? '/billets' : '/'}>
              {message.connexionRequise ? 'Accéder à Mes billets →' : 'Explorer les concerts →'}
            </a>}
            {!!message.sources?.length && <details className="assistant-sources">
              <summary>Sources consultées ({message.sources.length})</summary>
              <ul>{message.sources.map((source, index) => <li key={`${source.document}-${source.passage}-${index}`}>
                {source.document}{source.passage > 0 ? ` · passage ${source.passage}` : ''}
              </li>)}</ul>
            </details>}
          </article>)}
        </div>
        {enCours && <div className="assistant-attente" role="status">
          <span className="assistant-points" aria-hidden="true"><i /><i /><i /></span>
          <span>Je consulte TickVibe…</span>
        </div>}
        {erreur && <div className="assistant-erreur" role="alert">
          <p>{erreur}</p>
          <button type="button" onClick={() => void envoyer(questionEchouee, true)}>Réessayer</button>
        </div>}
      </div>

      <footer className="assistant-composition">
        <form onSubmit={soumettre}>
          <label className="assistant-label" htmlFor="assistant-question">Ta question</label>
          <div className="assistant-champ">
            <textarea id="assistant-question" ref={saisie} value={brouillon} maxLength={2000} rows={2}
              placeholder="Écris ta question…" aria-describedby="assistant-aide" onKeyDown={clavier}
              onChange={(evenement) => setBrouillon(evenement.target.value)} />
            <button className="assistant-envoyer" type="submit" disabled={enCours || !brouillon.trim()} aria-label="Envoyer la question">
              <Icone nom="envoyer" />
            </button>
          </div>
          <p id="assistant-aide">{brouillon.length > 1800 ? `${brouillon.length} / 2000 caractères` : 'Assistant IA · Catalogue en direct et guide TickVibe'}</p>
        </form>
      </footer>
    </section>}
    <button className={`assistant-lanceur ${ouvert ? 'assistant-lanceur-ouvert' : ''}`} type="button" ref={declencheur}
      aria-label={ouvert ? 'Fermer l’assistant TickVibe' : 'Discuter avec l’assistant TickVibe'}
      aria-expanded={ouvert} aria-controls="assistant-discussion" aria-haspopup="dialog"
      onClick={() => ouvert ? fermer() : setOuvert(true)}>
      {ouvert ? <Icone nom="fermer" /> : <Robot />}
      {!ouvert && <span className="assistant-lanceur-label">Besoin d’aide ?</span>}
    </button>
  </aside>;
}
