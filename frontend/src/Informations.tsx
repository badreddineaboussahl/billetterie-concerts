import { useEffect } from 'react';
import './informations.css';

const telephone = '0714758755';
const email = 'TickVibe@gmail.com';
const lienTelephone = 'tel:+212714758755';
const lienEmail = `mailto:${email}`;

const liensAide = [
  ['/faq', 'FAQ'],
  ['/contact', 'Support et contact'],
  ['/e-billet', 'Billet électronique'],
  ['/remboursements', 'Annulation et remboursement'],
] as const;

const liensPlateforme = [
  ['/a-propos', 'À propos de nous'],
  ['/', 'Tous les événements'],
  ['/artistes', 'Artistes'],
] as const;

const liensConditions = [
  ['/conditions-utilisation', 'Conditions d’utilisation'],
  ['/confidentialite', 'Confidentialité'],
] as const;

export const titresInformations = new Map<string, string>([
  ...liensAide, liensPlateforme[0], ...liensConditions,
]);

export function LogoTickVibe({ className = '' }: { className?: string }) {
  return <span className={`logo-tickvibe ${className}`}>
    <img src="/tickvibe.png" alt="TickVibe" width={760} height={166} />
    <img className="logo-tickvibe-sombre" src="/tickvibe-sombre.png" alt="TickVibe" width={760} height={166} />
  </span>;
}

function Liens({ items }: { items: readonly (readonly [string, string])[] }) {
  return <ul role="list">{items.map(([url, libelle]) => <li key={url}>
    <a href={url} aria-current={window.location.pathname.replace(/\/$/, '') === url ? 'page' : undefined}>{libelle}</a>
  </li>)}</ul>;
}

function Contacts() {
  return <address className="tickvibe-contacts">
    <a href={lienTelephone}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3H4a1 1 0 0 0-1 1 17 17 0 0 0 17 17 1 1 0 0 0 1-1v-3l-5-2-2 2a13 13 0 0 1-7-7l2-2-2-5Z" /></svg>
      {telephone}
    </a>
    <a href={lienEmail}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m4 7 8 6 8-6" /></svg>
      {email}
    </a>
  </address>;
}

export function PiedDePage() {
  return <footer className="tickvibe-footer">
    <div className="conteneur">
      <div className="tickvibe-footer-grille">
        <div className="tickvibe-footer-intro">
          <a className="tickvibe-footer-marque" href="/" aria-label="TickVibe – Accueil"><LogoTickVibe /></a>
          <p>Votre billetterie en ligne et centralisée. Présents aux meilleurs événements du Maroc !</p>
          <h2>Service client</h2>
          <Contacts />
        </div>
        <nav aria-label="Informations et assistance">
          <h2>Informations</h2>
          <Liens items={liensAide} />
        </nav>
        <nav aria-label="Découvrir TickVibe">
          <h2>TickVibe</h2>
          <Liens items={liensPlateforme} />
        </nav>
        <div className="tickvibe-footer-paiement">
          <h2>Paiement</h2>
          <p>Paiement simulé par Visa ou Mastercard. Utilisez les cartes de test affichées lors du paiement.</p>
        </div>
      </div>
      <div className="tickvibe-footer-bas">
        <span>© {new Date().getFullYear()} TickVibe</span>
        <nav aria-label="Conditions et confidentialité"><Liens items={liensConditions} /></nav>
      </div>
    </div>
  </footer>;
}

const questions = [
  ['Comment acheter un billet ?', 'Choisissez un concert, une zone et le nombre de billets. Ajoutez-les au panier, connectez-vous avec un compte client et terminez le paiement simulé.'],
  ['Le panier bloque-t-il mes places ?', 'Les places restent en vente jusqu’à la confirmation du paiement. Si une zone devient complète, choisissez une autre zone ou un autre concert.'],
  ['Où retrouver mon billet ?', 'Connectez-vous à votre compte, puis ouvrez Mes billets pour télécharger le PDF. Le téléchargement est également proposé après un achat réussi.'],
  ['Comment suivre mon remboursement ?', 'Vous pouvez suivre la demande dans Mes billets. Une notification apparaît dans votre compte lorsque la décision est enregistrée.'],
  ['Quelle carte utiliser ?', 'Choisissez Visa ou Mastercard puis utilisez les coordonnées de test affichées dans le formulaire. Le paiement est simulé.'],
] as const;

export function PageInformation({ chemin, titre }: { chemin: string; titre: string }) {
  useEffect(() => { document.title = `${titre} · TickVibe`; }, [titre]);

  return <article className="tickvibe-info" aria-labelledby="titre-information">
    <a className="retour-concerts" href="/">← Retour au catalogue</a>
    <h1 id="titre-information">{titre}</h1>
    {chemin === '/faq' && <div className="tickvibe-questions">{questions.map(([question, reponse]) =>
      <details key={question}><summary>{question}</summary><p>{reponse}</p></details>)}</div>}
    {chemin === '/contact' && <div className="tickvibe-info-carte">
      <p>Besoin d’aide pour un achat ou un billet ? Contactez le service client. Si votre demande concerne un billet, indiquez sa référence.</p>
      <Contacts />
    </div>}
    {chemin === '/e-billet' && <div className="tickvibe-info-carte">
      <p>Après un achat réussi, retrouvez le PDF dans <a href="/billets">Mes billets</a>. Chaque billet indique le concert, sa date, le lieu, la zone, le prix et une référence avec un code-barres.</p>
      <p>Vous pouvez conserver le PDF sur votre téléphone ou l’imprimer.</p>
    </div>}
    {chemin === '/remboursements' && <div className="tickvibe-info-carte">
      <ol>
        <li>Dans <a href="/billets">Mes billets</a>, ouvrez le billet concerné.</li>
        <li>Si le concert est à venir et que le billet est encore valable, cliquez sur <strong>Annuler et demander le remboursement</strong>.</li>
        <li>Remplissez le formulaire et soumettez votre demande. Vous pouvez suivre son état dans <strong>Mes billets</strong>.</li>
      </ol>
      <p>Le remboursement est simulé, comme le paiement.</p>
    </div>}
    {chemin === '/a-propos' && <div className="tickvibe-info-carte">
      <p>TickVibe rassemble les concerts sur une même plateforme. Explorez les événements par genre ou par artiste, consultez les places disponibles et retrouvez vos billets dans votre espace client.</p>
      <p>TickVibe a été développé dans le cadre d’un projet de fin d’études. Les achats effectués sur cette version sont des démonstrations.</p>
    </div>}
    {chemin === '/conditions-utilisation' && <div className="tickvibe-info-carte">
      <p>TickVibe est une plateforme de démonstration. Le prix et le nombre de places sont vérifiés lors de la confirmation du paiement simulé.</p>
      <p>Utilisez les cartes de test indiquées à l’écran. Les billets générés servent à tester le parcours d’achat.</p>
    </div>}
    {chemin === '/confidentialite' && <div className="tickvibe-info-carte">
      <p>Les informations que vous renseignez dans votre compte servent à vous connecter, à gérer votre profil et à retrouver vos billets et vos favoris.</p>
      <p>Lors d’un paiement ou d’une demande de remboursement, utilisez des données de test. Pour toute question sur les données de votre compte, <a href="/contact">contactez TickVibe</a>.</p>
    </div>}
    {chemin === '/faq' && <a className="tickvibe-info-contact" href="/contact">Contacter le service client →</a>}
  </article>;
}
