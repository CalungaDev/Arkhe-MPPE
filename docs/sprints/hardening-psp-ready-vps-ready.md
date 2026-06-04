# Sprint Board - hardening/psp-ready-vps-ready

## Colunas do board

- Backlog
- Ready
- In Progress
- Code Review
- Testing
- Done
- Blocked

## Board inicial

### Backlog

- EPIC 2 — PSP Adapter Contract
- EPIC 3 — VPS Deployment
- EPIC 4 — Operational Protection
- EPIC 5 — Audit Export
- EPIC 6 — PSP Simulator + E2E
- EPIC 7 — Observability
- EPIC 8 — PSP Due Diligence
- EPIC 9 — Load/Concurrency
- EPIC 10 — EscrowService Refactor

### Ready

- EPIC 1 — Security Fail-Closed

### In Progress

- Vazio

### Code Review

- Vazio

### Testing

- Vazio

### Done

- Branch `hardening/psp-ready-vps-ready` criada
- Board criado
- Baseline executado e salvo em `evidence/`
- Build e testes documentados

### Blocked

- Vazio

## Épicos

### EPIC 1 — Security Fail-Closed
Endurecer o core para falhar fechado em produção, bloqueando tráfego de parceiro quando as garantias de segurança não estiverem completas.

### EPIC 2 — PSP Adapter Contract
Definir e estabilizar o contrato entre o core e o primeiro PSP real, incluindo mapeamento de erros e responsabilidades do adapter.

### EPIC 3 — VPS Deployment
Fechar o caminho de deploy em VPS com configuração operacional, migrações, reverse proxy e segredos.

### EPIC 4 — Operational Protection
Proteger operações admin, reconciliação, inbox/outbox e fluxos sensíveis com auth e limites operacionais.

### EPIC 5 — Audit Export
Garantir export de auditoria assinado, verificável e pronto para storage mais rígido.

### EPIC 6 — PSP Simulator + E2E
Construir simulador de PSP e fluxo E2E controlado para validar integrações sem dependência de provider real.

### EPIC 7 — Observability
Consolidar logs, métricas e alertas para execução assistida e resposta operacional.

### EPIC 8 — PSP Due Diligence
Preparar critérios técnicos e operacionais para homologação de PSP real.

### EPIC 9 — Load/Concurrency
Validar comportamento sob concorrência, retry, ordering e pressão de workers.

### EPIC 10 — EscrowService Refactor
Reduzir o acoplamento do `EscrowService` e avançar a separação por casos de uso e responsabilidades.

## Definition of Done

- Branch criada
- Board criado
- Épicos criados
- Baseline salvo em `evidence/`
- Build e testes documentados
