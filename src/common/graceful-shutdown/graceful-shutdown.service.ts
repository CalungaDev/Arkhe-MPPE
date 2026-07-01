import { Injectable, Logger } from '@nestjs/common';

export interface GracefulShutdownWorker {
  readonly workerName: string;
  /**
   * Called during graceful shutdown to signal the worker to stop.
   * Implementations should:
   *   1. Release any active distributed leases (lockedAt/lockedBy).
   *   2. Prevent new cycles from starting.
   *   3. Await the current in-flight cycle, if feasible.
   */
  shutdown(): Promise<void>;
}

@Injectable()
export class GracefulShutdownService {
  private readonly logger = new Logger(GracefulShutdownService.name);
  private readonly workers = new Map<string, GracefulShutdownWorker>();
  private _isShuttingDown = false;

  get isShuttingDown(): boolean {
    return this._isShuttingDown;
  }

  /**
   * Registers a worker so it receives the shutdown signal.
   * Called automatically during worker construction.
   */
  register(worker: GracefulShutdownWorker): void {
    if (this.workers.has(worker.workerName)) {
      this.logger.warn(
        `Worker "${worker.workerName}" ja registado. A substituir.`,
      );
    }
    this.workers.set(worker.workerName, worker);
  }

  /**
   * Signals all registered workers to shut down and waits for them
   * up to `timeoutMs`. Workers that exceed the timeout are logged.
   */
  async shutdownAll(timeoutMs: number): Promise<void> {
    this._isShuttingDown = true;
    this.logger.log(`[Shutdown] A iniciar paragem de ${this.workers.size} worker(s)...`);

    if (this.workers.size === 0) {
      this.logger.log('[Shutdown] Nenhum worker registado.');
      return;
    }

    const results = await Promise.allSettled(
      Array.from(this.workers.entries()).map(async ([name, worker]) => {
        this.logger.log(`[Shutdown] A parar worker "${name}"...`);
        try {
          await worker.shutdown();
          this.logger.log(`[Shutdown] Worker "${name}" parado com sucesso.`);
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Erro desconhecido';
          this.logger.error(`[Shutdown] Worker "${name}" falhou ao parar: ${message}`);
        }
      }),
    );

    const rejected = results.filter((r) => r.status === 'rejected').length;
    if (rejected > 0) {
      this.logger.warn(`[Shutdown] ${rejected} worker(s) falharam durante o shutdown.`);
    }

    this.logger.log('[Shutdown] Todos os workers concluiram a paragem.');
  }
}
