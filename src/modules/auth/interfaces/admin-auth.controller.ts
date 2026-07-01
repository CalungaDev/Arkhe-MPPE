import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AdminSessionService } from '../services/admin-session.service';
import { AdminLoginThrottlerGuard } from '../guards/admin-login-throttler.guard';
import { AdminLoginDto } from './dto/admin-login.dto';

@ApiTags('Admin')
@Controller('admin/auth')
export class AdminAuthController {
  constructor(private readonly adminSessionService: AdminSessionService) {}

  @Post('login')
  @UseGuards(AdminLoginThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({
    summary: 'Start an admin session with credentials and MFA when configured.',
  })
  async login(@Body() dto: AdminLoginDto) {
    const roles = await this.adminSessionService.validateLogin({
      username: dto.username,
      password: dto.password,
      mfaCode: dto.mfaCode,
    });

    const session = await this.adminSessionService.issueSession({
      username: dto.username,
      roles,
    });

    return {
      tokenType: 'Bearer',
      accessToken: session.accessToken,
      expiresAt: session.expiresAt.toISOString(),
      roles,
    };
  }

  @Post('bootstrap-demo')
  @ApiOperation({
    summary: 'Issue a development admin session for local demos.',
  })
  bootstrapDemo() {
    return this.adminSessionService.bootstrapDevelopmentSession().then((session) => ({
      tokenType: 'Bearer',
      accessToken: session.accessToken,
      expiresAt: session.expiresAt.toISOString(),
      roles: ['SUPER_ADMIN', 'PARTNER_ADMIN'],
    }));
  }
}
