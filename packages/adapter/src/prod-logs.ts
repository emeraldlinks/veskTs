import type { VeskLogsConfig } from '@vesk/adapter/src/types';

export interface ProdLogSettings {
  log: boolean;
  warn: boolean;
  error: boolean;
  info: boolean;
  debug: boolean;
  requests: boolean;
}

export interface ProdLogSink {
  log: (...args: unknown[]) => void;
  error: (...args: unknown[]) => void;
}

export interface ProdLogger {
  info: (...args: unknown[]) => void;
  warn: (...args: unknown[]) => void;
  error: (...args: unknown[]) => void;
  request: (method: string, pathname: string, status: number, ms: number) => void;
}

const DEFAULT_PROD_LOG_SETTINGS: ProdLogSettings = {
  log: true,
  warn: true,
  error: true,
  info: true,
  debug: true,
  requests: true,
};

const ALL_PROD_LOG_SETTINGS: ProdLogSettings = {
  log: true,
  warn: true,
  error: true,
  info: true,
  debug: true,
  requests: true,
};

const NO_PROD_LOG_SETTINGS: ProdLogSettings = {
  log: false,
  warn: false,
  error: false,
  info: false,
  debug: false,
  requests: false,
};

function normalizeProdLogs(value: boolean | VeskLogsConfig | undefined): ProdLogSettings {
  if (value === false) return { ...NO_PROD_LOG_SETTINGS };
  if (value === true) return { ...ALL_PROD_LOG_SETTINGS };
  if (value && typeof value === 'object') return { ...DEFAULT_PROD_LOG_SETTINGS, ...value };
  return { ...DEFAULT_PROD_LOG_SETTINGS };
}

export function resolveProdLogSettings(
  config: boolean | VeskLogsConfig | undefined,
  override?: boolean | VeskLogsConfig,
): ProdLogSettings {
  return normalizeProdLogs(override === undefined ? config : override);
}

export function formatProdRequestLog(method: string, pathname: string, status: number, ms: number): string {
  return `vesk: ${method} ${pathname} ${status} ${ms}ms`;
}

export function createProdLogger(settings: ProdLogSettings, sink: ProdLogSink = console): ProdLogger {
  return {
    info(...args) {
      if (settings.info) sink.error('vesk:', ...args);
    },
    warn(...args) {
      if (settings.warn) sink.error('vesk warn:', ...args);
    },
    error(...args) {
      if (settings.error) sink.error('vesk error:', ...args);
    },
    request(method, pathname, status, ms) {
      if (settings.requests) sink.log(formatProdRequestLog(method, pathname, status, ms));
    },
  };
}
