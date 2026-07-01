import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

type AdminLoginRequest = {
  ip?: string;
};

@Injectable()
export class AdminLoginThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: AdminLoginRequest): Promise<string> {
    return `admin-login:${req.ip ?? 'unknown'}`;
  }
}
