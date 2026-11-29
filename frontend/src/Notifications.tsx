import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { IconeCompte } from './IconeCompte';
import './notifications.css';

type Notification = {
  id: string;
  type: 'ACHAT' | 'REMBOURSEMENT' | 'RAPPEL';
  concert: string | null;
  zone: string | null;
  billets: number | null;
  montant: number | null;
  creeLe: string;
  concertLe: string | null;
  lue: boolean;
};

export const evenementNotifications = 'billetterie:notifications';
const dateLocale = new Intl.DateTimeFormat('fr-MA', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Casablanca',
});
const argent = new Intl.NumberFormat('fr-MA', { style: 'currency', currency: 'MAD' });
const lireDate = (iso: string) => dateLocale.format(new Date(iso));

function contenu(notification: Notification) {
  if (notification.type === 'RAPPEL') {
    return {
      titre: 'Ton concert approche',
      message: notification.concertLe
        ? `« ${notification.concert} » aura lieu le ${lireDate(notification.concertLe)}.`
        : `« ${notification.concert} » arrive bientôt.`,
    };
  }
  if (notification.type === 'REMBOURSEMENT') {
    return {
      titre: 'Remboursement simulé accepté',
      message: `Billet ${notification.zone} pour « ${notification.concert} » · ${argent.format(notification.montant ?? 0)}.`,
    };
  }
  const billets = notification.billets === 1 ? 'Ton billet est disponible' : 'Tes billets sont disponibles';
  return {
    titre: 'Achat confirmé',
    message: notification.concert
      ? `${billets} pour « ${notification.concert} » dans Mes billets.`
      : `${billets} dans Mes billets.`,
  };
}

export function Notifications() {
  const id = useId();
  const bloc = useRef<HTMLDivElement>(null);
  const cloche = useRef<HTMLButtonElement>(null);
  const lecture = useRef<AbortController | null>(null);
  const ecriture = useRef(false);
  const [liste, setListe] = useState<Notification[] | null>(null);
  const [ouvert, setOuvert] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState('');
  const nonLues = liste?.filter((notification) => !notification.lue) ?? [];

  const charger = useCallback(async () => {
    if (ecriture.current) return;
    lecture.current?.abort();
    const requete = new AbortController();
    lecture.current = requete;
    try {
      const reponse = await fetch('/api/notifications', { signal: requete.signal, cache: 'no-store' });
      if (!reponse.ok) throw new Error();
      const resultat: Notification[] = await reponse.json();
      if (!requete.signal.aborted) {
        setListe(resultat);
        setErreur('');
      }
    } catch {
      if (!requete.signal.aborted) setErreur('Impossible de charger les notifications.');
    }
  }, []);

  useEffect(() => {
    const actualiser = () => { if (!document.hidden) void charger(); };
    void charger();
    const intervalle = window.setInterval(actualiser, 30_000);
    window.addEventListener('focus', actualiser);
    window.addEventListener(evenementNotifications, actualiser);
    return () => {
      window.clearInterval(intervalle);
      window.removeEventListener('focus', actualiser);
      window.removeEventListener(evenementNotifications, actualiser);
      lecture.current?.abort();
    };
  }, [charger]);

  useEffect(() => {
    if (!ouvert) return;
    function clicExterieur(evenement: PointerEvent) {
      if (evenement.target instanceof Node && !bloc.current?.contains(evenement.target)) setOuvert(false);
    }
    function echap(evenement: KeyboardEvent) {
      if (evenement.key === 'Escape') {
        setOuvert(false);
        cloche.current?.focus();
      }
    }
    document.addEventListener('pointerdown', clicExterieur);
    document.addEventListener('keydown', echap);
    return () => {
      document.removeEventListener('pointerdown', clicExterieur);
      document.removeEventListener('keydown', echap);
    };
  }, [ouvert]);

  async function marquerLues(cles: string[]) {
    if (ecriture.current) return;
    ecriture.current = true;
    lecture.current?.abort();
    setEnCours(true);
    setErreur('');
    try {
      const reponse = await fetch('/api/notifications/lues', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cles),
      });
      if (!reponse.ok) throw new Error();
      setListe((actuelles) => actuelles?.map((notification) =>
        cles.includes(notification.id) ? { ...notification, lue: true } : notification) ?? null);
    } catch {
      setErreur('Impossible de marquer les notifications comme lues. Réessaie.');
    } finally {
      ecriture.current = false;
      setEnCours(false);
    }
  }

  return <div className="notifications" ref={bloc}>
    <button type="button" className="notifications-cloche" ref={cloche} title="Notifications"
      aria-label={nonLues.length ? `Notifications : ${nonLues.length} non lues` : 'Notifications'}
      aria-expanded={ouvert} aria-controls={ouvert ? id : undefined} onClick={() => {
        setOuvert(!ouvert);
        if (!ouvert) void charger();
      }}>
      <IconeCompte nom="notification" />
      {nonLues.length > 0 && <span className="notifications-compteur" aria-hidden="true">{nonLues.length}</span>}
    </button>
    {ouvert && <section className="notifications-panneau" id={id} aria-labelledby={`${id}-titre`}>
      <div className="notifications-entete">
        <h2 id={`${id}-titre`}>Notifications</h2>
        {nonLues.length > 0 && <button className="notifications-toutes" type="button" disabled={enCours}
          onClick={() => { void marquerLues(nonLues.map(({ id: cle }) => cle)); cloche.current?.focus(); }}>
          Tout marquer comme lu
        </button>}
      </div>
      {erreur && <p className="notifications-etat" role="alert">{erreur}</p>}
      {liste === null ? !erreur && <p className="notifications-etat" role="status">Chargement…</p>
        : liste.length === 0 ? <p className="notifications-etat">Aucune notification pour le moment.</p>
        : <ul className="notifications-liste">
          {liste.map((notification) => {
            const { titre, message } = contenu(notification);
            return <li className={notification.lue ? undefined : 'notification-non-lue'} key={notification.id}>
              <span className="notifications-pastille"><IconeCompte nom={notification.type === 'ACHAT' ? 'billets' : 'notification'} /></span>
              <div className="notifications-message">
                <strong>{titre}</strong>
                <p>{message}</p>
                <time dateTime={notification.creeLe}>{lireDate(notification.creeLe)}</time>
              </div>
              {!notification.lue && <button className="notifications-lire" type="button" disabled={enCours}
                aria-label={`Marquer comme lue · ${titre}`} title="Marquer comme lue"
                onClick={() => { void marquerLues([notification.id]); cloche.current?.focus(); }}>●</button>}
            </li>;
          })}
        </ul>}
    </section>}
  </div>;
}
