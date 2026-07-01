import { Injectable } from '@nestjs/common';

@Injectable()
export class HttpErrorCounterService {
  private readonly errors: Array<{ timestamp: number; requestId: string }> = [];
  private readonly retentionMs = 600_000; // 10 min

  recordError(requestId: string): void {
    this.errors.push({ timestamp: Date.now(), requestId });
    this.evictOld();
  }

  getRecentCount(windowMs: number, threshold: number): { count: number; recentRequestIds: string[] } {
    this.evictOld();
    const cutoff = Date.now() - windowMs;
    const recent = this.errors.filter((e) => e.timestamp >= cutoff);
    return {
      count: recent.length,
      recentRequestIds: recent.slice(-3).map((e) => e.requestId),
    };
  }

  private evictOld(): void {
    const cutoff = Date.now() - this.retentionMs;
    while (this.errors.length > 0 && this.errors[0].timestamp < cutoff) {
      this.errors.shift();
    }
  }
}
