import * as express from 'express';
import { createHmac } from 'crypto';
import { Readable } from 'stream';

type RawBodyRequest = express.Request & { rawBody?: Buffer };

/**
 * Cria um mock de express.Request com um Readable stream
 * que emite o body fornecido, simulando o comportamento do Node.js HTTP parser.
 */
function createMockRequest(body: string | Buffer, headers: Record<string, string> = {}): express.Request {
  const buf = typeof body === 'string' ? Buffer.from(body, 'utf8') : body;
  const stream = new Readable({
    read() {
      this.push(buf);
      this.push(null);
    },
  });

  const req = Object.assign(stream, {
    headers: {
      'content-type': 'application/json',
      'content-length': String(buf.length),
      ...headers,
    },
    method: 'POST',
    url: '/api/v1/webhooks/providers/sandbox_psp',
    ip: '127.0.0.1',
    body: undefined,
    rawBody: undefined,
  }) as unknown as express.Request;

  return req;
}

function createMockResponse(): express.Response {
  return {
    statusCode: 200,
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
    send: jest.fn().mockReturnThis(),
    setHeader: jest.fn(),
    getHeader: jest.fn(),
  } as unknown as express.Response;
}

describe('RawBody Middleware Integration', () => {
  /**
   * Executa o pipeline de middleware do express.json com verify
   * sobre um request simulado e retorna o rawBody capturado e o body parseado.
   */
  async function runMiddlewarePipeline(
    body: string | Buffer,
    headers?: Record<string, string>,
  ): Promise<{ rawBody: Buffer | undefined; parsedBody: unknown }> {
    const req = createMockRequest(body, headers);
    const res = createMockResponse();

    const jsonMiddleware = express.json({
      verify: (r: RawBodyRequest, _res, buf: Buffer) => {
        r.rawBody = buf;
      },
    });

    await new Promise<void>((resolve, reject) => {
      jsonMiddleware(req, res, (err?: unknown) => {
        if (err) return reject(err);
        resolve();
      });
    });

    return {
      rawBody: (req as RawBodyRequest).rawBody,
      parsedBody: req.body,
    };
  }

  it('deve capturar rawBody como Buffer antes do parsing JSON', async () => {
    const payload = { event: 'payment.release.succeeded', amount: '1000', currency: 'AOA' };
    const body = JSON.stringify(payload);

    const { rawBody, parsedBody } = await runMiddlewarePipeline(body);

    expect(rawBody).toBeDefined();
    expect(Buffer.isBuffer(rawBody)).toBe(true);
    expect(rawBody!.length).toBe(Buffer.from(body, 'utf8').length);
    expect(rawBody!.toString('utf8')).toBe(body);
    expect(parsedBody).toEqual(payload);
  });

  it('deve preservar a integridade do rawBody para verificacao HMAC', async () => {
    const payload = {
      providerEventId: 'evt_12345',
      providerCode: 'SANDBOX_PSP',
      partnerId: '7d3a1e75-3f28-4a6b-9d79-544302af0824',
      eventType: 'payment.deposit.succeeded',
      transactionId: 'abc-123',
      paymentInstructionId: 'pi-456',
      instructionType: 'DEPOSIT',
      instructionStatus: 'SUCCEEDED',
      providerReference: 'ref-789',
      amountMinor: '50000',
      currency: 'EUR',
      occurredAt: new Date().toISOString(),
      reason: 'Teste de integridade do rawBody.',
    };
    const body = JSON.stringify(payload);
    const secret = 'test-provider-secret';

    const { rawBody } = await runMiddlewarePipeline(body);

    // O rawBody capturado deve ser byte-identico ao payload original
    expect(rawBody!.toString('utf8')).toBe(body);

    // Verifica que HMAC computado do rawBody capturado coincide
    // com HMAC computado da string original (prova integridade)
    const timestamp = String(Math.floor(Date.now() / 1000));

    const hmacFromOriginal = createHmac('sha256', secret)
      .update(`${timestamp}.${body}`)
      .digest('hex');

    const hmacFromRawBody = createHmac('sha256', secret)
      .update(`${timestamp}.${rawBody!.toString('utf8')}`)
      .digest('hex');

    expect(hmacFromRawBody).toBe(hmacFromOriginal);
    expect(hmacFromRawBody).toMatch(/^[0-9a-fA-F]{64}$/);
  });

  it('deve preservar rawBody com conteudo binario via Buffer', async () => {
    // Buffer contendo bytes exatos: {"a":1}
    const binaryBytes = Buffer.from([0x7b, 0x22, 0x61, 0x22, 0x3a, 0x31, 0x7d]);

    const { rawBody } = await runMiddlewarePipeline(binaryBytes, {
      'content-type': 'application/json',
      'content-length': String(binaryBytes.length),
    });

    expect(rawBody).toBeDefined();
    expect(Buffer.isBuffer(rawBody)).toBe(true);
    expect(rawBody!.length).toBe(binaryBytes.length);
    // Comparacao byte-a-byte
    expect(rawBody!.equals(binaryBytes)).toBe(true);
  });

  it('deve preservar rawBody mesmo com payloads contendo caracteres especiais e unicode', async () => {
    const payload = {
      reason: 'Pagamento rejeitado: saldo insuficiente \u2014 conta 0001234-5',
      metadata: {
        nome: 'Jo\u00e3o Silva',
        descri\u00e7\u00e3o: 'Transfer\u00eancia para fornecedor',
        observa\u00e7\u00f5es: 'Linha 1\nLinha 2\tcom tab',
      },
    };
    const body = JSON.stringify(payload);

    const { rawBody, parsedBody } = await runMiddlewarePipeline(body, {
      'content-type': 'application/json; charset=utf-8',
    });

    expect(rawBody).toBeDefined();
    expect(rawBody!.length).toBe(Buffer.from(body, 'utf8').length);
    expect(rawBody!.toString('utf8')).toBe(body);
    expect(parsedBody).toEqual(payload);
  });

  it('rawBody deve estar ausente quando verify callback nao e usado (negative case)', async () => {
    // Sem o verify callback, o rawBody nao e capturado
    const req = createMockRequest('{"x":1}');
    const res = createMockResponse();

    const jsonMiddleware = express.json();

    await new Promise<void>((resolve, reject) => {
      jsonMiddleware(req, res, (err?: unknown) => {
        if (err) return reject(err);
        resolve();
      });
    });

    // Verifica que sem verify, rawBody permanece undefined
    expect((req as RawBodyRequest).rawBody).toBeUndefined();
  });

  it('rawBody e body devem ser independentes: modificar parsedBody nao afeta rawBody', async () => {
    const payload = { amount: '1000', currency: 'EUR' };
    const body = JSON.stringify(payload);

    const { rawBody, parsedBody } = await runMiddlewarePipeline(body);

    // Modifica o objeto parseado
    (parsedBody as Record<string, unknown>).amount = '9999';
    (parsedBody as Record<string, unknown>).injected = 'malicious';

    // rawBody deve permanecer inalterado
    expect(rawBody!.toString('utf8')).toBe(body);
    expect(rawBody!.toString('utf8')).not.toContain('malicious');
    expect(rawBody!.toString('utf8')).not.toContain('9999');
  });
});
