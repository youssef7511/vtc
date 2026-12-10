import { ArrowDown, ArrowUpRight, CarFront, CircleHelp, LocateFixed, Mail, MapPin, ShieldCheck } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { ContactForm } from "@/components/tn/contact-form";

export const dynamic = "force-dynamic";

const steps = [
  { icon: MapPin, title: "Choisissez votre trajet", text: "Indiquez un départ et une destination. Vous pouvez placer un repère ou utiliser votre position." },
  { icon: CarFront, title: "Un chauffeur accepte", text: "Kours propose votre demande aux chauffeurs disponibles dont le véhicule et le moyen de paiement correspondent." },
  { icon: ShieldCheck, title: "Retrouvez votre chauffeur", text: "Suivez son arrivée et transmettez votre code de prise en charge au moment de monter." },
];
const questions = [
  { q: "Qu’est-ce que Kours ?", a: "Kours est un service de réservation qui met en relation passagers et chauffeurs VTC approuvés en Île-de-France." },
  { q: "Comment puis-je demander une course ?", a: "Ouvrez l’application, connectez-vous, puis choisissez votre départ, votre destination et votre moyen de paiement. Vous verrez la demande évoluer quand un chauffeur l’accepte." },
  { q: "Puis-je utiliser Kours sans activer mon GPS ?", a: "Oui. Vous pouvez choisir un lieu prédéfini ou placer le point de départ sur la carte." },
  { q: "Comment fonctionnent les paiements ?", a: "Le parcours pilote simule des courses en espèces ou par carte, selon les préférences du chauffeur." },
  { q: "Comment devenir chauffeur ?", a: "Créez un compte chauffeur et soumettez votre autorisation, votre véhicule et votre immatriculation. L’équipe examine votre dossier avant l’accès aux demandes." },
];

export default function LandingPage() {
  const configured = process.env.KOURS_CONTACT_EMAIL?.trim();
  const contact = configured && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(configured) ? configured : null;
  return <div className="landing">
    <header className="landing-header">
      <div className="landing-shell">
        <Link href="/" aria-label="Kours, accueil"><img src="/api/demo/brand/logo" alt="Kours" width="145" height="42" /></Link>
        <nav aria-label="Navigation principale">
          <a href="#fonctionnement">Fonctionnement</a><a href="#questions">Questions</a><a href="#contact">Contact</a>
        </nav>
        <div className="landing-access">
          <Link className="button secondary" href="/app">Espace passager</Link>
          <Link className="button secondary" href="/chauffeur">Espace chauffeur<ArrowUpRight size={17} /></Link>
        </div>
      </div>
    </header>
    <main>
      <section className="landing-hero landing-shell">
        <div className="landing-hero-copy">
          <div className="landing-eyebrow"><LocateFixed size={17} /> Île-de-France · Pilote sur invitation</div>
          <h1>Réservez votre VTC<br /><em>en Île-de-France.</em></h1>
          <p>Choisissez votre trajet et retrouvez un chauffeur agréé parmi les exploitants du pilote Kours.</p>
          <div className="landing-hero-actions"><Link className="button primary" href="/app">Réserver une course <ArrowUpRight size={19} /></Link>
            <a className="landing-text-link" href="#fonctionnement">Comment ça marche <ArrowDown size={17} /></a></div>
        </div>
        <div className="landing-hero-media">
          <Image src="/brand/kours-france-city-cars.webp" alt="Citadines aux couleurs de Kours dans une rue parisienne"
            fill preload sizes="(max-width: 760px) 94vw, (max-width: 1200px) 51vw, 630px" />
        </div>
      </section>
      <section id="fonctionnement" className="landing-section landing-shell">
        <h2>Comment ça marche</h2>
        <div className="landing-steps">
          {steps.map(({ icon: Icon, title, text }) => <article key={title}>
            <span className="square-icon"><Icon size={23} /></span><h3>{title}</h3><p>{text}</p>
          </article>)}
        </div>
      </section>
      <section id="questions" className="landing-section landing-shell landing-split">
        <div><CircleHelp size={24} /><h2>Vos questions</h2><p>Réserver, utiliser la carte ou rejoindre Kours comme chauffeur.</p></div>
        <div className="landing-faq">
          {questions.map(({ q, a }) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
        </div>
      </section>
      <section id="contact" className="landing-contact">
        <div className="landing-shell landing-split">
          <div><Mail size={25} /><h2>Contactez Kours</h2><p>Une question sur une course, l’application ou l’inscription chauffeur ? Écrivez à notre équipe.</p>
            {contact && <a className="landing-text-link" href={`mailto:${contact}`}>{contact}<ArrowUpRight size={16} /></a>}
          </div>
          <ContactForm />
        </div>
      </section>
    </main>
    <footer className="landing-footer"><div className="landing-shell">
      <span>Kours · France</span><a href="#questions">Questions</a><a href="#contact">Contact</a><Link href="/franchise">Espace exploitant</Link>
    </div></footer>
  </div>;
}
