import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentInstructionStatus } from '@prisma/client';
import { SandboxPspAdminController } from './sandbox-psp-admin.controller';

describe('SandboxPspAdminController', () => {
  function buildController(config: Record<string, string>) {
    const webhooksService = {
      simulateSandboxInstructionWebhook: jest.fn(async (input) => input),
    };

    const configService = {
      get: jest.fn((key: string) => config[key]),
    } as unknown as ConfigService;

    return {
      controller: new SandboxPspAdminController(
        webhooksService as never,
        configService,
      ),
      webhooksService,
    };
  }

  it('deve rejeitar sandbox em production', async () => {
    const { controller } = buildController({
      NODE_ENV: 'production',
      SANDBOX_TOOLS_ENABLED: 'true',
    });

    expect(() =>
      controller.succeed(
        '57f4f930-75e4-4cf0-99ec-8e247237741a',
        { reason: 'teste em producao' },
        {
          ip: '127.0.0.1',
          headers: {},
        } as never,
      ),
    ).toThrow(NotFoundException);
  });

  it('deve delegar simulacao para o pipeline real quando sandbox estiver ativo fora de producao', async () => {
    const { controller, webhooksService } = buildController({
      NODE_ENV: 'development',
      SANDBOX_TOOLS_ENABLED: 'true',
    });

    await controller.processing(
      '57f4f930-75e4-4cf0-99ec-8e247237741a',
      { reason: 'simulacao controlada', providerEventId: 'evt-test-1' },
      {
        ip: '127.0.0.1',
        headers: {
          'user-agent': 'jest',
          'x-request-id': 'req-1',
        },
      } as never,
    );

    expect((webhooksService.simulateSandboxInstructionWebhook as jest.Mock).mock.calls[0][0]).toEqual({
      paymentInstructionId: '57f4f930-75e4-4cf0-99ec-8e247237741a',
      instructionStatus: PaymentInstructionStatus.PROCESSING,
      reason: 'simulacao controlada',
      providerEventId: 'evt-test-1',
      context: {
        ipAddress: '127.0.0.1',
        userAgent: 'jest',
        requestId: 'req-1',
      },
    });
  });
});
