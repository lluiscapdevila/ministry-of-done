import type { Application } from "../domain/model.js";
import type { DeskSnapshot } from "../ui/contracts.js";
export function project(application: Application): DeskSnapshot {
  return {
    id: application.id,
    status: application.status,
    version: application.version,
    requiredDepartments: application.policy.requiredDepartments,
    reports: application.reports.map(({ department, approved }) => ({ department, approved })),
    signatureRecorded: application.signature !== null,
    overallDueAt: application.overallDueAt,
    signatureDueAt: application.signatureDueAt,
    reflectionDueAt: application.reflectionDueAt,
  };
}
