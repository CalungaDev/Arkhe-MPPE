-- Add SERVER_ERROR value to AuditAction enum
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'SERVER_ERROR';
