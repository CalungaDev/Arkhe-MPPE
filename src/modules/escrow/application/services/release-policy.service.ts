import { Injectable } from "@nestjs/common";
import { EscrowPolicyRepository } from "../../infrastructure/adapters/escrow-policy.repository";
import { EscrowEvidenceRepository } from "../../infrastructure/adapters/escrow-evidence.repository";
import { InspectionSessionRepository } from "../../infrastructure/adapters/inspection-session.repository";
import { EscrowPolicyEngine } from "../../domain/policy/escrow-policy-engine";
import { EscrowStatus } from "@prisma/client";

@Injectable()
export class ReleasePolicyService {
  constructor(
    private readonly policyRepository: EscrowPolicyRepository,
    private readonly evidenceRepository: EscrowEvidenceRepository,
    private readonly inspectionSessionRepository: InspectionSessionRepository,
    private readonly engine: EscrowPolicyEngine,
  ) {}

  async evaluateForEscrow(escrowId: string, policyId: string, currentStatus: EscrowStatus) {
    const policy = await this.policyRepository.findById(policyId);
    if (!policy) {
      throw new Error(`Politica ${policyId} nao encontrada`);
    }

    const evidence = await this.evidenceRepository.findByEscrowId(escrowId);
    const evidenceTypes = evidence.map((e) => e.type);

    const activeSession = await this.inspectionSessionRepository.findActiveByEscrowId(escrowId);
    const buyerAccepted = activeSession?.acceptedAt != null && !activeSession?.autoReleased;
    const buyerRejected = false;

    return this.engine.evaluate(policy, currentStatus, evidenceTypes, buyerAccepted, buyerRejected);
  }
}
