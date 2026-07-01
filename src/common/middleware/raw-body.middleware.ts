import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';

/**
 * Middleware que garante a captura do corpo bruto (rawBody) da requisicao
 * antes de qualquer outro parser de body.
 *
 * O rawBody e essencial para a verificacao HMAC de webhooks de provedores.
 * Se o body for consumido por um parser antes da captura, a assinatura HMAC
 * torna-se nao verificavel.
 *
 * Este middleware deve ser registado como o PRIMEIRO middleware de body parsing
 * na aplicacao, tipicamente via `bodyParser: false` no NestFactory e
 * `app.use(express.json({ verify: ... }))` em main.ts.
 */
@Injectable()
export class RawBodyMiddleware implements NestMiddleware {
  use(_req: Request, _res: Response, next: NextFunction): void {
    // A captura real do rawBody ocorre no verify callback do express.json()
    // registado em main.ts. Esta classe existe como ponto de documentacao
    // e para facilitar testes de integracao isolados.
    next();
  }
}
