import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    // Mapeamento/mitigacao:
    // - Se PRISMA_CLIENT_ENGINE_TYPE='client', Prisma usa Data Proxy/Accelerate e exige DATABASE_URL com prisma://.
    // - Em ambientes Windows/CI, variaveis globais podem forcar 'binary' (e.g. via tooling).
    // - Se o client foi gerado com --no-engine, 'binary' pode falhar e cair em Data Proxy, gerando o erro P6001.
    // Para desenvolvimento local, forcar engine local ('library') evita esse modo.
    const forcedEngineType = (process.env.PRISMA_CLIENT_ENGINE_TYPE ?? '').trim().toLowerCase();
    if (forcedEngineType === 'client' || forcedEngineType === 'binary' || forcedEngineType === '') {
      process.env.PRISMA_CLIENT_ENGINE_TYPE = 'library';
    }

    super();
  }

  async onModuleInit() {
    const engineType = (process.env.PRISMA_CLIENT_ENGINE_TYPE ?? 'unset').toLowerCase();
    const databaseUrl = (process.env.DATABASE_URL ?? '').trim();
    const databaseUrlProtocol = databaseUrl.split(':')[0] ?? '';
    this.logger.log(
      `Inicializando Prisma. engineType=${engineType} databaseUrlProtocol=${databaseUrlProtocol || 'ausente'}`,
    );
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
