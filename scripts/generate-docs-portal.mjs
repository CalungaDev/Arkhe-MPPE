import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';

const ROOT = process.cwd();
const DOCS_ROOT = join(ROOT, 'docs');

const locales = {
  pt: {
    lang: 'pt-AO',
    label: 'Português',
    home: '/docs/',
    docsPrefix: '/docs',
    homeLabel: 'Início',
    apiReference: 'Referência da API',
    buyerDemo: 'Demo buyer-facing',
    techConsole: 'Console de validação técnica',
    swagger: 'Fallback Swagger',
  },
  en: {
    lang: 'en',
    label: 'English',
    home: '/docs/en/',
    docsPrefix: '/docs/en',
    homeLabel: 'Home',
    apiReference: 'API Reference',
    buyerDemo: 'Buyer-facing Demo',
    techConsole: 'Technical Validation Console',
    swagger: 'Swagger fallback',
  },
};

const menu = {
  pt: {
    problem: 'O problema',
    product: 'O que a Arkhe faz',
    model: 'Modelo não-custodial',
    integration: 'Visão geral da integração',
    lifecycle: 'Ciclo escrow',
    webhooks: 'Webhooks',
    reconciliation: 'Reconciliação',
    readiness: 'Prontidão operacional',
    psp: 'Guia para PSPs',
    marketplace: 'Guia para marketplaces',
  },
  en: {
    problem: 'The problem',
    product: 'What Arkhe does',
    model: 'Non-custodial model',
    integration: 'Integration overview',
    lifecycle: 'Escrow lifecycle',
    webhooks: 'Webhooks',
    reconciliation: 'Reconciliation',
    readiness: 'Operational readiness',
    psp: 'PSP guide',
    marketplace: 'Marketplace guide',
  },
};

function t(locale, pt, en) {
  return locale === 'pt' ? pt : en;
}

function abs(url) {
  return url.startsWith('/') ? url : `/${url}`;
}

function relPath(from, to) {
  const fromDir = posix.dirname(from);
  return posix.relative(fromDir, to).replaceAll('\\', '/');
}

function pageUrl(locale, pathName) {
  if (pathName === 'index.html') {
    return locale === 'pt' ? '/docs/' : '/docs/en/';
  }
  return locale === 'pt' ? abs(`/docs/${pathName}`) : abs(`/docs/en/${pathName}`);
}

function equivalentUrl(locale, pathName) {
  if (pathName === 'index.html') {
    return locale === 'pt' ? '/docs/en/' : '/docs/';
  }
  return locale === 'pt' ? abs(`/docs/en/${pathName}`) : abs(`/docs/${pathName}`);
}

function renderLanguageSwitcher(locale, pathName) {
  const current = locales[locale];
  const otherLocale = locale === 'pt' ? 'en' : 'pt';
  const other = locales[otherLocale];
  const otherUrl = equivalentUrl(locale, pathName);
  return `
    <div class="language-switcher" aria-label="${t(locale, 'Seletor de idioma', 'Language switcher')}">
      <a class="language-switcher-link is-active" href="${pageUrl(locale, pathName)}" aria-current="page">${current.label}</a>
      <a class="language-switcher-link" href="${otherUrl}">${other.label}</a>
    </div>
  `;
}

function renderNav(locale, currentPath) {
  const current = locales[locale];
  const labels = menu[locale];
  const links = [
    { label: current.homeLabel, href: current.home },
    { label: labels.problem, href: pageUrl(locale, 'product/why-escrow.html') },
    { label: labels.product, href: pageUrl(locale, 'product/non-custodial-model.html') },
    { label: labels.integration, href: pageUrl(locale, 'integration/overview.html') },
    { label: labels.lifecycle, href: pageUrl(locale, 'integration/escrow-lifecycle.html') },
    { label: labels.webhooks, href: pageUrl(locale, 'integration/webhooks.html') },
    { label: labels.reconciliation, href: pageUrl(locale, 'integration/reconciliation.html') },
    { label: labels.readiness, href: pageUrl(locale, 'operations/readiness.html') },
    { label: labels.psp, href: pageUrl(locale, 'partners/psp-guide.html') },
    { label: labels.marketplace, href: pageUrl(locale, 'partners/marketplace-guide.html') },
  ];

  return `
    <nav class="doc-nav" aria-label="${t(locale, 'Navegação da página', 'Page navigation')}">
      <div class="doc-nav-group">
        <span class="doc-nav-label">${t(locale, 'Portal', 'Portal')}</span>
        ${links
          .map(
            (link) => `
              <a href="${link.href}"${link.href === currentPath ? ' aria-current="page" class="is-active"' : ''}>${link.label}</a>
            `,
          )
          .join('')}
      </div>
    </nav>
  `;
}

function renderQuickLinks(locale) {
  const current = locales[locale];
  return `
    <div class="sidebar-panel">
      <p class="eyebrow">${t(locale, 'Superfícies', 'Surfaces')}</p>
      <a class="sidebar-link primary" href="/api/v1/reference" target="_blank" rel="noreferrer">${current.apiReference}</a>
      <a class="sidebar-link" href="/docs/partners/psp-pilot-webhooks-and-events.md" target="_blank" rel="noreferrer">${t(locale, 'Outbound Webhooks', 'Outbound Webhooks')}</a>
      <a class="sidebar-link" href="/docs/examples/psp-pilot/03b-get-payment-instruction.http" target="_blank" rel="noreferrer">${t(locale, 'Get Payment Instruction example', 'Get Payment Instruction example')}</a>
      <a class="sidebar-link" href="/docs/examples/psp-pilot/10-verify-outbound-webhook-signature.md" target="_blank" rel="noreferrer">${t(locale, 'Verify Webhook Signature', 'Verify Webhook Signature')}</a>
      <a class="sidebar-link" href="/pwa/" target="_blank" rel="noreferrer">${current.buyerDemo}</a>
      <a class="sidebar-link" href="/playground/" target="_blank" rel="noreferrer">${current.techConsole}</a>
      <a class="sidebar-link subtle" href="/api/v1/docs" target="_blank" rel="noreferrer">${current.swagger}</a>
    </div>
  `;
}

function renderShell({ locale, pathName, title, description, hero, sections, bodyClass = '' }) {
  const current = locales[locale];
  const docUrl = pageUrl(locale, pathName);
  const cssHref = '/docs/docs.css';
  const jsHref = '/docs/docs.js';

  return `<!doctype html>
<html lang="${current.lang}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#f4efe6" />
    <meta name="description" content="${description}" />
    <title>${title}</title>
    <link rel="icon" href="/pwa/icon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="${cssHref}" />
  </head>
  <body class="${bodyClass}">
    <div class="page-shell">
      <aside class="sidebar">
        <a class="brand" href="${current.home}" aria-label="${t(locale, 'Portal de documentação da Arkhe Core', 'Arkhe Core docs portal')}">
          <span class="brand-copy">
            <strong>Arkhe Core</strong>
            <span>${t(locale, 'Portal oficial de documentação', 'Official documentation portal')}</span>
          </span>
        </a>
        ${renderLanguageSwitcher(locale, pathName)}
        ${renderNav(locale, docUrl)}
        ${renderQuickLinks(locale)}
      </aside>
      <main class="main">
        ${hero}
        ${sections.join('\n')}
        <footer class="footer section-card">
          <p>${t(
            locale,
            'Arkhe Core orquestra fluxos de pagamento protegidos. O executor financeiro autorizado movimenta o dinheiro.',
            'Arkhe Core orchestrates protected payment workflows. The authorized financial executor moves the money.',
          )}</p>
        </footer>
      </main>
    </div>
    <script type="module" src="${jsHref}"></script>
  </body>
</html>`;
}

function renderHero({
  locale,
  title,
  lede,
  ctas = [],
  facts = [],
  signals = [],
  eyebrow = 'Arkhe Core',
  asideTitle,
}) {
  return `
    <section id="hero" class="hero section-card">
      <div class="hero-copy">
        <p class="eyebrow">${eyebrow}</p>
        <h1>${title}</h1>
        <p class="lede">${lede}</p>
        <div class="cta-row" aria-label="${t(locale, 'Ações principais', 'Primary actions')}">
          ${ctas
            .map(
              (cta) => `
                <a class="button ${cta.primary ? 'button-primary' : 'button-secondary'}" href="${cta.href}"${cta.external ? ' target="_blank" rel="noreferrer"' : ''}>${cta.label}</a>
              `,
            )
            .join('')}
        </div>
        ${
          signals.length
            ? `<div class="signal-grid" aria-label="${t(locale, 'Sinais do produto', 'Product signals')}">
                ${signals
                  .map(
                    (signal) => `
                      <article class="signal-card">
                        <span class="eyebrow">${signal.label}</span>
                        <strong>${signal.title}</strong>
                        <p>${signal.body}</p>
                      </article>
                    `,
                  )
                  .join('')}
              </div>`
            : ''
        }
      </div>
      <aside class="hero-aside">
        ${
          facts.length
            ? `<div class="aside-panel">
                <p class="eyebrow">${t(locale, 'Em resumo', 'At a glance')}</p>
                <ul class="facts">
                  ${facts.map((fact) => `<li>${fact}</li>`).join('')}
                </ul>
              </div>`
            : ''
        }
        ${
          asideTitle
            ? `<div class="aside-panel accent">
                <p class="eyebrow">${t(locale, 'Leitura rápida', 'Quick read')}</p>
                <p class="aside-title">${asideTitle}</p>
              </div>`
            : ''
        }
      </aside>
    </section>
  `;
}

function renderCopySection({ locale, id, eyebrow, title, paragraphs = [], bullets = [], note }) {
  return `
    <section id="${id}" class="section-card" data-searchable="true">
      <div class="section-heading">
        <p class="eyebrow">${eyebrow}</p>
        <h2>${title}</h2>
      </div>
      <div class="two-column-copy">
        <div>
          ${paragraphs.map((p) => `<p>${p}</p>`).join('')}
          ${bullets.length ? `<ul class="boundary-list">${bullets.map((bullet) => `<li>${bullet}</li>`).join('')}</ul>` : ''}
        </div>
        ${note ? `<div class="boundary-note"><p>${note}</p></div>` : ''}
      </div>
    </section>
  `;
}

function renderCardsSection({ id, eyebrow, title, cards }) {
  return `
    <section id="${id}" class="section-card" data-searchable="true">
      <div class="section-heading">
        <p class="eyebrow">${eyebrow}</p>
        <h2>${title}</h2>
      </div>
      <div class="card-grid">
        ${cards
          .map(
            (card) => `
              <article class="feature-card">
                <h3>${card.title}</h3>
                <p>${card.body}</p>
              </article>
            `,
          )
          .join('')}
      </div>
    </section>
  `;
}

function renderListSection({ id, eyebrow, title, items, note }) {
  return `
    <section id="${id}" class="section-card" data-searchable="true">
      <div class="section-heading">
        <p class="eyebrow">${eyebrow}</p>
        <h2>${title}</h2>
      </div>
      <div class="boundary-layout">
        <ul class="boundary-list">
          ${items.map((item) => `<li>${item}</li>`).join('')}
        </ul>
        ${note ? `<div class="boundary-note"><p>${note}</p></div>` : ''}
      </div>
    </section>
  `;
}

function renderTableSection({ id, eyebrow, title, headers, rows, note }) {
  return `
    <section id="${id}" class="section-card" data-searchable="true">
      <div class="section-heading">
        <p class="eyebrow">${eyebrow}</p>
        <h2>${title}</h2>
      </div>
      <div class="table-wrap">
        <table class="comparison-table">
          <thead>
            <tr>${headers.map((h) => `<th scope="col">${h}</th>`).join('')}</tr>
          </thead>
          <tbody>
            ${rows
              .map(
                (row) => `
                  <tr>
                    <th scope="row">${row[0]}</th>
                    ${row.slice(1).map((cell) => `<td>${cell}</td>`).join('')}
                  </tr>
                `,
              )
              .join('')}
          </tbody>
        </table>
      </div>
      ${note ? `<div class="boundary-note" style="margin-top:16px;"><p>${note}</p></div>` : ''}
    </section>
  `;
}

function renderStepsSection({ id, eyebrow, title, steps, note }) {
  return `
    <section id="${id}" class="section-card" data-searchable="true">
      <div class="section-heading">
        <p class="eyebrow">${eyebrow}</p>
        <h2>${title}</h2>
      </div>
      <div class="flow-diagram">
        ${steps
          .map(
            (step, index) => `
              <div class="flow-node">
                <strong>${index + 1}. ${step.title}</strong>
                <span>${step.body}</span>
              </div>
            `,
          )
          .join('')}
      </div>
      ${note ? `<div class="boundary-note" style="margin-top:16px;"><p>${note}</p></div>` : ''}
    </section>
  `;
}

function renderTilesSection({ id, eyebrow, title, tiles }) {
  return `
    <section id="${id}" class="section-card" data-searchable="true">
      <div class="section-heading">
        <p class="eyebrow">${eyebrow}</p>
        <h2>${title}</h2>
      </div>
      <div class="link-grid">
        ${tiles
          .map(
            (tile) => `
              <a class="nav-tile" href="${tile.href}"${tile.external ? ' target="_blank" rel="noreferrer"' : ''}>${tile.label}</a>
            `,
          )
          .join('')}
      </div>
    </section>
  `;
}

function renderHome(locale) {
  const current = locales[locale];
  const pathName = 'index.html';
  const title = t(locale, 'Arkhe Core | Portal de documentação', 'Arkhe Core | Documentation Portal');
  const description = t(
    locale,
    'Arkhe Core é um motor de orquestração de pagamento protegido e escrow non-custodial.',
    'Arkhe Core is a non-custodial escrow orchestration engine for protected payment workflows.',
  );

  const hero = renderHero({
    locale,
    title: t(
      locale,
      'Orquestração escrow non-custodial para pagamentos protegidos.',
      'Non-custodial escrow orchestration for protected payments.',
    ),
    lede: t(
      locale,
      'A Arkhe ajuda PSPs, marketplaces, fintechs e plataformas B2B a coordenar fluxos de pagamento protegidos sem custodiar fundos.',
      'Arkhe helps PSPs, marketplaces, fintechs, and B2B platforms coordinate protected payment workflows without taking custody of funds.',
    ),
    ctas: [
      {
        label: t(locale, 'O problema', 'The problem'),
        href: `#problem`,
        primary: true,
      },
      {
        label: current.apiReference,
        href: '/api/v1/reference',
        external: true,
      },
    ],
    facts: [
      t(locale, 'Arkhe não é banco nem PSP.', 'Arkhe is not a bank or PSP.'),
      t(locale, 'Arkhe não custodia fundos nem mantém saldos.', 'Arkhe does not custody funds or hold balances.'),
      t(locale, 'Arkhe não movimenta dinheiro diretamente.', 'Arkhe does not directly move money.'),
      t(
        locale,
        'Executores financeiros autorizados realizam a movimentação regulada.',
        'Authorized financial executors perform regulated money movement.',
      ),
    ],
    signals: [
      {
        label: t(locale, 'Modelo', 'Model'),
        title: t(locale, 'Não-custodial', 'Non-custodial'),
        body: t(
          locale,
          'A Arkhe controla estado, regras, instruções e evidência. O executor autorizado movimenta o dinheiro.',
          'Arkhe controls state, rules, instructions, and evidence. The authorized executor moves the money.',
        ),
      },
      {
        label: t(locale, 'Escopo', 'Scope'),
        title: t(locale, 'Pagamentos protegidos', 'Protected payments'),
        body: t(
          locale,
          'Pensada para fluxos em que confiança, condição de entrega e auditoria precisam ficar explícitas.',
          'Built for flows where trust, delivery conditions, and auditability must stay explicit.',
        ),
      },
      {
        label: t(locale, 'Entrada', 'Entry'),
        title: t(locale, 'Portal primeiro', 'Portal first'),
        body: t(
          locale,
          'Scalar é a referência principal da API. O Swagger fica como fallback para quem precisar.',
          'Scalar is the primary API reference. Swagger stays as a fallback for those who need it.',
        ),
      },
    ],
    asideTitle: t(
      locale,
      'Comece pelo problema, depois siga para o modelo e a integração.',
      'Start with the problem, then move to the model and integration path.',
    ),
  });

  const sections = [
    renderCopySection({
      locale,
      id: 'problem',
      eyebrow: t(locale, 'Problema', 'Problem'),
      title: t(
        locale,
        'Como vender online quando ninguém quer correr o risco primeiro?',
        'How do platforms build trust when neither side wants to take the first risk?',
      ),
      paragraphs: [
        t(
          locale,
          'Em muitos negócios digitais, o problema não é apenas o pagamento. É a confiança. O comprador teme pagar e não receber. O vendedor teme entregar e não ser pago. A plataforma fica no meio.',
          'In many digital transactions, the issue is not only payment. It is trust. Buyers do not want to pay without confidence that the product or service will be delivered. Sellers do not want to deliver without confidence that a valid payment flow exists.',
        ),
        t(
          locale,
          'Isso aparece em e-commerce, marketplaces, vendas entre províncias, compras de valor alto, prestação de serviços, pagamentos faseados e transações B2B entre partes que não se conhecem.',
          'This shows up in e-commerce, marketplaces, cross-province sales, high-value purchases, service delivery, staged payments, and B2B transactions between parties that do not know each other.',
        ),
        t(
          locale,
          'Muitas plataformas tentam resolver isso mantendo o dinheiro do cliente nas suas próprias contas bancárias. Isso aumenta risco operacional, complexidade contabilística, problemas de reconciliação, dificuldade de auditoria, ambiguidade de responsabilidade e preocupação com escala e regulação.',
          'Many platforms try to solve this by holding client money in their own bank accounts. That creates operational risk, accounting complexity, reconciliation problems, audit difficulty, responsibility ambiguity, regulatory concerns, and scaling friction.',
        ),
      ],
      note: t(
        locale,
        'Uma plataforma não deve precisar transformar-se num banco para oferecer confiança.',
        'A platform should not need to turn itself into a bank in order to create trust.',
      ),
    }),
    renderCardsSection({
      id: 'product',
      eyebrow: t(locale, 'Produto', 'Product'),
      title: t(locale, 'O que a Arkhe faz', 'What Arkhe does'),
      cards: [
        {
          title: t(locale, 'Orquestra o fluxo', 'Orchestrates the workflow'),
          body: t(
            locale,
            'Coordena o fluxo de pagamento protegido como uma camada de tecnologia entre a experiência comercial e o executor financeiro autorizado.',
            'Coordinates the protected payment workflow as a technology layer between the commercial experience and the authorized financial executor.',
          ),
        },
        {
          title: t(locale, 'Valida o ciclo', 'Validates the lifecycle'),
          body: t(
            locale,
            'Confirma transições, estados e instruções antes de emitir a próxima ação operacional.',
            'Checks transitions, state changes, and instructions before the next operational step is emitted.',
          ),
        },
        {
          title: t(locale, 'Produz evidência', 'Produces evidence'),
          body: t(
            locale,
            'Regista acontecimentos, confirmações e decisões para auditoria e reconciliação.',
            'Records events, confirmations, and decisions for audit and reconciliation.',
          ),
        },
        {
          title: t(locale, 'Recebe eventos', 'Receives events'),
          body: t(
            locale,
            'Lê confirmações de PSP, banco ou parceiro financeiro e atualiza o estado da transação.',
            'Consumes confirmations from the PSP, bank, or financial partner and updates transaction state.',
          ),
        },
        {
          title: t(locale, 'Isola parceiros', 'Supports partner isolation'),
          body: t(
            locale,
            'Mantém cada parceiro com o seu escopo, acesso e trilha operacional.',
            'Keeps each partner isolated by scope, access, and operational trail.',
          ),
        },
        {
          title: t(locale, 'Facilita reconciliação', 'Supports reconciliation'),
          body: t(
            locale,
            'Ajuda equipas operacionais e técnicas a comparar instruções, eventos e estado final.',
            'Helps operational and technical teams compare instructions, events, and final state.',
          ),
        },
      ],
    }),
    renderListSection({
      id: 'boundary',
      eyebrow: t(locale, 'Limite', 'Boundary'),
      title: t(locale, 'O que a Arkhe não faz', 'What Arkhe does not do'),
      items: [
        t(locale, 'A Arkhe não é banco.', 'Arkhe is not a bank.'),
        t(locale, 'A Arkhe não é PSP.', 'Arkhe is not a PSP.'),
        t(locale, 'A Arkhe não guarda dinheiro de clientes.', 'Arkhe does not store client money.'),
        t(locale, 'A Arkhe não custodia fundos.', 'Arkhe does not custody funds.'),
        t(locale, 'A Arkhe não mantém saldos.', 'Arkhe does not maintain balances.'),
        t(locale, 'A Arkhe não opera carteiras digitais.', 'Arkhe does not operate digital wallets.'),
        t(locale, 'A Arkhe não movimenta dinheiro diretamente.', 'Arkhe does not directly move money.'),
        t(locale, 'A Arkhe não executa liquidação, compensação ou settlement.', 'Arkhe does not execute settlement, clearing, or payout.'),
        t(locale, 'A Arkhe não cobra taxas sobre dinheiro parado.', 'Arkhe does not charge fees on idle balances.'),
        t(locale, 'A Arkhe cobra pelo uso da tecnologia, não pelo saldo protegido.', 'Arkhe charges for technology usage, not for protected balances.'),
      ],
      note: t(
        locale,
        'A Arkhe controla o estado, as regras, as instruções, os eventos e a evidência operacional. O executor financeiro movimenta o dinheiro.',
        'Arkhe controls state, rules, instructions, events, and operational evidence. The financial executor moves the money.',
      ),
    }),
    renderStepsSection({
      id: 'flow',
      eyebrow: t(locale, 'Fluxo', 'Flow'),
      title: t(locale, 'A jornada de uma compra de Luanda para o Huambo', 'A purchase journey from Luanda to Huambo'),
      steps: [
        {
          title: t(locale, 'Compra iniciada', 'Purchase initiated'),
          body: t(
            locale,
            'Um comprador em Luanda quer comprar equipamento de um vendedor no Huambo.',
            'A buyer in Luanda wants to buy equipment from a seller in Huambo.',
          ),
        },
        {
          title: t(locale, 'Confiança em falta', 'Trust gap'),
          body: t(
            locale,
            'O comprador não quer pagar sem confiança de que o produto será entregue.',
            'The buyer does not want to pay without confidence that the product will be delivered.',
          ),
        },
        {
          title: t(locale, 'Confirmação de existência', 'Confirmation exists'),
          body: t(
            locale,
            'O vendedor não quer enviar sem confirmação de que existe um pagamento válido.',
            'The seller does not want to ship without confirmation that a valid payment exists.',
          ),
        },
        {
          title: t(locale, 'Fluxo protegido criado', 'Protected flow created'),
          body: t(
            locale,
            'A plataforma cria um fluxo de pagamento protegido na Arkhe.',
            'The platform creates a protected payment flow in Arkhe.',
          ),
        },
        {
          title: t(locale, 'Pagamento executado fora da Arkhe', 'Payment happens outside Arkhe'),
          body: t(
            locale,
            'O comprador paga através de um banco, PSP ou parceiro financeiro autorizado.',
            'The buyer pays through a bank, PSP, or authorized financial partner.',
          ),
        },
        {
          title: t(locale, 'Dinheiro não entra na Arkhe', 'Money does not enter Arkhe'),
          body: t(
            locale,
            'A Arkhe não recebe o dinheiro.',
            'Arkhe does not receive the money.',
          ),
        },
        {
          title: t(locale, 'Confirmação recebida', 'Confirmation received'),
          body: t(
            locale,
            'A Arkhe recebe confirmação do executor autorizado.',
            'Arkhe receives confirmation from the authorized executor.',
          ),
        },
        {
          title: t(locale, 'Estado atualizado', 'State updated'),
          body: t(locale, 'A Arkhe atualiza o estado da transação.', 'Arkhe updates the transaction state.'),
        },
        {
          title: t(locale, 'Envio do produto', 'Shipment'),
          body: t(locale, 'O vendedor envia o produto.', 'The seller ships the product.'),
        },
        {
          title: t(locale, 'Entrega confirmada', 'Delivery confirmed'),
          body: t(locale, 'A entrega é confirmada.', 'Delivery is confirmed.'),
        },
        {
          title: t(locale, 'Instrução emitida', 'Instruction emitted'),
          body: t(
            locale,
            'A Arkhe valida o estado e emite uma instrução de pagamento.',
            'Arkhe validates the state and emits a payment instruction.',
          ),
        },
        {
          title: t(locale, 'Movimentação autorizada', 'Authorized movement'),
          body: t(
            locale,
            'O executor autorizado movimenta o dinheiro.',
            'The authorized executor moves the money.',
          ),
        },
        {
          title: t(locale, 'Evento devolvido', 'Event returned'),
          body: t(
            locale,
            'O executor envia um evento de volta.',
            'The executor sends an event back.',
          ),
        },
        {
          title: t(locale, 'Reconciliação final', 'Final reconciliation'),
          body: t(
            locale,
            'A Arkhe reconcilia o evento, atualiza o estado final e guarda a evidência auditável.',
            'Arkhe reconciles the event, updates the final state, and stores audit evidence.',
          ),
        },
      ],
      note: t(
        locale,
        'Resultado: comprador com mais confiança, vendedor com mais confiança, plataforma com mais controlo e operação rastreável e auditável.',
        'Outcome: the buyer has more confidence, the seller has more confidence, the platform has more control, and the operation is traceable and auditable.',
      ),
    }),
    renderCardsSection({
      id: 'audience',
      eyebrow: t(locale, 'Público', 'Audience'),
      title: t(locale, 'Quem a Arkhe serve', 'Who Arkhe is for'),
      cards: [
        {
          title: 'PSPs',
          body: t(
            locale,
            'Para provedores de pagamento que querem oferecer fluxos protegidos sem virar o custodiante do produto.',
            'For payment providers that want to offer protected workflows without becoming the product custodian.',
          ),
        },
        {
          title: t(locale, 'Bancos', 'Banks'),
          body: t(
            locale,
            'Para equipas reguladas que executam a movimentação financeira e precisam de uma camada clara de orquestração.',
            'For regulated teams that execute money movement and need a clear orchestration layer around it.',
          ),
        },
        {
          title: t(locale, 'Marketplaces', 'Marketplaces'),
          body: t(
            locale,
            'Para operações que precisam de confiança entre comprador, vendedor e plataforma.',
            'For operations that need trust between buyer, seller, and platform.',
          ),
        },
        {
          title: t(locale, 'Fintechs', 'Fintechs'),
          body: t(
            locale,
            'Para equipas que precisam de orquestração, auditoria e integração de parceiros.',
            'For teams that need orchestration, auditability, and partner integration.',
          ),
        },
        {
          title: t(locale, 'Equipas técnicas', 'Technical teams'),
          body: t(
            locale,
            'Para quem precisa de uma referência clara da API, consolidação de eventos e validação operacional.',
            'For teams that need a clear API reference, event consolidation, and operational validation.',
          ),
        },
      ],
    }),
    renderTilesSection({
      id: 'navigation',
      eyebrow: t(locale, 'Navegação', 'Navigation'),
      title: t(locale, 'Para onde seguir a partir daqui', 'Where to go next'),
      tiles: [
        { label: t(locale, 'O problema', 'The problem'), href: pageUrl(locale, 'product/why-escrow.html') },
        { label: t(locale, 'Modelo não-custodial', 'Non-custodial model'), href: pageUrl(locale, 'product/non-custodial-model.html') },
        { label: t(locale, 'Visão geral da integração', 'Integration overview'), href: pageUrl(locale, 'integration/overview.html') },
        { label: t(locale, 'Guia para PSPs', 'PSP guide'), href: pageUrl(locale, 'partners/psp-guide.html') },
        { label: t(locale, 'Guia para marketplaces', 'Marketplace guide'), href: pageUrl(locale, 'partners/marketplace-guide.html') },
        { label: t(locale, 'Ciclo escrow', 'Escrow lifecycle'), href: pageUrl(locale, 'integration/escrow-lifecycle.html') },
        { label: current.buyerDemo, href: '/pwa/', external: true },
        { label: current.techConsole, href: '/playground/', external: true },
        { label: current.apiReference, href: '/api/v1/reference', external: true },
        { label: current.swagger, href: '/api/v1/docs', external: true },
      ],
    }),
  ];

  return renderShell({
    locale,
    pathName,
    title,
    description,
    hero,
    sections,
  });
}

function simpleCardsPage(locale, pathName, key, heroData, sections) {
  return renderShell({
    locale,
    pathName,
    title: heroData.title,
    description: heroData.description,
    hero: renderHero(heroData.hero),
    sections,
  });
}

function buildWhyPage(locale) {
  const pathName = 'product/why-escrow.html';
  const title = t(locale, 'Por que os pagamentos protegidos fazem sentido | Arkhe Core', 'Why protected payments matter | Arkhe Core');
  const description = t(
    locale,
    'Explica o problema de confiança que os pagamentos protegidos resolvem e como a Arkhe ajuda sem custodiar fundos.',
    'Explains the trust problem protected payments solve and how Arkhe helps without taking custody of funds.',
  );

  const hero = renderHero({
    locale,
    title: t(locale, 'Por que os pagamentos protegidos fazem sentido', 'Why protected payments matter'),
    lede: t(
      locale,
      'Quando a venda depende de confiança entre partes que não se conhecem, o fluxo protegido reduz o risco sem transformar a plataforma num banco.',
      'When a sale depends on trust between parties that do not know each other, a protected flow reduces risk without turning the platform into a bank.',
    ),
    ctas: [
      { label: t(locale, 'Modelo não-custodial', 'Non-custodial model'), href: pageUrl(locale, 'product/non-custodial-model.html'), primary: true },
      { label: t(locale, 'Visão geral da integração', 'Integration overview'), href: pageUrl(locale, 'integration/overview.html') },
    ],
    facts: [
      t(locale, 'O comprador quer segurança.', 'The buyer wants certainty.'),
      t(locale, 'O vendedor quer confirmação.', 'The seller wants confirmation.'),
      t(locale, 'A plataforma quer previsibilidade.', 'The platform wants predictability.'),
    ],
    asideTitle: t(locale, 'Proteção sem custódia: Arkhe organiza o fluxo, não o dinheiro.', 'Protection without custody: Arkhe organizes the workflow, not the money.'),
  });

  const sections = [
    renderCopySection({
      locale,
      id: 'problem',
      eyebrow: t(locale, 'Problema', 'Problem'),
      title: t(locale, 'Confiar antes de pagar, ou pagar antes de confiar?', 'Trust first or pay first?'),
      paragraphs: [
        t(
          locale,
          'Em Angola, muitos negócios digitais ainda dependem de combinação manual, prova informal e muita insistência humana para fechar uma venda.',
          'In Angola, many digital businesses still rely on manual coordination, informal proof, and a lot of human follow-up to close a sale.',
        ),
        t(
          locale,
          'Pagamentos protegidos dão uma regra simples: a entrega ou condição acordada precisa acontecer antes da liberação financeira ser instruída.',
          'Protected payments provide a simple rule: the agreed delivery or condition must happen before the financial release is instructed.',
        ),
      ],
    }),
    renderTableSection({
      id: 'compare',
      eyebrow: t(locale, 'Comparação', 'Comparison'),
      title: t(locale, 'Pagamento simples vs pagamento protegido', 'Simple payment vs protected payment'),
      headers: [t(locale, 'Tema', 'Topic'), t(locale, 'Pagamento simples', 'Simple payment'), t(locale, 'Pagamento protegido', 'Protected payment')],
      rows: [
        [t(locale, 'Confiança', 'Trust'), t(locale, 'Depende da relação entre as partes.', 'Depends on the relationship between the parties.'), t(locale, 'A condição de entrega fica explícita.', 'The delivery condition is explicit.')],
        [t(locale, 'Plataforma', 'Platform'), t(locale, 'Pode ficar no meio sem regra clara.', 'May get stuck in the middle without a clear rule.'), t(locale, 'Segue um fluxo definido e auditável.', 'Follows a defined, auditable workflow.')],
        [t(locale, 'Dinheiro', 'Money'), t(locale, 'Pode parecer uma simples transferência.', 'May look like a simple transfer.'), t(locale, 'A movimentação fica com o executor autorizado.', 'Money movement stays with the authorized executor.')],
        [t(locale, 'Resultado', 'Outcome'), t(locale, 'Mais risco de disputa.', 'More dispute risk.'), t(locale, 'Mais previsibilidade e prova operacional.', 'More predictability and operational proof.')],
      ],
    }),
    renderCardsSection({
      id: 'use-cases',
      eyebrow: t(locale, 'Casos', 'Use cases'),
      title: t(locale, 'Onde isto já faz diferença', 'Where this already matters'),
      cards: [
        { title: 'E-commerce', body: t(locale, 'Pedidos mais valiosos, com entrega confirmada antes da liberação.', 'Higher-value orders where delivery is confirmed before release.') },
        { title: 'Marketplaces', body: t(locale, 'Reduz a hesitação entre vendedor e comprador desconhecidos.', 'Reduces hesitation between unfamiliar buyers and sellers.') },
        { title: 'Serviços', body: t(locale, 'A condição pode ser conclusão, aceite ou validação do serviço.', 'The condition can be completion, acceptance, or service validation.') },
        { title: t(locale, 'B2B', 'B2B'), body: t(locale, 'Ótimo para encomendas faseadas, marcos e compras de maior valor.', 'Useful for staged orders, milestones, and larger purchases.') },
      ],
    }),
    renderCopySection({
      locale,
      id: 'how-helps',
      eyebrow: t(locale, 'Arkhe', 'Arkhe'),
      title: t(locale, 'Como a Arkhe ajuda', 'How Arkhe helps'),
      paragraphs: [
        t(
          locale,
          'A Arkhe funciona como coordenador digital do pagamento protegido. Ela acompanha o estado da transação, valida cada etapa, regista evidência e emite instruções para o executor financeiro autorizado.',
          'Arkhe works as a digital coordinator for protected payments. It tracks transaction state, validates each step, records evidence, and emits instructions to the authorized financial executor.',
        ),
        t(
          locale,
          'A Arkhe digitaliza a lógica do intermediário de confiança, sem guardar o dinheiro.',
          'Arkhe digitizes the logic of a trusted intermediary without holding the money.',
        ),
      ],
      note: t(
        locale,
        'Isso melhora a confiança entre comprador e vendedor, reduz o risco operacional da plataforma e aumenta o controlo, a auditabilidade e a reconciliação.',
        'That improves trust between buyer and seller, lowers platform operational risk, and increases control, auditability, and reconciliation.',
      ),
    }),
    renderListSection({
      id: 'boundary',
      eyebrow: t(locale, 'Limite', 'Boundary'),
      title: t(locale, 'A fronteira continua clara', 'The boundary stays clear'),
      items: [
        t(locale, 'A Arkhe não é a instituição financeira.', 'Arkhe is not the financial institution.'),
        t(locale, 'A Arkhe não recebe nem guarda fundos.', 'Arkhe does not receive or store funds.'),
        t(locale, 'A Arkhe não libera dinheiro por conta própria.', 'Arkhe does not release money on its own.'),
        t(locale, 'A Arkhe não executa settlement, clearing ou payout.', 'Arkhe does not execute settlement, clearing, or payout.'),
      ],
      note: t(
        locale,
        'A Arkhe orquestra o fluxo. O executor financeiro autorizado movimenta o dinheiro.',
        'Arkhe orchestrates the workflow. The authorized financial executor moves the money.',
      ),
    }),
  ];

  return renderShell({ locale, pathName, title, description, hero, sections });
}

function buildModelPage(locale) {
  const pathName = 'product/non-custodial-model.html';
  const title = t(locale, 'Modelo não-custodial | Arkhe Core', 'Non-custodial model | Arkhe Core');
  const description = t(
    locale,
    'Explica a fronteira de responsabilidade entre a Arkhe e o executor financeiro autorizado.',
    'Explains the responsibility boundary between Arkhe and the authorized financial executor.',
  );
  const hero = renderHero({
    locale,
    title: t(locale, 'Modelo não-custodial', 'Non-custodial model'),
    lede: t(
      locale,
      'A Arkhe controla o estado do fluxo e as instruções operacionais. O dinheiro continua com o executor financeiro autorizado.',
      'Arkhe controls workflow state and operational instructions. The money stays with the authorized financial executor.',
    ),
    ctas: [
      { label: t(locale, 'Visão geral da integração', 'Integration overview'), href: pageUrl(locale, 'integration/overview.html'), primary: true },
      { label: t(locale, 'Ciclo escrow', 'Escrow lifecycle'), href: pageUrl(locale, 'integration/escrow-lifecycle.html') },
    ],
    facts: [
      t(locale, 'Estado e dinheiro não são a mesma coisa.', 'State and money are not the same thing.'),
      t(locale, 'Instruções são diferentes de movimentação.', 'Instructions are different from money movement.'),
      t(locale, 'Auditoria depende de prova, não de promessas.', 'Auditability depends on evidence, not promises.'),
    ],
    asideTitle: t(locale, 'A Arkhe digitaliza a lógica do intermediário de confiança, sem guardar o dinheiro.', 'Arkhe digitizes the logic of a trusted intermediary without holding the money.'),
  });

  const sections = [
    renderCopySection({
      locale,
      id: 'model',
      eyebrow: t(locale, 'Modelo', 'Model'),
      title: t(locale, 'A responsabilidade está dividida por função', 'Responsibility is divided by function'),
      paragraphs: [
        t(
          locale,
          'A Arkhe mantém a lógica do fluxo, as regras de transição, a evidência operacional e a reconciliação. O executor financeiro mantém a responsabilidade pela movimentação do dinheiro.',
          'Arkhe maintains workflow logic, transition rules, operational evidence, and reconciliation. The financial executor remains responsible for money movement.',
        ),
      ],
      note: t(
        locale,
        'Isso permite falar de pagamento protegido sem sugerir custódia, saldo ou wallet.',
        'This lets us talk about protected payments without implying custody, balances, or wallets.',
      ),
    }),
    renderTableSection({
      id: 'responsibility',
      eyebrow: t(locale, 'Responsabilidade', 'Responsibility'),
      title: t(locale, 'Quem faz o quê', 'Who does what'),
      headers: [t(locale, 'Função', 'Function'), t(locale, 'Arkhe', 'Arkhe'), t(locale, 'Executor autorizado', 'Authorized executor')],
      rows: [
        [t(locale, 'Estado do fluxo', 'Workflow state'), t(locale, 'Controla', 'Controls'), t(locale, 'Confirma resultados', 'Confirms outcomes')],
        [t(locale, 'Instruções', 'Instructions'), t(locale, 'Emite', 'Emits'), t(locale, 'Executa', 'Executes')],
        [t(locale, 'Dinheiro', 'Money'), t(locale, 'Não movimenta', 'Does not move it'), t(locale, 'Movimenta', 'Moves it')],
        [t(locale, 'Evidência', 'Evidence'), t(locale, 'Regista', 'Records'), t(locale, 'Fornece eventos', 'Provides events')],
      ],
    }),
    renderCardsSection({
      id: 'does',
      eyebrow: t(locale, 'Benefícios', 'Benefits'),
      title: t(locale, 'O que muda na prática', 'What changes in practice'),
      cards: [
        { title: t(locale, 'Mais confiança', 'More trust'), body: t(locale, 'Comprador e vendedor sabem em que condição a liberação acontece.', 'Buyer and seller know the condition that triggers release.') },
        { title: t(locale, 'Menos risco operacional', 'Less operational risk'), body: t(locale, 'A plataforma não precisa carregar dinheiro do cliente na própria tesouraria.', 'The platform does not need to carry client money in its own treasury.') },
        { title: t(locale, 'Mais controlo', 'More control'), body: t(locale, 'Cada transição fica explícita e cada evento pode ser auditado.', 'Each transition is explicit and each event can be audited.') },
      ],
    }),
    renderListSection({
      id: 'does-not',
      eyebrow: t(locale, 'Limite', 'Boundary'),
      title: t(locale, 'O que a Arkhe não substitui', 'What Arkhe does not replace'),
      items: [
        t(locale, 'Não substitui o banco, PSP ou parceiro financeiro.', 'It does not replace the bank, PSP, or financial partner.'),
        t(locale, 'Não substitui o processo regulado de settlement.', 'It does not replace the regulated settlement process.'),
        t(locale, 'Não substitui a conta onde o executor financeiro opera.', 'It does not replace the account where the financial executor operates.'),
      ],
      note: t(locale, 'A Arkhe coordena. O executor financeiro executa a movimentação.', 'Arkhe coordinates. The financial executor performs the movement.'),
    }),
  ];
  return renderShell({ locale, pathName, title, description, hero, sections });
}

function buildIntegrationOverview(locale) {
  const pathName = 'integration/overview.html';
  const title = t(locale, 'Visão geral da integração | Arkhe Core', 'Integration overview | Arkhe Core');
  const description = t(
    locale,
    'Resumo do caminho de integração para PSPs, bancos, marketplaces e equipas técnicas.',
    'A concise integration path for PSPs, banks, marketplaces, and technical teams.',
  );
  const hero = renderHero({
    locale,
    title: t(locale, 'Visão geral da integração', 'Integration overview'),
    lede: t(
      locale,
      'Do entendimento do modelo à validação operacional, a integração mantém uma fronteira clara entre orquestração e movimentação de dinheiro.',
      'From model understanding to operational validation, the integration keeps a clear boundary between orchestration and money movement.',
    ),
    ctas: [
      { label: currentLabel(locale, 'apiReference'), href: '/api/v1/reference', primary: true, external: true },
      { label: t(locale, 'Modelo não-custodial', 'Non-custodial model'), href: pageUrl(locale, 'product/non-custodial-model.html') },
    ],
    facts: [
      t(locale, 'Scalar é a referência principal.', 'Scalar is the main reference.'),
      t(locale, 'Swagger é fallback.', 'Swagger is fallback.'),
      t(locale, 'Webhooks e reconciliação fecham o ciclo.', 'Webhooks and reconciliation close the loop.'),
    ],
    asideTitle: t(locale, 'Integre primeiro a lógica, depois valide os eventos e o estado final.', 'Integrate the logic first, then validate events and final state.'),
  });

  const sections = [
    renderStepsSection({
      id: 'lifecycle',
      eyebrow: t(locale, 'Integração', 'Integration'),
      title: t(locale, 'A sequência recomendada', 'Recommended sequence'),
      steps: [
        { title: t(locale, 'Entender o modelo', 'Understand the model'), body: t(locale, 'Comece pela fronteira entre Arkhe e executor financeiro.', 'Start with the boundary between Arkhe and the financial executor.') },
        { title: t(locale, 'Criar o fluxo', 'Create the flow'), body: t(locale, 'Abra um pagamento protegido e associe as condições do negócio.', 'Open a protected payment flow and attach the business conditions.') },
        { title: t(locale, 'Receber confirmação', 'Receive confirmation'), body: t(locale, 'A confirmação do executor financeiro entra como evento.', 'The financial executor confirmation arrives as an event.') },
        { title: t(locale, 'Emitir instrução', 'Emit instruction'), body: t(locale, 'Quando o estado permite, a Arkhe emite a instrução operacional.', 'When the state allows it, Arkhe emits the operational instruction.') },
        { title: t(locale, 'Reconciliação e prova', 'Reconcile and prove'), body: t(locale, 'Feche o fluxo com evento, estado final e evidência auditável.', 'Close the flow with an event, final state, and audit evidence.') },
      ],
    }),
    renderTableSection({
      id: 'roles',
      eyebrow: t(locale, 'Papéis', 'Roles'),
      title: t(locale, 'Quem faz parte da integração', 'Who participates in the integration'),
      headers: [t(locale, 'Ator', 'Actor'), t(locale, 'Papel', 'Role')],
      rows: [
        [t(locale, 'Plataforma', 'Platform'), t(locale, 'Orquestra o produto e chama a Arkhe.', 'Orchestrates the product and calls Arkhe.')],
        [t(locale, 'Arkhe', 'Arkhe'), t(locale, 'Controla estado, transições, instruções e evidência.', 'Controls state, transitions, instructions, and evidence.')],
        [t(locale, 'Executor financeiro', 'Financial executor'), t(locale, 'Movimenta o dinheiro e devolve eventos.', 'Moves the money and returns events.')],
        [t(locale, 'Equipa técnica', 'Technical team'), t(locale, 'Integra API, webhooks e reconciliação.', 'Integrates API, webhooks, and reconciliation.')],
      ],
    }),
    renderCardsSection({
      id: 'api-areas',
      eyebrow: t(locale, 'API', 'API'),
      title: t(locale, 'Áreas da API que importam primeiro', 'API areas that matter first'),
      cards: [
        { title: t(locale, 'Escrows', 'Escrows'), body: t(locale, 'Criar e consultar o fluxo protegido.', 'Create and inspect the protected flow.') },
        { title: t(locale, 'Payment instructions', 'Payment instructions'), body: t(locale, 'Emitir e acompanhar a instrução operacional.', 'Emit and track the operational instruction.') },
        { title: t(locale, 'Webhooks', 'Webhooks'), body: t(locale, 'Receber eventos e atualizar o estado.', 'Receive events and update state.') },
        { title: t(locale, 'Ledger and evidence', 'Ledger and evidence'), body: t(locale, 'Confirmar o que aconteceu e quando.', 'Confirm what happened and when.') },
      ],
    }),
    renderCopySection({
      locale,
      id: 'example-path',
      eyebrow: t(locale, 'Exemplo', 'Example'),
      title: t(locale, 'Um caminho de implementação simples', 'A simple implementation path'),
      paragraphs: [
        t(locale, 'Comece com um caso de uso único, como uma compra protegida entre duas partes que não se conhecem.', 'Start with one use case, such as a protected purchase between two parties that do not know each other.'),
        t(locale, 'Depois adicione confirmação do executor, condições de entrega, evento de release e reconciliação final.', 'Then add executor confirmation, delivery conditions, release events, and final reconciliation.'),
      ],
      note: t(locale, 'A melhor integração deixa clara a diferença entre orquestração na Arkhe e movimentação no executor.', 'The best integration makes the difference between orchestration in Arkhe and movement in the executor very clear.'),
    }),
  ];

  return renderShell({ locale, pathName, title, description, hero, sections });
}

function currentLabel(locale, key) {
  const current = locales[locale];
  return current[key];
}

function buildLifecycle(locale) {
  const pathName = 'integration/escrow-lifecycle.html';
  const title = t(locale, 'Ciclo escrow | Arkhe Core', 'Escrow lifecycle | Arkhe Core');
  const description = t(
    locale,
    'Estados, transições e instruções operacionais do fluxo escrow da Arkhe.',
    'States, transitions, and operational instructions for Arkhe escrow flows.',
  );
  const hero = renderHero({
    locale,
    title: t(locale, 'Ciclo escrow', 'Escrow lifecycle'),
    lede: t(
      locale,
      'A Arkhe valida transições de estado e separa claramente o estado do fluxo da instrução financeira e do evento do executor.',
      'Arkhe validates state transitions and keeps workflow state separate from the financial instruction and executor event.',
    ),
    ctas: [
      { label: t(locale, 'Webhooks', 'Webhooks'), href: pageUrl(locale, 'integration/webhooks.html'), primary: true },
      { label: currentLabel(locale, 'apiReference'), href: '/api/v1/reference', external: true },
    ],
    facts: [
      t(locale, 'Estado interno não é a mesma coisa que dinheiro movimentado.', 'Internal state is not the same as money movement.'),
      t(locale, 'Instrução não executa sozinha.', 'An instruction does not execute by itself.'),
      t(locale, 'Evento confirma, não substitui a lógica.', 'An event confirms; it does not replace the logic.'),
    ],
    asideTitle: t(locale, 'Use o ciclo para manter release, refund, disputa e expiração visíveis.', 'Use the lifecycle to keep release, refund, dispute, and expiry visible.'),
  });

  const sections = [
    renderTableSection({
      id: 'diagram',
      eyebrow: t(locale, 'Estados', 'States'),
      title: t(locale, 'Os estados mais importantes do fluxo', 'The key flow states'),
      headers: [t(locale, 'Estado', 'State'), t(locale, 'Significado', 'Meaning')],
      rows: [
        ['PENDING_DEPOSIT', t(locale, 'Aguardando confirmação de financiamento.', 'Waiting for funding confirmation.')],
        ['FUNDS_SECURED', t(locale, 'O executor confirmou que o valor ficou seguro.', 'The executor confirmed the value is secured.')],
        ['RELEASE_PENDING', t(locale, 'A liberação foi pedida e aguarda execução.', 'Release was requested and is waiting for execution.')],
        ['REFUND_PENDING', t(locale, 'O reembolso foi pedido e aguarda execução.', 'Refund was requested and is waiting for execution.')],
        ['COMPLETED', t(locale, 'A liberação final foi confirmada.', 'Final release was confirmed.')],
        ['REFUNDED', t(locale, 'O reembolso final foi confirmado.', 'Final refund was confirmed.')],
      ],
      note: t(locale, 'Os labels públicos podem ser mais amigáveis, mas a lógica operacional precisa permanecer consistente.', 'Public labels can be friendlier, but the operational logic must remain consistent.'),
    }),
    renderTableSection({
      id: 'transitions',
      eyebrow: t(locale, 'Transições', 'Transitions'),
      title: t(locale, 'Como o fluxo avança', 'How the flow advances'),
      headers: [t(locale, 'Gatilho', 'Trigger'), t(locale, 'Efeito', 'Effect')],
      rows: [
        [t(locale, 'Confirmação de financiamento', 'Funding confirmation'), t(locale, 'Move a transação para FUNDS_SECURED.', 'Moves the transaction to FUNDS_SECURED.')],
        [t(locale, 'Condição de entrega satisfeita', 'Delivery condition satisfied'), t(locale, 'Permite emitir release.', 'Allows release to be emitted.')],
        [t(locale, 'Pedido de refund', 'Refund request'), t(locale, 'Gera instrução de refund.', 'Generates a refund instruction.')],
        [t(locale, 'Disputa aberta', 'Dispute opened'), t(locale, 'Bloqueia o caminho comercial até resolução.', 'Locks the commercial path until resolution.')],
      ],
    }),
    renderCopySection({
      locale,
      id: 'instructions',
      eyebrow: t(locale, 'Instruções', 'Instructions'),
      title: t(locale, 'Instruções de pagamento e eventos do executor', 'Payment instructions and executor events'),
      paragraphs: [
        t(locale, 'A release request cria uma instrução RELEASE. A refund request cria uma instrução REFUND.', 'A release request creates a RELEASE instruction. A refund request creates a REFUND instruction.'),
        t(locale, 'O estado da instrução continua separado do estado da transação, porque o executor pode estar PENDING, PROCESSING, SUCCEEDED, FAILED ou UNKNOWN.', 'The instruction state remains separate from the transaction state because the executor can be PENDING, PROCESSING, SUCCEEDED, FAILED, or UNKNOWN.'),
      ],
      note: t(locale, 'Essa separação evita que um evento técnico seja confundido com dinheiro movimentado.', 'That separation keeps a technical event from being confused with money movement.'),
    }),
    renderListSection({
      id: 'provider-events',
      eyebrow: t(locale, 'Eventos', 'Events'),
      title: t(locale, 'O que a Arkhe precisa receber do parceiro', 'What Arkhe needs from the partner'),
      items: [
        t(locale, 'Confirmação de financiamento ou de saldo seguro.', 'Funding or secured-balance confirmation.'),
        t(locale, 'Resultado da execução de release ou refund.', 'Release or refund execution result.'),
        t(locale, 'Eventos fora de ordem ou duplicados, quando acontecerem.', 'Out-of-order or duplicate events, when they happen.'),
        t(locale, 'Sinais de falha para auditoria e reconciliação.', 'Failure signals for audit and reconciliation.'),
      ],
    }),
    renderCopySection({
      locale,
      id: 'failures',
      eyebrow: t(locale, 'Falhas', 'Failures'),
      title: t(locale, 'Falhas e disputa precisam ficar explícitas', 'Failures and disputes must stay explicit'),
      paragraphs: [
        t(locale, 'Se um evento falhar, atrasar ou chegar duplicado, a Arkhe mantém o histórico e o estado legíveis para análise operacional.', 'If an event fails, arrives late, or arrives twice, Arkhe keeps the history and state readable for operational review.'),
        t(locale, 'Se a disputa abrir, o fluxo deixa de ser apenas uma questão comercial e passa a exigir coordenação operacional.', 'If a dispute opens, the flow stops being only a commercial issue and starts requiring operational coordination.'),
      ],
      note: t(locale, 'Arkhe rastreia o processo. O executor confirma o movimento do dinheiro.', 'Arkhe tracks the process. The executor confirms the movement of money.'),
    }),
  ];
  return renderShell({ locale, pathName, title, description, hero, sections });
}

function buildWebhooks(locale) {
  const pathName = 'integration/webhooks.html';
  const title = t(locale, 'Webhooks | Arkhe Core', 'Webhooks | Arkhe Core');
  const description = t(
    locale,
    'Como a Arkhe recebe eventos do executor financeiro e notifica a plataforma.',
    'How Arkhe receives events from the financial executor and notifies the platform.',
  );
  const hero = renderHero({
    locale,
    title: t(locale, 'Webhooks', 'Webhooks'),
    lede: t(
      locale,
      'Os eventos entram de forma previsível, são guardados primeiro na inbox e depois processados com segurança para manter o estado consistente.',
      'Events arrive predictably, are stored in the inbox first, and then processed safely to keep state consistent.',
    ),
    ctas: [
      { label: t(locale, 'Reconciliação', 'Reconciliation'), href: pageUrl(locale, 'integration/reconciliation.html'), primary: true },
      { label: currentLabel(locale, 'apiReference'), href: '/api/v1/reference', external: true },
    ],
    facts: [
      t(locale, 'Arkhe processa eventos, não promessas.', 'Arkhe processes events, not promises.'),
      t(locale, 'Inbox primeiro, processamento depois.', 'Inbox first, processing second.'),
      t(locale, 'Repetição e ordem precisam ser tratadas.', 'Duplicates and ordering need handling.'),
    ],
    asideTitle: t(locale, 'A arquitetura é simples: receber, guardar, processar, reconciliar.', 'The architecture is simple: receive, store, process, reconcile.'),
  });

  const sections = [
    renderTableSection({
      id: 'directions',
      eyebrow: t(locale, 'Direções', 'Directions'),
      title: t(locale, 'Inbound e outbound', 'Inbound and outbound'),
      headers: [t(locale, 'Tipo', 'Type'), t(locale, 'Função', 'Purpose')],
      rows: [
        [t(locale, 'Inbound', 'Inbound'), t(locale, 'Evento que vem do executor financeiro para a Arkhe.', 'An event that comes from the financial executor to Arkhe.')],
        [t(locale, 'Outbound', 'Outbound'), t(locale, 'Notificação que sai da Arkhe para a plataforma ou parceiro.', 'A notification that leaves Arkhe for the platform or partner.')],
      ],
    }),
    renderCopySection({
      locale,
      id: 'model',
      eyebrow: t(locale, 'Modelo', 'Model'),
      title: t(locale, 'Inbox e outbox evitam perda de contexto', 'Inbox and outbox prevent lost context'),
      paragraphs: [
        t(locale, 'Eventos do parceiro entram primeiro na inbox. Depois o processador atualiza o estado e publica o próximo sinal.', 'Partner events land in the inbox first. Then the processor updates state and emits the next signal.'),
        t(locale, 'Isso reduz risco de duplicação, de ordem errada e de inconsistência entre sistemas.', 'That reduces the risk of duplication, ordering mistakes, and cross-system inconsistency.'),
      ],
      note: t(locale, 'Arkhe não promete entregar o dinheiro; ela garante que os eventos e o estado fiquem legíveis.', 'Arkhe does not promise delivery of money; it ensures events and state remain legible.'),
    }),
    renderCopySection({
      locale,
      id: 'retry',
      eyebrow: t(locale, 'Retentativa', 'Retry'),
      title: t(locale, 'Retentativa e ordem dos eventos', 'Retry and event ordering'),
      paragraphs: [
        t(locale, 'Um evento pode chegar atrasado, duplicado ou fora de ordem. O sistema precisa aceitar isso sem quebrar o estado.', 'An event can arrive late, duplicated, or out of order. The system must accept that without breaking state.'),
        t(locale, 'Quando isso acontece, a Arkhe mantém a transação consistente e deixa a investigação operacional visível.', 'When that happens, Arkhe keeps the transaction consistent and makes operational investigation visible.'),
      ],
    }),
    renderCopySection({
      locale,
      id: 'security',
      eyebrow: t(locale, 'Segurança', 'Security'),
      title: t(locale, 'Notas de segurança', 'Security notes'),
      paragraphs: [
        t(locale, 'Os webhooks devem ser assinados, validados e tratados como entradas operacionais sensíveis.', 'Webhooks must be signed, validated, and handled as sensitive operational inputs.'),
        t(locale, 'A integração nunca deve inferir custódia ou movimentação de dinheiro a partir de um webhook sozinho.', 'The integration should never infer custody or money movement from a webhook alone.'),
      ],
    }),
    renderStepsSection({
      id: 'flow',
      eyebrow: t(locale, 'Exemplo', 'Example'),
      title: t(locale, 'Fluxo simples de eventos', 'Simple event flow'),
      steps: [
        { title: t(locale, 'Executor confirma financiamento', 'Executor confirms funding'), body: t(locale, 'Chega um evento inbound.', 'An inbound event arrives.') },
        { title: t(locale, 'Arkhe grava inbox', 'Arkhe records inbox'), body: t(locale, 'O evento é persistido antes do processamento.', 'The event is persisted before processing.') },
        { title: t(locale, 'Estado é atualizado', 'State is updated'), body: t(locale, 'A transação avança para o próximo estado.', 'The transaction moves to the next state.') },
        { title: t(locale, 'Plataforma recebe notificação', 'Platform receives notification'), body: t(locale, 'A outbox publica o resultado relevante.', 'The outbox publishes the relevant result.') },
      ],
    }),
  ];
  return renderShell({ locale, pathName, title, description, hero, sections });
}

function buildReconciliation(locale) {
  const pathName = 'integration/reconciliation.html';
  const title = t(locale, 'Reconciliação | Arkhe Core', 'Reconciliation | Arkhe Core');
  const description = t(
    locale,
    'Como a Arkhe compara estado, eventos e instruções para detectar divergências.',
    'How Arkhe compares state, events, and instructions to detect mismatches.',
  );
  const hero = renderHero({
    locale,
    title: t(locale, 'Reconciliação', 'Reconciliation'),
    lede: t(
      locale,
      'Reconciliação não é movimentar dinheiro. É comparar o que foi pedido, o que foi confirmado e o que foi concluído.',
      'Reconciliation is not money movement. It is comparing what was requested, what was confirmed, and what was completed.',
    ),
    ctas: [
      { label: t(locale, 'Webhooks', 'Webhooks'), href: pageUrl(locale, 'integration/webhooks.html'), primary: true },
      { label: currentLabel(locale, 'apiReference'), href: '/api/v1/reference', external: true },
    ],
    facts: [
      t(locale, 'Reconciliar é comparar registos.', 'To reconcile is to compare records.'),
      t(locale, 'Desvio gera item de mismatch.', 'A deviation becomes a mismatch item.'),
      t(locale, 'Evidência deve ficar anexada ao resultado.', 'Evidence should remain attached to the result.'),
    ],
    asideTitle: t(locale, 'Quanto mais claro o ciclo, mais fácil fica explicar o resultado ao negócio e ao regulador.', 'The clearer the cycle, the easier it is to explain the result to business and regulators.'),
  });

  const sections = [
    renderCopySection({
      locale,
      id: 'solve',
      eyebrow: t(locale, 'O que resolve', 'What it solves'),
      title: t(locale, 'O que a reconciliação resolve', 'What reconciliation solves'),
      paragraphs: [
        t(locale, 'Ela ajuda a identificar quando o estado interno, o evento do executor e o registo operacional já não contam a mesma história.', 'It helps identify when internal state, executor events, and the operational record no longer tell the same story.'),
        t(locale, 'Esse é o ponto em que a equipa precisa de visibilidade, não de suposição.', 'That is the point where the team needs visibility, not guesswork.'),
      ],
    }),
    renderTableSection({
      id: 'mismatches',
      eyebrow: t(locale, 'Exemplos', 'Examples'),
      title: t(locale, 'Situações típicas de mismatch', 'Typical mismatch situations'),
      headers: [t(locale, 'Tipo', 'Type'), t(locale, 'Exemplo', 'Example')],
      rows: [
        [t(locale, 'Status diferente', 'Different status'), t(locale, 'O executor confirma um resultado que ainda não aparece no fluxo.', 'The executor confirms an outcome not yet reflected in the flow.')],
        [t(locale, 'Valor diferente', 'Different amount'), t(locale, 'O valor confirmado não bate com o valor esperado.', 'The confirmed amount does not match the expected amount.')],
        [t(locale, 'Estado diferente', 'Different state'), t(locale, 'A instrução diz uma coisa e o escrow state diz outra.', 'The instruction says one thing and the escrow state says another.')],
      ],
    }),
    renderCopySection({
      locale,
      id: 'audit',
      eyebrow: t(locale, 'Auditoria', 'Audit'),
      title: t(locale, 'Reconciliação e auditoria andam juntas', 'Reconciliation and audit go together'),
      paragraphs: [
        t(locale, 'A reconciliação não vive sozinha. Ela ganha valor quando cada divergência deixa um rasto claro de decisões e eventos.', 'Reconciliation does not live alone. It becomes valuable when every divergence leaves a clear trail of decisions and events.'),
        t(locale, 'Isso facilita investigação, prova operacional e resposta a parceiros ou reguladores.', 'That supports investigation, operational proof, and responses to partners or regulators.'),
      ],
      note: t(locale, 'Reconciliar é uma forma de transformar operação em prova.', 'Reconciling is a way to turn operations into proof.'),
    }),
    renderListSection({
      id: 'visibility',
      eyebrow: t(locale, 'Operação', 'Operations'),
      title: t(locale, 'Visibilidade que a equipa operacional precisa', 'Visibility the operations team needs'),
      items: [
        t(locale, 'Onde está o desvio?', 'Where is the deviation?'),
        t(locale, 'Que evento ainda falta?', 'Which event is still missing?'),
        t(locale, 'Qual instrução não foi confirmada?', 'Which instruction was not confirmed?'),
        t(locale, 'Qual evidência já existe?', 'What evidence already exists?'),
      ],
    }),
  ];
  return renderShell({ locale, pathName, title, description, hero, sections });
}

function buildReadiness(locale) {
  const pathName = 'operations/readiness.html';
  const title = t(locale, 'Prontidão operacional | Arkhe Core', 'Operational readiness | Arkhe Core');
  const description = t(
    locale,
    'Checklist prático para preparar operação, suporte e monitorização do fluxo Arkhe.',
    'Practical checklist for preparing Arkhe operations, support, and monitoring.',
  );
  const hero = renderHero({
    locale,
    title: t(locale, 'Prontidão operacional', 'Operational readiness'),
    lede: t(
      locale,
      'Antes de colocar um fluxo protegido em produção, a equipa precisa de saber onde existem dependências, falhas e pontos de recuperação.',
      'Before putting a protected flow into production, the team needs to know where dependencies, failures, and recovery points live.',
    ),
    ctas: [
      { label: t(locale, 'Reconciliação', 'Reconciliation'), href: pageUrl(locale, 'integration/reconciliation.html'), primary: true },
      { label: currentLabel(locale, 'apiReference'), href: '/api/v1/reference', external: true },
    ],
    facts: [
      t(locale, 'Operação boa precisa de visibilidade.', 'Good operations need visibility.'),
      t(locale, 'Recuperação precisa de processo.', 'Recovery needs a process.'),
      t(locale, 'Prova precisa de retenção correta.', 'Evidence needs proper retention.'),
    ],
    asideTitle: t(locale, 'Se a equipa consegue explicar o fluxo com clareza, já está no caminho certo.', 'If the team can explain the flow clearly, it is already on the right path.'),
  });

  const sections = [
    renderCardsSection({
      id: 'capabilities',
      eyebrow: t(locale, 'Capacidades', 'Capabilities'),
      title: t(locale, 'O que a operação precisa ter pronto', 'What operations need ready'),
      cards: [
        { title: t(locale, 'Monitorização', 'Monitoring'), body: t(locale, 'Sinaliza estado, falhas e atrasos em tempo útil.', 'Highlights state, failures, and delays in time.') },
        { title: t(locale, 'Exportação de prova', 'Evidence export'), body: t(locale, 'Permite recuperar evidência para auditoria e suporte.', 'Allows evidence to be exported for audit and support.') },
        { title: t(locale, 'Acesso por parceiro', 'Partner access'), body: t(locale, 'Mantém separação entre parceiros e escopos.', 'Keeps partners and scopes separated.') },
        { title: t(locale, 'Resposta a incidentes', 'Incident response'), body: t(locale, 'Define quem faz o quê quando algo corre mal.', 'Defines who does what when something goes wrong.') },
      ],
    }),
    renderTableSection({
      id: 'dependencies',
      eyebrow: t(locale, 'Dependências', 'Dependencies'),
      title: t(locale, 'Dependências de runtime mais comuns', 'Most common runtime dependencies'),
      headers: [t(locale, 'Área', 'Area'), t(locale, 'O que observar', 'What to watch')],
      rows: [
        [t(locale, 'Webhooks', 'Webhooks'), t(locale, 'Assinaturas, repetição e entrega.', 'Signatures, retries, and delivery.')],
        [t(locale, 'Reconciliation', 'Reconciliation'), t(locale, 'Diferenças entre estado e eventos.', 'Differences between state and events.')],
        [t(locale, 'Audit export', 'Audit export'), t(locale, 'Retenção e formato do registo.', 'Retention and record format.')],
        [t(locale, 'Partner isolation', 'Partner isolation'), t(locale, 'Escopo, credenciais e visibilidade.', 'Scope, credentials, and visibility.')],
      ],
    }),
    renderCopySection({
      locale,
      id: 'failure',
      eyebrow: t(locale, 'Falhas', 'Failures'),
      title: t(locale, 'Falhas que a equipa deve saber tratar', 'Failures the team should know how to handle'),
      paragraphs: [
        t(locale, 'Uma confirmação atrasada, uma instrução sem resposta ou um evento duplicado não devem quebrar a operação.', 'A delayed confirmation, an unanswered instruction, or a duplicate event should not break the operation.'),
        t(locale, 'A prontidão existe para que a equipa continue a operar com clareza mesmo quando surgem exceções.', 'Readiness exists so the team can keep operating clearly even when exceptions appear.'),
      ],
    }),
    renderListSection({
      id: 'boundary',
      eyebrow: t(locale, 'Limite', 'Boundary'),
      title: t(locale, 'A fronteira financeira continua a ser do executor', 'The financial boundary remains with the executor'),
      items: [
        t(locale, 'A Arkhe ajuda a equipa a operar, não a movimentar fundos.', 'Arkhe helps the team operate, not move funds.'),
        t(locale, 'O executor financeiro continua responsável pela liquidação e pelo evento final.', 'The financial executor remains responsible for settlement and the final event.'),
        t(locale, 'O desenho operacional precisa deixar isso claro para suporte, compliance e tecnologia.', 'The operational design must make that clear to support, compliance, and engineering.'),
      ],
    }),
  ];
  return renderShell({ locale, pathName, title, description, hero, sections });
}

function buildPsp(locale) {
  const pathName = 'partners/psp-guide.html';
  const title = t(locale, 'Guia para PSPs | Arkhe Core', 'PSP guide | Arkhe Core');
  const description = t(
    locale,
    'Guia para PSPs que querem oferecer pagamento protegido sem custódia de fundos.',
    'Guide for PSPs that want to offer protected payments without fund custody.',
  );
  const hero = renderHero({
    locale,
    title: t(locale, 'Guia para PSPs', 'PSP guide'),
    lede: t(
      locale,
      'Para PSPs, a Arkhe funciona como uma camada de orquestração sobre o vosso movimento financeiro autorizado.',
      'For PSPs, Arkhe works as an orchestration layer on top of your authorized financial movement.',
    ),
    ctas: [
      { label: t(locale, 'Modelo não-custodial', 'Non-custodial model'), href: pageUrl(locale, 'product/non-custodial-model.html'), primary: true },
      { label: currentLabel(locale, 'apiReference'), href: '/api/v1/reference', external: true },
    ],
    facts: [
      t(locale, 'A PSP continua responsável pelo dinheiro.', 'The PSP remains responsible for the money.'),
      t(locale, 'Arkhe fica com estado e prova.', 'Arkhe keeps state and evidence.'),
      t(locale, 'O modelo é fácil de explicar a compliance.', 'The model is easy to explain to compliance.'),
    ],
    asideTitle: t(locale, 'A proposta é simples: vender confiança sem expandir o perímetro regulado além do necessário.', 'The proposition is simple: sell trust without expanding the regulated perimeter more than necessary.'),
  });

  const sections = [
    renderCopySection({
      locale,
      id: 'why-care',
      eyebrow: t(locale, 'Porque interessa', 'Why it matters'),
      title: t(locale, 'Porque um PSP pode querer isto', 'Why a PSP might want this'),
      paragraphs: [
        t(locale, 'Porque o PSP passa a oferecer um fluxo protegido que resolve confiança para a plataforma e para o cliente final.', 'Because the PSP can offer a protected flow that solves trust for the platform and the end customer.'),
        t(locale, 'Isso cria diferenciação sem exigir que o PSP vire custodiante do próprio produto.', 'That creates differentiation without forcing the PSP to become the product custodian.'),
      ],
    }),
    renderCardsSection({
      id: 'fits',
      eyebrow: t(locale, 'Ajuste', 'Fit'),
      title: t(locale, 'Onde a Arkhe encaixa bem', 'Where Arkhe fits well'),
      cards: [
        { title: t(locale, 'Onboarding de parceiros', 'Partner onboarding'), body: t(locale, 'Quando a plataforma quer um caminho claro para integração.', 'When the platform wants a clear integration path.') },
        { title: t(locale, 'Fluxos condicionais', 'Conditional flows'), body: t(locale, 'Quando a liberação depende de entrega ou validação.', 'When release depends on delivery or validation.') },
        { title: t(locale, 'Operação auditável', 'Auditable operations'), body: t(locale, 'Quando reconciliação e prova precisam ser claras.', 'When reconciliation and evidence must stay clear.') },
      ],
    }),
    renderListSection({
      id: 'replace',
      eyebrow: t(locale, 'Não substitui', 'Does not replace'),
      title: t(locale, 'O que o PSP continua a fazer', 'What the PSP still does'),
      items: [
        t(locale, 'Continua a executar a movimentação financeira autorizada.', 'It still executes the authorized financial movement.'),
        t(locale, 'Continua a devolver confirmação e eventos para a Arkhe.', 'It still returns confirmations and events to Arkhe.'),
        t(locale, 'Continua a responder pela operação regulada.', 'It remains responsible for the regulated operation.'),
      ],
      note: t(locale, 'Arkhe coordena o workflow. O PSP movimenta o dinheiro.', 'Arkhe coordinates the workflow. The PSP moves the money.'),
    }),
    renderStepsSection({
      id: 'integration-path',
      eyebrow: t(locale, 'Integração', 'Integration'),
      title: t(locale, 'Caminho de integração sugerido', 'Suggested integration path'),
      steps: [
        { title: t(locale, 'Ler o modelo', 'Read the model'), body: t(locale, 'Alinhar produto, compliance e operação.', 'Align product, compliance, and operations.') },
        { title: t(locale, 'Mapear eventos', 'Map events'), body: t(locale, 'Definir como chegam confirmações e resultados.', 'Define how confirmations and outcomes arrive.') },
        { title: t(locale, 'Validar reconciliação', 'Validate reconciliation'), body: t(locale, 'Garantir que o estado final bate com os eventos.', 'Ensure final state matches the events.') },
      ],
    }),
  ];
  return renderShell({ locale, pathName, title, description, hero, sections });
}

function buildMarketplace(locale) {
  const pathName = 'partners/marketplace-guide.html';
  const title = t(locale, 'Guia para marketplaces | Arkhe Core', 'Marketplace guide | Arkhe Core');
  const description = t(
    locale,
    'Guia para marketplaces que querem reduzir risco entre comprador, vendedor e plataforma.',
    'Guide for marketplaces that want to reduce risk between buyer, seller, and platform.',
  );
  const hero = renderHero({
    locale,
    title: t(locale, 'Guia para marketplaces', 'Marketplace guide'),
    lede: t(
      locale,
      'A Arkhe ajuda marketplaces a oferecer pagamento protegido sem assumir o papel de banco ou custódia.',
      'Arkhe helps marketplaces offer protected payments without taking on the role of bank or custodian.',
    ),
    ctas: [
      { label: t(locale, 'O problema', 'The problem'), href: pageUrl(locale, 'product/why-escrow.html'), primary: true },
      { label: currentLabel(locale, 'apiReference'), href: '/api/v1/reference', external: true },
    ],
    facts: [
      t(locale, 'Menos hesitação no checkout.', 'Less hesitation at checkout.'),
      t(locale, 'Mais confiança entre partes desconhecidas.', 'More trust between unfamiliar parties.'),
      t(locale, 'Mais controlo da operação.', 'More operational control.'),
    ],
    asideTitle: t(locale, 'O marketplace continua a ser a plataforma comercial, não o executor financeiro.', 'The marketplace remains the commercial platform, not the financial executor.'),
  });

  const sections = [
    renderCopySection({
      locale,
      id: 'why-care',
      eyebrow: t(locale, 'Porque interessa', 'Why it matters'),
      title: t(locale, 'Porque marketplaces precisam disto', 'Why marketplaces need this'),
      paragraphs: [
        t(locale, 'Porque comprador e vendedor raramente partilham o mesmo nível de confiança no primeiro contacto.', 'Because buyer and seller rarely share the same level of trust on first contact.'),
        t(locale, 'Um fluxo protegido ajuda a plataforma a reduzir disputa, hesitação e intervenção manual.', 'A protected flow helps the platform reduce disputes, hesitation, and manual intervention.'),
      ],
    }),
    renderCardsSection({
      id: 'how-helps',
      eyebrow: t(locale, 'Como ajuda', 'How it helps'),
      title: t(locale, 'O que a Arkhe entrega ao marketplace', 'What Arkhe gives the marketplace'),
      cards: [
        { title: t(locale, 'Confiança no checkout', 'Checkout trust'), body: t(locale, 'A compra fica condicionada de forma explícita.', 'The purchase becomes explicitly conditional.') },
        { title: t(locale, 'Menos risco operacional', 'Less operational risk'), body: t(locale, 'A plataforma não precisa gerir dinheiro do cliente.', 'The platform does not need to manage customer money.') },
        { title: t(locale, 'Mais prova', 'More evidence'), body: t(locale, 'Cada passo fica registado e auditável.', 'Each step becomes recorded and auditable.') },
      ],
    }),
    renderStepsSection({
      id: 'example-flow',
      eyebrow: t(locale, 'Exemplo', 'Example'),
      title: t(locale, 'Fluxo básico para marketplace', 'Basic marketplace flow'),
      steps: [
        { title: t(locale, 'Marketplace cria o fluxo', 'Marketplace creates the flow'), body: t(locale, 'A compra entra no estado protegido.', 'The purchase enters a protected state.') },
        { title: t(locale, 'Comprador paga fora da Arkhe', 'Buyer pays outside Arkhe'), body: t(locale, 'O executor financeiro confirma a entrada.', 'The financial executor confirms the entry.') },
        { title: t(locale, 'Seller despacha', 'Seller ships'), body: t(locale, 'A condição de entrega fica clara.', 'The delivery condition is clear.') },
        { title: t(locale, 'Liberação acontece com prova', 'Release happens with proof'), body: t(locale, 'A Arkhe emite a instrução e o executor fecha o ciclo.', 'Arkhe emits the instruction and the executor closes the loop.') },
      ],
    }),
    renderListSection({
      id: 'boundary',
      eyebrow: t(locale, 'Limite', 'Boundary'),
      title: t(locale, 'O marketplace não precisa virar banco', 'The marketplace does not need to become a bank'),
      items: [
        t(locale, 'A Arkhe não guarda fundos do marketplace.', 'Arkhe does not store marketplace funds.'),
        t(locale, 'A Arkhe não opera wallet do cliente.', 'Arkhe does not operate a customer wallet.'),
        t(locale, 'O executor financeiro mantém a responsabilidade pela movimentação.', 'The financial executor keeps responsibility for movement.'),
      ],
    }),
  ];
  return renderShell({ locale, pathName, title, description, hero, sections });
}

const outputs = [
  ['index.html', renderHome],
  ['product/why-escrow.html', buildWhyPage],
  ['product/non-custodial-model.html', buildModelPage],
  ['integration/overview.html', buildIntegrationOverview],
  ['integration/escrow-lifecycle.html', buildLifecycle],
  ['integration/webhooks.html', buildWebhooks],
  ['integration/reconciliation.html', buildReconciliation],
  ['operations/readiness.html', buildReadiness],
  ['partners/psp-guide.html', buildPsp],
  ['partners/marketplace-guide.html', buildMarketplace],
];

function writePage(locale, pathName, html) {
  const outputPath = join(DOCS_ROOT, locale === 'pt' ? pathName : join('en', pathName));
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, html, 'utf8');
}

for (const [pathName, builder] of outputs) {
  for (const locale of ['pt', 'en']) {
    writePage(locale, pathName, builder(locale));
  }
}
