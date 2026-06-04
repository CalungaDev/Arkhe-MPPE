import { assertAuditExportProductionSafety } from './audit-export.module';

describe('AuditExport production safety', () => {
  it('local deve ser permitido em development', () => {
    expect(() =>
      assertAuditExportProductionSafety({
        nodeEnv: 'development',
        storageMode: 'local',
        signingMode: 'local',
      }),
    ).not.toThrow();
  });

  it('local deve ser proibido em production', () => {
    expect(() =>
      assertAuditExportProductionSafety({
        nodeEnv: 'production',
        storageMode: 'local',
        signingMode: 'local',
      }),
    ).toThrow('Audit export in production requires immutable storage and external signing provider.');
  });

  it('s3_object_lock e kms devem ser permitidos em production', () => {
    expect(() =>
      assertAuditExportProductionSafety({
        nodeEnv: 'production',
        storageMode: 's3_object_lock',
        signingMode: 'kms',
      }),
    ).not.toThrow();
  });

  it('worm-local e assinatura local devem ser permitidos somente com opt-in explicito', () => {
    expect(() =>
      assertAuditExportProductionSafety({
        nodeEnv: 'production',
        storageMode: 'worm-local',
        signingMode: 'local',
        allowLocalSigning: true,
      }),
    ).not.toThrow();
  });

  it('storage sem capacidade WORM deve ser proibido em production', () => {
    expect(() =>
      assertAuditExportProductionSafety({
        nodeEnv: 'production',
        storageMode: 'nfs',
        signingMode: 'kms',
      }),
    ).toThrow('Audit export in production requires WORM-capable storage mode.');
  });
});
