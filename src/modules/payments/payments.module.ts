import { Injectable, Module, OnModuleInit } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { PaymentOrchestratorService } from './application/payment-orchestrator.service';
import { PaymentProviderRegistry } from './application/payment-provider-registry.service';
import { RealPspHttpAdapter } from './infrastructure/adapters/real-psp-http.adapter';
import { SandboxPspAdapter } from './infrastructure/adapters/sandbox-psp.adapter';

@Injectable()
class PaymentProviderRegistrar implements OnModuleInit {
  constructor(
    private readonly registry: PaymentProviderRegistry,
    private readonly sandboxPspAdapter: SandboxPspAdapter,
    private readonly realPspHttpAdapter: RealPspHttpAdapter,
  ) {}

  onModuleInit(): void {
    this.registry.register(this.sandboxPspAdapter);
    if (this.realPspHttpAdapter.isEnabled()) {
      this.registry.register(this.realPspHttpAdapter);
    }
  }
}

@Module({
  imports: [PrismaModule],
  providers: [
    PaymentProviderRegistry,
    PaymentOrchestratorService,
    SandboxPspAdapter,
    RealPspHttpAdapter,
    PaymentProviderRegistrar,
  ],
  exports: [PaymentProviderRegistry, PaymentOrchestratorService],
})
export class PaymentsModule {}
