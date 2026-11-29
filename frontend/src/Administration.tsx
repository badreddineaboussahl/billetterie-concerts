import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { Artiste } from './Artistes';
import { genresConcert } from './Genres';
import { lirePhotoBase64 } from './PhotoSaisie';

type Concert = {
  id: number;
  titre: string;
  artiste: string;
  artiste_id?: number | null;
  genre?: string | null;
  description: string;
  date_concert: string;
  lieu: string;
  prix_billet: number;
  capacite: number;
  stock_disponible: number;
  statut: 'BROUILLON' | 'PUBLIE';
  a_photo: boolean;
  adresse?: string;
  latitude?: number;
  longitude?: number;
  zones?: Zone[];
};

type Zone = { nom: string; prix: number; capacite?: number | null };
const zonesInitiales = ['STANDARD', 'VIP', 'BACKSTAGE PASS'];
function preparerZones(tarifs: Zone[], prixGeneral?: number) {
  const zones = zonesInitiales.map((nom) => {
    const tarif = tarifs.find((zone) => zone.nom.trim().toUpperCase() === nom);
    return { nom, prix: tarif?.prix ?? (nom === 'STANDARD' ? prixGeneral : undefined), capacite: tarif?.capacite };
  });
  const anciennesZones = tarifs.filter(({ nom }) => !zonesInitiales.includes(nom.trim().toUpperCase()));
  return [...zones, ...anciennesZones];
}

const capaciteMax = 2147483647;
const adresse = '/api/admin/concerts';
const formatDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
const formatPrix = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export async function appeler<T>(url: string, options?: RequestInit): Promise<T> {
  const reponse = await fetch(url, options);
  if (reponse.ok) return reponse.json();

  const messages: Record<number, string> = {
    400: 'Vérifie les informations du concert.',
    401: 'Ta session a expiré. Reconnecte-toi.',
    403: 'Cet espace est réservé aux administrateurs.',
    404: url.endsWith('/zones') ? 'La route des zones est indisponible. Relance le backend de ce projet puis réessaie.'
      : url.startsWith(`${adresse}/`) ? 'Ce concert est introuvable.'
      : 'Cette rubrique est indisponible sur le serveur. Redémarre Spring Boot et réessaie.',
    409: 'La capacité doit couvrir les places déjà attribuées.',
    413: 'La photo dépasse 4 Mo ou 16 mégapixels.',
  };
  throw new Error(messages[reponse.status] ?? 'Le service est momentanément indisponible.');
}

function dateLocale(iso: string) {
  const date = new Date(iso);
  const dateAjustee = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return dateAjustee.toISOString().slice(0, 23);
}

export function Administration() {
  const [concerts, setConcerts] = useState<Concert[] | null>(null);
  const [artistes, setArtistes] = useState<Artiste[] | null>(null);
  const [erreurArtistes, setErreurArtistes] = useState(false);
  const [essai, setEssai] = useState(0);
  const [edition, setEdition] = useState<Concert | 'nouveau' | null>(null);
  const [operation, setOperation] = useState(false);
  const [erreur, setErreur] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [zones, setZones] = useState<ReturnType<typeof preparerZones>>([]);

  useEffect(() => {
    const requete = new AbortController();
    appeler<Artiste[]>('/api/artistes', { signal: requete.signal })
      .then((resultat) => {
        if (!requete.signal.aborted) { setArtistes(resultat); setErreurArtistes(false); }
      })
      .catch(() => { if (!requete.signal.aborted) setErreurArtistes(true); });
    appeler<Concert[]>(adresse, { signal: requete.signal })
      .then((resultat) => { if (!requete.signal.aborted) setConcerts(resultat); })
      .catch((cause: unknown) => {
        if (!requete.signal.aborted) {
          setErreur(cause instanceof Error && !(cause instanceof TypeError)
            ? cause.message : 'Impossible de charger les concerts.');
        }
      });
    return () => requete.abort();
  }, [essai]);

  async function ouvrirFormulaire(concert: Concert | 'nouveau' | null) {
    setErreur('');
    setConfirmation('');
    if (!concert || concert === 'nouveau') {
      setZones(concert === 'nouveau' ? preparerZones([]) : []);
      setEdition(concert);
      return;
    }
    setOperation(true);
    try {
      const tarifs = concert.zones ?? await appeler<Zone[]>(`${adresse}/${concert.id}/zones`);
      setZones(preparerZones(tarifs, concert.prix_billet));
      setEdition(concert);
    } catch (cause) {
      setErreur(cause instanceof Error ? cause.message : 'Impossible de charger les zones.');
    } finally {
      setOperation(false);
    }
  }

  async function enregistrer(url: string, method: 'POST' | 'PUT', corps: object, message: string, photo?: File) {
    setOperation(true);
    setErreur('');
    setConfirmation('');
    try {
      const photoBase64 = await lirePhotoBase64(photo);
      const concert = await appeler<Concert>(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...corps, photoBase64 }),
      });
      setConcerts((actuels) => [...(actuels ?? []).filter(({ id }) => id !== concert.id), concert]
        .sort((a, b) => new Date(a.date_concert).getTime() - new Date(b.date_concert).getTime() || a.id - b.id));
      setEdition(null);
      setConfirmation(message);
    } catch (cause) {
      setErreur(cause instanceof Error && !(cause instanceof TypeError)
        ? cause.message : 'Impossible de joindre le serveur.');
    } finally {
      setOperation(false);
    }
  }

  async function supprimer(concert: Concert) {
    if (!window.confirm(`Supprimer « ${concert.titre} » du catalogue ? Les billets déjà émis restent valables.`)) return;
    setOperation(true);
    setErreur('');
    setConfirmation('');
    try {
      const reponse = await fetch(`${adresse}/${concert.id}`, { method: 'DELETE' });
      if (!reponse.ok) throw new Error(reponse.status === 401
        ? 'Ta session a expiré. Reconnecte-toi.' : 'Impossible de supprimer ce concert.');
      setConcerts((actuels) => (actuels ?? []).filter(({ id }) => id !== concert.id));
      setConfirmation('Concert supprimé du catalogue.');
    } catch (cause) {
      setErreur(cause instanceof Error && !(cause instanceof TypeError)
        ? cause.message : 'Impossible de joindre le serveur.');
    } finally {
      setOperation(false);
    }
  }

  const concertEdite = edition === 'nouveau' ? null : edition;
  const capaciteTotale = zones.reduce((total, zone) => total + (zone.capacite ?? 0), 0);

  function soumettre(evenement: FormEvent<HTMLFormElement>) {
    evenement.preventDefault();
    if (operation) return;
    if (capaciteTotale < 1 || capaciteTotale > capaciteMax) {
      setErreur('La capacité totale doit être comprise entre 1 et 2 147 483 647 places.');
      return;
    }
    const champs = new FormData(evenement.currentTarget);
    const photo = champs.get('photo');
    const corps = {
      titre: champs.get('titre'),
      artisteId: Number(champs.get('artisteId')),
      genre: champs.get('genre'),
      lieu: champs.get('lieu'),
      adresse: String(champs.get('adresse') ?? '').trim(),
      latitude: champs.get('latitude') || null,
      longitude: champs.get('longitude') || null,
      zones: zones.map(({ nom, capacite }, index) => ({ nom, prix: champs.get(`prix-${index}`), capacite })),
      description: champs.get('description'),
      dateConcert: new Date(String(champs.get('dateConcert'))).toISOString(),
      prixBillet: champs.get('prix-0'),
      capacite: capaciteTotale,
    };
    void enregistrer(concertEdite ? `${adresse}/${concertEdite.id}` : adresse,
      concertEdite ? 'PUT' : 'POST', corps, concertEdite ? 'Concert modifié.' : 'Brouillon créé.',
      photo instanceof File && photo.size ? photo : undefined);
  }

  const publies = concerts?.filter((concert) => concert.statut === 'PUBLIE').length;

  return (
    <>
      {concerts && (
        <dl className="admin-chiffres">
          <div><dt>Concerts</dt><dd>{concerts.length}</dd></div>
          <div><dt>Publiés</dt><dd>{publies}</dd></div>
          <div><dt>Brouillons</dt><dd>{concerts.length - (publies ?? 0)}</dd></div>
        </dl>
      )}
      <section aria-labelledby="admin-concerts">
        <div className="admin-entete">
          <h2 id="admin-concerts">Liste des concerts</h2>
          {concerts && <button type="button" disabled={operation} onClick={() => ouvrirFormulaire('nouveau')}>Ajouter un concert</button>}
        </div>
        {confirmation && <p className="auth-succes" role="status">{confirmation}</p>}
        {edition && (
          <form className="admin-form" key={concertEdite?.id ?? 'nouveau'} onSubmit={soumettre}>
            <h3>{concertEdite ? 'Modifier le concert' : 'Nouveau concert'}</h3>
            <div className="admin-champs">
              <label>Titre<input name="titre" defaultValue={concertEdite?.titre} required maxLength={150} autoFocus /></label>
              <label>Artiste<select key={artistes ? 'artistes' : 'chargement'} name="artisteId" required
                defaultValue={concertEdite?.artiste_id ?? ''} disabled={!artistes?.length}>
                <option value="" disabled>Sélectionner un artiste</option>
                {artistes?.map((artiste) => <option key={artiste.id} value={artiste.id}>{artiste.nom}</option>)}
              </select></label>
              <label>Type de concert<select name="genre" required defaultValue={concertEdite?.genre ?? ''}>
                <option value="" disabled>Sélectionner un type</option>
                {genresConcert.map(([cle, libelle]) => <option key={cle} value={cle}>{libelle}</option>)}
              </select></label>
              {erreurArtistes && <small className="admin-description" role="alert">
                Impossible de charger les artistes. <button type="button" className="bouton-secondaire"
                  onClick={() => setEssai((valeur) => valeur + 1)}>Réessayer</button>
              </small>}
              {artistes?.length === 0 && <small className="admin-description">Ajoute d’abord un profil dans <a href="#artistes">Gestion des artistes</a>.</small>}
              <label>Lieu<input name="lieu" defaultValue={concertEdite?.lieu} required maxLength={200} /></label>
              <label>Adresse<input name="adresse" defaultValue={concertEdite?.adresse} maxLength={300} /></label>
              <label>Latitude<input name="latitude" type="number" min={-85} max={85} step="any" defaultValue={concertEdite?.latitude} aria-describedby="aide-coordonnees" /></label>
              <label>Longitude<input name="longitude" type="number" min={-180} max={180} step="any" defaultValue={concertEdite?.longitude} aria-describedby="aide-coordonnees" /></label>
              <small className="admin-description" id="aide-coordonnees">Renseigne les deux coordonnées pour afficher le repère sur la carte.</small>
              <label>Date et heure du concert<input name="dateConcert" type="datetime-local" step="any" required
                defaultValue={concertEdite ? dateLocale(concertEdite.date_concert) : undefined} /></label>
              <label className="admin-description">Description<textarea name="description" rows={3} maxLength={3000}
                defaultValue={concertEdite?.description} required /></label>
              <label className="admin-description">Photo du concert
                {concertEdite?.a_photo && <img className="admin-photo" src={`${adresse}/${concertEdite.id}/photo`} alt="Photo actuelle" />}
                <input name="photo" type="file" accept="image/jpeg,image/png" aria-describedby="formats-photo" />
                <small id="formats-photo">JPEG ou PNG, 4 Mo maximum.</small>
              </label>
            </div>
            <fieldset className="admin-zones" disabled={operation}>
              <legend>Zones tarifaires</legend>
              {zones.map(({ nom, prix, capacite }, index) => (
                <div className="admin-champs admin-zone" key={nom} role="group" aria-label={nom}>
                  <strong>{nom}</strong>
                  <label>Prix en MAD<input name={`prix-${index}`} type="number" defaultValue={prix}
                    min={0} max={9999999999.99} step="0.01" required /></label>
                  <label>Nombre de places<input type="number" min={0} max={capaciteMax}
                    step={1} value={capacite ?? ''} required
                    onChange={(evenement) => {
                      const valeur = evenement.currentTarget.value;
                      setZones((actuelles) => actuelles.map((zone, position) => position === index
                        ? { ...zone, capacite: valeur === '' ? null : Number(valeur) } : zone));
                    }} /></label>
                </div>
              ))}
            </fieldset>
            <div className="admin-champs">
              <label>Capacité totale<input type="number" value={capaciteTotale} readOnly /></label>
            </div>
            {erreur && <p className="auth-erreur" role="alert">{erreur}</p>}
            <div className="admin-actions">
              <button type="submit" disabled={operation || !artistes?.length}>{concertEdite ? 'Enregistrer les modifications' : 'Enregistrer le brouillon'}</button>
              <button type="button" className="bouton-secondaire" disabled={operation} onClick={() => ouvrirFormulaire(null)}>Annuler</button>
            </div>
          </form>
        )}
        {!edition && erreur && <p className="auth-erreur" role="alert">{erreur}</p>}
        {!concerts && (erreur
          ? <button type="button" onClick={() => { setErreur(''); setEssai(essai + 1); }}>Réessayer</button>
          : <p role="status">Chargement des concerts…</p>)}
        {concerts?.length === 0 && <p className="message">Aucun concert enregistré.</p>}
        {!!concerts?.length && (
          <div className="admin-table">
            <table aria-label="Concerts">
              <thead><tr><th scope="col">Concert</th><th scope="col">Date et lieu</th><th scope="col">Prix</th>
                <th scope="col">Places disponibles</th><th scope="col">Statut</th><th scope="col">Actions</th></tr></thead>
              <tbody>
                {concerts.map((concert) => (
                  <tr key={concert.id}>
                    <th scope="row">{concert.titre}<small>{concert.artiste}
                      {concert.genre ? ` · ${genresConcert.find(([cle]) => cle === concert.genre)?.[1] ?? ''}` : ''}
                    </small></th>
                    <td><time dateTime={concert.date_concert}>{formatDate.format(new Date(concert.date_concert))}</time><small>{concert.lieu}</small></td>
                    <td>{formatPrix.format(concert.prix_billet)}</td>
                    <td>
                      {concert.stock_disponible} / {concert.capacite}
                      {concert.stock_disponible <= 0 && <div><span className="admin-statut complet">Complet</span></div>}
                    </td>
                    <td><span className={`admin-statut ${concert.statut === 'PUBLIE' ? 'publie' : ''}`}>
                      {concert.statut === 'PUBLIE' ? 'Publié' : 'Brouillon'}
                    </span></td>
                    <td><div className="admin-actions">
                      <button type="button" className="bouton-secondaire" disabled={operation}
                        aria-label={`Modifier ${concert.titre}`} onClick={() => ouvrirFormulaire(concert)}>Modifier</button>
                      <button type="button" className="bouton-secondaire admin-supprimer" disabled={operation || edition !== null}
                        aria-label={`Supprimer ${concert.titre}`} onClick={() => void supprimer(concert)}>Supprimer</button>
                      {concert.statut === 'BROUILLON' && (
                        <button type="button" disabled={operation || edition !== null} aria-label={`Publier ${concert.titre}`}
                          onClick={() => void enregistrer(`${adresse}/${concert.id}/publier`, 'POST', {}, 'Concert publié dans le catalogue.')}>Publier</button>
                      )}
                    </div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
