import { DocumentStatus, DocumentType, DriverStatus } from "@prisma/client";

export const MANDATORY_DOCUMENT_TYPES: ReadonlyArray<DocumentType> = [
  DocumentType.CARTE_VTC,
  DocumentType.PERMIS_CONDUIRE,
  DocumentType.ATTESTATION_EVTC,
  DocumentType.ASSURANCE_RC_CIRCULATION,
  DocumentType.ASSURANCE_RC_PRO,
  DocumentType.CARTE_GRISE,
  DocumentType.CONTROLE_TECHNIQUE,
  DocumentType.KBIS_SIRENE,
];

export interface DriverDocumentSnapshot {
  type: DocumentType;
  status: DocumentStatus;
  isCurrent: boolean;
  expiresAt: Date | null;
}

export interface DriverComplianceInput {
  status: DriverStatus;
  stripeOnboardingDone: boolean;
  nextAnnualAuditDueAt: Date | null;
  documents: DriverDocumentSnapshot[];
}

export interface ComplianceEvaluation {
  isCompliant: boolean;
  reasons: string[];
}

export function evaluateDriverCompliance(
  driver: DriverComplianceInput,
  now: Date = new Date(),
): ComplianceEvaluation {
  const reasons: string[] = [];

  if (driver.status !== DriverStatus.ACTIVE) {
    reasons.push(`STATUT_CHAUFFEUR_${driver.status}`);
  }

  if (!driver.stripeOnboardingDone) {
    reasons.push("STRIPE_ONBOARDING_INCOMPLET");
  }

  if (driver.nextAnnualAuditDueAt && driver.nextAnnualAuditDueAt.getTime() <= now.getTime()) {
    reasons.push("AUDIT_ANNUEL_EXPIRE");
  }

  const currentDocsByType = new Map<DocumentType, DriverDocumentSnapshot>();
  for (const doc of driver.documents) {
    if (doc.isCurrent) {
      currentDocsByType.set(doc.type, doc);
    }
  }

  for (const reqType of MANDATORY_DOCUMENT_TYPES) {
    const doc = currentDocsByType.get(reqType);
    if (!doc) {
      reasons.push(`DOCUMENT_MANQUANT_${reqType}`);
      continue;
    }
    if (doc.status !== DocumentStatus.VALIDATED) {
      reasons.push(`DOCUMENT_NON_VALIDE_${reqType}_${doc.status}`);
    }
    if (doc.expiresAt && doc.expiresAt.getTime() <= now.getTime()) {
      reasons.push(`DOCUMENT_EXPIRE_${reqType}`);
    }
  }

  return {
    isCompliant: reasons.length === 0,
    reasons,
  };
}
