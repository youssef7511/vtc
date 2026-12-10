import { Check } from "lucide-react";

export function TripFlow({ active }: { active: 0 | 1 | 2 }) {
  return (
    <ol className="trip-flow" aria-label="Étapes de réservation">
      {["Trajet", "Tarif", "Course"].map((label, index) => (
        <li key={label} className={index <= active ? "is-current" : ""} aria-current={index === active ? "step" : undefined}>
          <span aria-hidden="true">{index < active ? <Check size={13} /> : index + 1}</span>{label}
        </li>
      ))}
    </ol>
  );
}
