import { Injectable } from "@nestjs/common";
import { EscrowPolicy, EscrowStatus, EscrowEvidenceType } from "@prisma/client";

export interface PolicyEvaluation {
  shouldAutoRelease: boolean;
  requiresManualReview: boolean;
  reason?: string;
}

@Injectable()
export class EscrowPolicyEngine {
  evaluate(
    policy: EscrowPolicy,
    escrowStatus: EscrowStatus,
    evidenceTypes: EscrowEvidenceType[],
    buyerAccepted: boolean,
    buyerRejected: boolean,
  ): PolicyEvaluation {
    const result: PolicyEvaluation = {
      shouldAutoRelease: false,
      requiresManualReview: false,
    };

    if (!policy.autoRelease) {
      result.requiresManualReview = true;
      result.reason = "Politica exige revisao manual (autoRelease = false)";
      return result;
    }

    if (policy.requiresProof && !evidenceTypes.includes("DELIVERY_PROOF")) {
      result.requiresManualReview = true;
      result.reason = "Politica exige comprovativo de entrega e nenhum foi encontrado";
      return result;
    }

    if (buyerRejected) {
      result.requiresManualReview = true;
      result.reason = "Comprador rejeitou a entrega";
      return result;
    }

    if (buyerAccepted) {
      result.shouldAutoRelease = true;
      return result;
    }

    result.reason = "Aguardando decisao do comprador";
    return result;
  }
}
