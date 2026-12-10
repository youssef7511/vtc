"use client";

import type { VtcRole } from "@prisma/client";
import { ArrowRight, CarFront, MapPin, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { vehicleClasses, vehicleClassNames } from "@/lib/tn/model";

const spaces = {
  PASSENGER: { heading: "Vos trajets en Île-de-France.", login: "Connexion passager",
    description: "Réservez une course, retrouvez votre chauffeur et suivez votre trajet depuis Kours." },
  DRIVER: { heading: "Espace chauffeur", login: "Connexion chauffeur",
    description: "Gérez votre disponibilité, recevez des demandes de course et suivez vos trajets." },
  ADMIN: { heading: "Administration Kours", login: "Connexion administration",
    description: "Gérez les chauffeurs et suivez les courses du pilote." },
  OPERATOR: { heading: "Espace exploitant", login: "Connexion exploitant",
    description: "Suivez les réservations, les chauffeurs et les recettes de votre franchise." },
};

export function AccountForm({ submit, busy, role }: {
  submit: (body: Record<string, unknown>) => Promise<boolean>; busy: boolean; role: VtcRole;
}) {
  const [register, setRegister] = useState(false);
  const space = spaces[role];

  return <div className={`tn-welcome${role === "DRIVER" ? " tn-driver-welcome" : ""}`}>
    <section className="tn-intro">
      <div className="tn-location"><MapPin size={17} /> Île-de-France</div>
      <h1>{space.heading}</h1>
      <p>{space.description}</p>
      {role === "PASSENGER" && <div className="tn-intro-route"><span>A</span><div /><span>B</span></div>}
      {role === "DRIVER" && <div className="tn-driver-login-feature"><CarFront size={21} /><span>Disponibilité et courses</span></div>}
    </section>
    <section className="panel passenger-card tn-auth">
      <div className="square-icon"><ShieldCheck size={23} /></div>
      <h2>{register ? "Créer un compte" : space.login}</h2>
      <form onSubmit={(event) => {
        event.preventDefault();
        const values = Object.fromEntries(new FormData(event.currentTarget));
        void submit({ ...values, role, action: register ? "register" : "login" });
      }}>
        {register && <label>Nom complet<input name="name" autoComplete="name" required maxLength={80} /></label>}
        {register && role === "PASSENGER" && <label>Téléphone<input name="phone" type="tel" autoComplete="tel" required minLength={8} maxLength={24} /></label>}
        <label>Adresse e-mail<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
        <label>Mot de passe<input name="password" type="password" autoComplete={register ? "new-password" : "current-password"} minLength={12} maxLength={128} required /></label>
        {register && <>
          {role === "DRIVER" && <div className="tn-fields"><CarFront size={18} />
            <label>Référence de l’autorisation<input name="permitRef" required minLength={3} maxLength={64} /></label>
            <label>Véhicule<input name="vehicle" required minLength={2} maxLength={72} /></label>
            <label><span id="registered-vehicle-class-label">Catégorie du véhicule</span><select name="vehicleClass" aria-labelledby="registered-vehicle-class-label">
              {vehicleClasses.map((category) => <option key={category} value={category}>{vehicleClassNames[category]}</option>)}
            </select></label>
            <label>Immatriculation<input name="plate" required minLength={3} maxLength={24} /></label></div>}
          <label>Code d’invitation<input name="invite" maxLength={128} /></label>
        </>}
        <button className="button primary wide" disabled={busy}>{register ? "Créer mon compte" : "Se connecter"}<ArrowRight size={19} /></button>
      </form>
      {(role === "PASSENGER" || role === "DRIVER") && <button className="button secondary wide" type="button" disabled={busy} onClick={() => setRegister(!register)}>
        {register ? "J’ai déjà un compte" : "Créer un compte"}
      </button>}
    </section>
  </div>;
}
