export async function lirePhotoBase64(photo?: File) {
  if (!photo?.size) return undefined;
  if (photo.size > 4 * 1024 * 1024) throw new Error('Choisis une photo de 4 Mo maximum.');
  return new Promise<string>((resolve, reject) => {
    const lecteur = new FileReader();
    lecteur.onload = () => resolve(String(lecteur.result).split(',')[1]);
    lecteur.onerror = () => reject(new Error('Impossible de lire cette photo.'));
    lecteur.readAsDataURL(photo);
  });
}
