import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { Artiste } from './Artistes';
import { PortraitArtiste } from './Artistes';
import { lirePhotoBase64 } from './PhotoSaisie';

const apiArtistes = '/api/artistes';

export function AdministrationArtistes() {
  const [artistes, setArtistes] = useState<Artiste[] | null>(null);
  const [edition, setEdition] = useState<Artiste | 'nouveau' | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState('');
  const [message, setMessage] = useState('');
  const [essai, setEssai] = useState(0);
  const [revisionsPhotos, setRevisionsPhotos] = useState<Record<number, number>>({});
  const actuel = edition === 'nouveau' ? null : edition;

  useEffect(() => {
    const requete = new AbortController();
    fetch(apiArtistes, { signal: requete.signal })
      .then(async (reponse) => {
        if (!reponse.ok) throw new Error();
        const resultat: Artiste[] = await reponse.json();
        if (!requete.signal.aborted) setArtistes(resultat);
      })
      .catch(() => {
        if (!requete.signal.aborted) setErreur('Impossible de charger les artistes.');
      });
    return () => requete.abort();
  }, [essai]);

  function ouvrir(selection: Artiste | 'nouveau' | null) {
    setErreur('');
    setMessage('');
    setEdition(selection);
  }

  async function enregistrer(evenement: FormEvent<HTMLFormElement>) {
    evenement.preventDefault();
    if (enCours) return;
    const champs = new FormData(evenement.currentTarget);
    const photo = champs.get('photo');
    setEnCours(true);
    setErreur('');
    try {
      const photoBase64 = await lirePhotoBase64(photo instanceof File ? photo : undefined);
      const url = actuel ? `/api/admin/artistes/${actuel.id}` : '/api/admin/artistes';
      const reponse = await fetch(url, {
        method: actuel ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nom: champs.get('nom'), discipline: champs.get('discipline'), photoBase64 }),
      });
      if (!reponse.ok) {
        const erreurs: Record<number, string> = {
          400: 'Vérifie le nom, la discipline et le format de la photo.',
          401: 'Ta session a expiré. Reconnecte-toi.',
          403: 'Cette action est réservée aux administrateurs.',
          409: 'Un artiste porte déjà ce nom.',
          413: 'La photo dépasse 4 Mo ou 16 mégapixels.',
        };
        throw new Error(erreurs[reponse.status] ?? 'Impossible d’enregistrer cet artiste.');
      }
      const resultat: Artiste = await reponse.json();
      if (photoBase64) {
        setRevisionsPhotos((revisions) => ({ ...revisions, [resultat.id]: (revisions[resultat.id] ?? 0) + 1 }));
      }
      setArtistes((liste) => [...(liste ?? []).filter(({ id }) => id !== resultat.id), resultat]
        .sort((a, b) => a.nom.localeCompare(b.nom, 'fr')));
      setEdition(null);
      setMessage(actuel ? 'Profil artiste mis à jour.' : 'Artiste ajouté.');
    } catch (cause) {
      setErreur(cause instanceof Error && !(cause instanceof TypeError) ? cause.message : 'Impossible de joindre le serveur.');
    } finally {
      setEnCours(false);
    }
  }

  return <section className="tb-carte tb-panneau" aria-label="Gestion des artistes">
    <div className="tb-panneau-entete">
      <h2>Profils d’artistes</h2>
      <button type="button" disabled={!artistes || enCours} onClick={() => ouvrir('nouveau')}>Ajouter un artiste</button>
    </div>
    {message && <p className="auth-succes" role="status">{message}</p>}
    {erreur && <p className="auth-erreur" role="alert">{erreur}</p>}
    {edition && <form className="admin-form" key={actuel?.id ?? 'nouveau'} onSubmit={(e) => void enregistrer(e)}>
      <h3>{actuel ? 'Modifier le profil' : 'Nouvel artiste'}</h3>
      <div className="admin-champs">
        <label>Nom de l’artiste<input name="nom" maxLength={150} defaultValue={actuel?.nom} required autoFocus /></label>
        <label>Discipline (facultatif)<input name="discipline" maxLength={100} defaultValue={actuel?.discipline ?? ''} /></label>
        <label className="admin-description">Photo de profil
          {actuel?.a_photo && <img className="admin-photo" src={`${apiArtistes}/${actuel.id}/photo?v=${revisionsPhotos[actuel.id] ?? 0}`} alt="Photo de profil actuelle" />}
          <input type="file" name="photo" accept="image/jpeg,image/png" aria-describedby="formats-portrait" />
          <small id="formats-portrait">JPEG ou PNG, 4 Mo maximum.</small>
        </label>
      </div>
      <div className="admin-actions">
        <button type="submit" disabled={enCours}>{enCours ? 'Enregistrement…' : 'Enregistrer le profil'}</button>
        <button type="button" className="bouton-secondaire" disabled={enCours} onClick={() => ouvrir(null)}>Annuler</button>
      </div>
    </form>}
    {!artistes ? erreur ? <button type="button" onClick={() => { setErreur(''); setEssai((valeur) => valeur + 1); }}>Réessayer</button>
      : <p role="status">Chargement des artistes…</p>
      : artistes.length === 0 ? <p>Aucun artiste enregistré.</p>
      : <ul className="admin-artistes-liste" role="list">{artistes.map((artiste) => <li key={artiste.id}>
        <PortraitArtiste key={revisionsPhotos[artiste.id]} artiste={artiste} revision={revisionsPhotos[artiste.id]} />
        <div><strong>{artiste.nom}</strong>{artiste.discipline && <small>{artiste.discipline}</small>}</div>
        <button className="bouton-secondaire" type="button" disabled={enCours}
          aria-label={`Modifier ${artiste.nom}`} onClick={() => ouvrir(artiste)}>Modifier</button>
      </li>)}</ul>}
  </section>;
}
