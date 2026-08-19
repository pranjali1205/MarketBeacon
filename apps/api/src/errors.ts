export type PipelineErrorCode = 'RATE_LIMITED' | 'AUTHENTICATION_ERROR' | 'NETWORK_ERROR' | 'INVALID_SYMBOL' | 'PROVIDER_ERROR' | 'DATA_VALIDATION_ERROR' | 'DATABASE_ERROR' | 'INSUFFICIENT_DATA';

export class ProviderError extends Error {
  constructor(
    message: string,
    public readonly code: PipelineErrorCode = 'PROVIDER_ERROR',
    public readonly provider: 'ALPHA_VANTAGE' | 'SEC_EDGAR' = 'ALPHA_VANTAGE',
    public readonly retryable = false
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}

export function safeError(error: unknown) {
  if (error instanceof ProviderError) return { code: error.code, provider: error.provider, retryable: error.retryable, message: error.message };
  return { code: 'PROVIDER_ERROR' as const, provider: 'INTERNAL', retryable: false, message: error instanceof Error ? error.message : 'Unknown synchronization error' };
}
