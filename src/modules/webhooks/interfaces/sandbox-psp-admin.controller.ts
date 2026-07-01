import { Body, Controller, NotFoundException, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PaymentInstructionStatus } from '@prisma/client';
import { Request } from 'express';
import { ConfigService } from '@nestjs/config';
import { AdminRoles } from '../../../common/decorators/admin-roles.decorator';
import { AdminAuthGuard } from '../../auth/guards/admin-auth.guard';
import { WebhookReceiver } from '../application/webhook-receiver.service';
import { SandboxInstructionActionDto } from './dto/sandbox-instruction-action.dto';

@ApiTags('Financial Executor Sandbox')
@ApiBearerAuth('admin-bearer')
@UseGuards(AdminAuthGuard)
@Controller('admin/sandbox/psp/instructions')
export class SandboxPspAdminController {
  constructor(
    private readonly webhookReceiver: WebhookReceiver,
    private readonly configService: ConfigService,
  ) {}

  @Post(':paymentInstructionId/succeed')
  @AdminRoles('SUPER_ADMIN', 'QA_ADMIN')
  @ApiOperation({ summary: 'Simulate a SUCCEEDED confirmation for a SANDBOX_PSP PaymentInstruction.' })
  succeed(
    @Param('paymentInstructionId', new ParseUUIDPipe()) paymentInstructionId: string,
    @Body() dto: SandboxInstructionActionDto,
    @Req() request: Request,
  ) {
    this.assertSandboxToolsEnabled();
    return this.dispatchSandboxWebhook(paymentInstructionId, PaymentInstructionStatus.SUCCEEDED, dto, request);
  }

  @Post(':paymentInstructionId/fail')
  @AdminRoles('SUPER_ADMIN', 'QA_ADMIN')
  @ApiOperation({ summary: 'Simulate a FAILED confirmation for a SANDBOX_PSP PaymentInstruction.' })
  fail(
    @Param('paymentInstructionId', new ParseUUIDPipe()) paymentInstructionId: string,
    @Body() dto: SandboxInstructionActionDto,
    @Req() request: Request,
  ) {
    this.assertSandboxToolsEnabled();
    return this.dispatchSandboxWebhook(paymentInstructionId, PaymentInstructionStatus.FAILED, dto, request);
  }

  @Post(':paymentInstructionId/unknown')
  @AdminRoles('SUPER_ADMIN', 'QA_ADMIN')
  @ApiOperation({ summary: 'Simulate an UNKNOWN confirmation for a SANDBOX_PSP PaymentInstruction.' })
  unknown(
    @Param('paymentInstructionId', new ParseUUIDPipe()) paymentInstructionId: string,
    @Body() dto: SandboxInstructionActionDto,
    @Req() request: Request,
  ) {
    this.assertSandboxToolsEnabled();
    return this.dispatchSandboxWebhook(paymentInstructionId, PaymentInstructionStatus.UNKNOWN, dto, request);
  }

  @Post(':paymentInstructionId/processing')
  @AdminRoles('SUPER_ADMIN', 'QA_ADMIN')
  @ApiOperation({ summary: 'Simulate a PROCESSING confirmation for a SANDBOX_PSP PaymentInstruction.' })
  processing(
    @Param('paymentInstructionId', new ParseUUIDPipe()) paymentInstructionId: string,
    @Body() dto: SandboxInstructionActionDto,
    @Req() request: Request,
  ) {
    this.assertSandboxToolsEnabled();
    return this.dispatchSandboxWebhook(paymentInstructionId, PaymentInstructionStatus.PROCESSING, dto, request);
  }

  private dispatchSandboxWebhook(
    paymentInstructionId: string,
    instructionStatus: PaymentInstructionStatus,
    dto: SandboxInstructionActionDto,
    request: Request,
  ) {
    return this.webhookReceiver.simulateSandboxInstructionWebhook({
      paymentInstructionId,
      instructionStatus,
      reason: dto.reason,
      providerEventId: dto.providerEventId,
      context: {
        ipAddress: request.ip,
        userAgent: this.getSingleHeader(request.headers['user-agent']),
        requestId: this.getSingleHeader(request.headers['x-request-id']),
      },
    });
  }

  private assertSandboxToolsEnabled(): void {
    const nodeEnv = (this.configService.get<string>('NODE_ENV') ?? 'development').trim().toLowerCase();
    const sandboxToolsEnabled =
      (this.configService.get<string>('SANDBOX_TOOLS_ENABLED') ?? 'false').trim().toLowerCase() === 'true';

    if (nodeEnv === 'production' || !sandboxToolsEnabled) {
      throw new NotFoundException('Ferramentas sandbox nao disponiveis neste ambiente.');
    }
  }

  private getSingleHeader(value: string | string[] | undefined): string | undefined {
    return Array.isArray(value) ? value[0] : value;
  }
}
