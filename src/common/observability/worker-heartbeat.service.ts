import { Injectable } from '@nestjs/common';

export type WorkerHeartbeatState = {
  workerName: string;
  lastHeartbeatAtMs: number | null;
  lastSuccessAtMs: number | null;
  lastFailureAtMs: number | null;
  lastErrorCode: string | null;
  failureCount: number;
  successCount: number;
};

@Injectable()
export class WorkerHeartbeatService {
  private readonly bootAtMs = Date.now();
  private readonly states = new Map<string, WorkerHeartbeatState>();

  recordSuccess(workerName: string): void {
    const current = this.getOrCreate(workerName);
    const now = Date.now();

    current.lastHeartbeatAtMs = now;
    current.lastSuccessAtMs = now;
    current.successCount += 1;
    current.lastErrorCode = null;
    this.states.set(workerName, current);
  }

  recordFailure(workerName: string, errorCode?: string): void {
    const current = this.getOrCreate(workerName);
    const now = Date.now();

    current.lastHeartbeatAtMs = now;
    current.lastFailureAtMs = now;
    current.failureCount += 1;
    current.lastErrorCode = errorCode?.trim() ? errorCode.trim().toUpperCase() : 'WORKER_FAILURE';
    this.states.set(workerName, current);
  }

  getState(workerName: string): WorkerHeartbeatState | undefined {
    const current = this.states.get(workerName);
    if (!current) {
      return undefined;
    }

    return { ...current };
  }

  getBootAtMs(): number {
    return this.bootAtMs;
  }

  private getOrCreate(workerName: string): WorkerHeartbeatState {
    return (
      this.states.get(workerName) ?? {
        workerName,
        lastHeartbeatAtMs: null,
        lastSuccessAtMs: null,
        lastFailureAtMs: null,
        lastErrorCode: null,
        failureCount: 0,
        successCount: 0,
      }
    );
  }
}
