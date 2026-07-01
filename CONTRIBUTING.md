# Contributing to Arkhe Core

## Database Migrations

Arkhe Core uses [Prisma Migrate](https://www.prisma.io/docs/orm/prisma-migrate) with PostgreSQL.

### Baseline migration (squashed init)

All initial schema changes foram consolidados numa unica **baseline**:

```
prisma/migrations/20260627120000_squashed_init/
```

Esta baseline contem o estado completo do esquema apos todos os sprints
iniciais e substitui as 22 migracoes incrementais anteriores.

### Para novas bases de dados

```bash
# Aplica a baseline + quaisquer migracoes futuras
npx prisma migrate deploy

# Ou via script
./scripts/run-migrations.sh
```

### Para bases de dados existentes (com migracoes antigas ja aplicadas)

Se a base de dados ja tinha todas as migracoes antigas aplicadas antes do
squash, marca a baseline como ja aplicada para evitar que o Prisma tente
recriar o esquema inteiro:

```bash
./scripts/baseline-existing-db.sh
```

Este script executa:

```bash
npx prisma migrate resolve --applied 20260627120000_squashed_init
```

O Prisma regista a baseline na tabela `_prisma_migrations` e considera a
base de dados como atualizada. A partir dai, `prisma migrate deploy`
continua a funcionar normalmente para migracoes futuras.

### Fluxo de trabalho com migracoes

1. **Alterar o schema** — edita `prisma/schema.prisma`
2. **Gerar migracao** — `npx prisma migrate dev --name descricao_da_alteracao`
3. **Rever o SQL gerado** — verifica `prisma/migrations/<timestamp>_<name>/migration.sql`
4. **Commit** — inclui a nova pasta de migracao
5. **Deploy** — `npx prisma migrate deploy` no ambiente alvo

### Quando voltar a fazer squash

Considera um novo squash daqui a algumas dezenas de migracoes ou quando:

- O tempo de `prisma migrate deploy` em bases novas se tornar perceptivel
- Houver migracoes redundantes (ex: criar coluna, dropar, recriar)
- O numero de ficheiros de migracao dificultar a revisao

**Procedimento de squash:**

```bash
# 1. Gerar a nova baseline a partir do schema atual
npx prisma migrate diff \
  --from-empty \
  --to-schema-datamodel prisma/schema.prisma \
  --script > /tmp/baseline.sql

# 2. Adicionar constructs PostgreSQL nao modelados pelo Prisma
#    (triggers, partial indexes, etc) ao ficheiro baseline.sql

# 3. Remover migracoes antigas e criar a nova baseline
mkdir -p prisma/migrations/$(date +%Y%m%d%H%M%S)_squashed
cp /tmp/baseline.sql prisma/migrations/$(date +%Y%m%d%H%M%S)_squashed/migration.sql

# 4. Para bases existentes, marcar a baseline como aplicada
npx prisma migrate resolve --applied <nome_da_baseline>
```

### Constructs PostgreSQL fora do schema Prisma

O Prisma nao modela certos constructs nativos do PostgreSQL. Ao fazer squash,
estes devem ser adicionados manualmente ao ficheiro `migration.sql`:

- **Triggers** — ex: triggers de immutability em `ledger_entries` e
  `transaction_logs`
- **Partial unique indexes** — ex: `payment_instructions_active_type_unique`
  (com clausula `WHERE`)

Verifica o historico de migracoes ou o ficheiro da baseline existente para
identificar estes constructs.

## Local Development Setup

Ver [README.md](./README.md) para instrucoes completas de instalacao.

Resumo rapido:

```bash
cp .env.example .env
npm install
npx prisma generate
npx prisma migrate dev --name init   # primeira vez
npm run start:dev
```

## Project Structure

```
src/            # NestJS application source
prisma/         # Schema + migrations
scripts/        # Operations and development scripts
sdk/            # TypeScript SDK for partners
demo-app/       # Demo frontend application
demo-data/      # Sample data for testing
```

## Code Style

- TypeScript strict mode
- NestJS module pattern
- Service layer for business logic
- Repository pattern for data access via Prisma

Run lint before committing:

```bash
npm run lint
```

## Testing

```bash
# Unit tests
npm run test:unit

# All tests
npm test
```
