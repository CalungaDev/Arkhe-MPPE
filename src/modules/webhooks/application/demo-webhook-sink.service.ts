import { Injectable } from '@nestjs/common';

export type DemoWebhookEvent = {
  receivedAt: string;
  method: string;
  path: string;
  headers: Record<string, string>;
  body: unknown;
};

@Injectable()
export class DemoWebhookSinkService {
  private readonly events: DemoWebhookEvent[] = [];
  private readonly maxEvents = 50;

  record(event: Omit<DemoWebhookEvent, 'receivedAt'>): DemoWebhookEvent {
    const stored: DemoWebhookEvent = {
      ...event,
      receivedAt: new Date().toISOString(),
    };

    this.events.unshift(stored);
    this.events.splice(this.maxEvents);

    return stored;
  }

  list(): DemoWebhookEvent[] {
    return [...this.events];
  }
}
