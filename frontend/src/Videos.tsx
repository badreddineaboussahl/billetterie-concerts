import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import './videos.css';

type Video = { id: number; titre: string };

function utiliserVideos() {
  const [videos, setVideos] = useState<Video[] | null>(null);
  const [erreur, setErreur] = useState('');
  const [essai, setEssai] = useState(0);
  useEffect(() => {
    const controle = new AbortController();
    fetch('/api/videos', { signal: controle.signal, cache: 'no-store' })
      .then(async (reponse) => {
        if (!reponse.ok) throw new Error();
        setVideos(await reponse.json());
      }).catch(() => {
        if (!controle.signal.aborted) setErreur('Impossible de charger les vidéos.');
      });
    return () => controle.abort();
  }, [essai]);
  return { videos, setVideos, erreur, reessayer: () => { setErreur(''); setEssai((e) => e + 1); } };
}

export function AccueilVideos({ children }: { children: ReactNode }) {
  const { videos, erreur, reessayer } = utiliserVideos();
  const [position, setPosition] = useState({ index: 0, precedente: null as number | null, tour: 0 });
  const [son, setSon] = useState(false);
  const [lectureBloquee, setLectureBloquee] = useState(false);
  const selection = videos?.[position.index % (videos.length || 1)];
  const lecteur = useRef<HTMLVideoElement>(null);
  const precedent = useRef<HTMLVideoElement>(null);
  const minuteur = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    precedent.current?.pause();
    setLectureBloquee(false);
    const video = lecteur.current;
    if (!video) return;
    let actif = true;
    video.muted = !son;
    void video.play().catch(() => {
      if (!actif) return;
      video.muted = true;
      setSon(false);
      void video.play().catch(() => { if (actif) setLectureBloquee(true); });
    });
    return () => {
      actif = false;
      video.pause();
      if (minuteur.current) clearTimeout(minuteur.current);
      minuteur.current = null;
    };
  }, [selection?.id, position.tour]);

  function demarrerMinuteur() {
    setLectureBloquee(false);
    if (minuteur.current) return;
    minuteur.current = setTimeout(() => {
      minuteur.current = null;
      if (!videos || videos.length < 2) return;
      setPosition((p) => ({ index: (p.index + 1) % videos.length, precedente: p.index, tour: p.tour + 1 }));
    }, 15000);
  }

  async function basculerSon() {
    const video = lecteur.current;
    if (!video) return;
    const activer = !son;
    video.muted = !activer;
    try {
      await video.play();
      setSon(activer);
      setLectureBloquee(false);
    } catch {
      video.muted = true;
      setSon(false);
      setLectureBloquee(true);
    }
  }

  return <div className={`accueil-medias${selection ? ' avec-video' : ''}`}>
    {children}
    {selection && <aside className="banniere-video" aria-label="Vidéos de concerts">
      {[...new Set([position.precedente, position.index])].filter((i) => i !== null).map((index) => {
        const video = videos?.[index!];
        if (!video) return null;
        const active = index === position.index;
        return <video key={`${video.id}-${active ? position.tour : position.tour - 1}`}
          className={active ? 'video-plan video-plan-actif' : 'video-plan video-plan-precedent'}
          ref={active ? lecteur : precedent} autoPlay={active} muted={!active || !son} playsInline loop
          preload={active ? 'auto' : 'none'} controls={false} disablePictureInPicture disableRemotePlayback
          aria-label={active ? video.titre : undefined} aria-hidden={!active}
          onPlaying={active ? demarrerMinuteur : undefined} tabIndex={-1}
          src={`/api/videos/${video.id}/contenu`} />;
      })}
      <button className="video-son" type="button" onClick={() => void basculerSon()}
        aria-label={son ? 'Couper le son' : 'Activer le son'} aria-pressed={son} title={son ? 'Couper le son' : 'Activer le son'}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M11 5 6 9H3v6h3l5 4V5Z" />
          {son ? <><path d="M15 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14" /></>
            : <path d="m16 9 5 6m0-6-5 6" />}
        </svg>
      </button>
      {lectureBloquee && <button className="video-reprendre" type="button" onClick={() => void basculerSon()}>Lire la vidéo</button>}
    </aside>}
    {erreur && <div className="videos-erreur" role="status">{erreur} <button type="button" className="bouton-secondaire" onClick={reessayer}>Réessayer</button></div>}
  </div>;
}

export function AdministrationVideos() {
  const { videos, setVideos, erreur, reessayer } = utiliserVideos();
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState('');
  const [echec, setEchec] = useState('');

  async function ajouter(evenement: FormEvent<HTMLFormElement>) {
    evenement.preventDefault();
    if (occupe) return;
    const formulaire = evenement.currentTarget;
    const donnees = new FormData(formulaire);
    const video = donnees.get('video');
    setEchec('');
    setMessage('');
    if (!(video instanceof File) || !video.size || video.size > 50 * 1024 * 1024) {
      setEchec('Choisis une vidéo MP4 de 50 Mo maximum.');
      return;
    }
    setOccupe(true);
    try {
      const reponse = await fetch('/api/admin/videos', { method: 'POST', body: donnees });
      if (!reponse.ok) throw new Error(reponse.status === 413 ? 'La vidéo dépasse 50 Mo.'
        : reponse.status === 400 ? 'Vérifie le titre et le format MP4 de la vidéo.'
        : 'Impossible d’ajouter la vidéo. Vérifie ta session administrateur.');
      const resultat: Video = await reponse.json();
      setVideos((liste) => [resultat, ...(liste ?? [])]);
      formulaire.reset();
      setMessage('Vidéo ajoutée à l’accueil.');
    } catch (cause) { setEchec(cause instanceof Error ? cause.message : 'Impossible de joindre le serveur.'); }
    finally { setOccupe(false); }
  }

  async function supprimer(video: Video) {
    if (occupe || !confirm(`Supprimer « ${video.titre} » de l’accueil ?`)) return;
    setOccupe(true);
    setMessage('');
    setEchec('');
    try {
      const reponse = await fetch(`/api/admin/videos/${video.id}`, { method: 'DELETE' });
      if (!reponse.ok && reponse.status !== 404) throw new Error();
      setVideos((liste) => liste?.filter(({ id }) => id !== video.id) ?? []);
      setMessage('Vidéo supprimée de l’accueil.');
    } catch { setEchec('Impossible de supprimer cette vidéo. Vérifie ta session administrateur.'); }
    finally { setOccupe(false); }
  }

  return <section className="tb-carte tb-panneau" aria-label="Gestion des bannières vidéo">
    <h2>Ajouter une vidéo de concert</h2>
    <form className="admin-form" onSubmit={(e) => void ajouter(e)}>
      <label>Titre<input name="titre" maxLength={150} required disabled={occupe} /></label>
      <label>Vidéo<input type="file" name="video" accept="video/mp4,.mp4" required disabled={occupe} aria-describedby="format-video" /></label>
      <small id="format-video">MP4, 50 Mo maximum. La dernière vidéo ajoutée apparaît en premier.</small>
      <button type="submit" disabled={occupe || !videos}>{occupe ? 'Traitement en cours…' : 'Ajouter la vidéo'}</button>
    </form>
    {message && <p role="status" className="auth-succes">{message}</p>}
    {echec && <p role="alert" className="auth-erreur">{echec}</p>}
    {erreur ? <p role="alert">{erreur} <button type="button" onClick={reessayer}>Réessayer</button></p>
      : !videos ? <p role="status">Chargement…</p>
      : videos.length === 0 ? <p>Aucune vidéo sur l’accueil.</p>
      : <ul className="admin-videos">{videos.map((video) => <li key={video.id}>
        <video controls playsInline preload="none" aria-label={video.titre} src={`/api/videos/${video.id}/contenu`} />
        <div><h3>{video.titre}</h3>
          <button type="button" className="bouton-secondaire" disabled={occupe} onClick={() => void supprimer(video)}>Supprimer</button>
        </div>
      </li>)}</ul>}
  </section>;
}
