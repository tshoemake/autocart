import pinoPkg from 'pino';
import type { LoggingConfig } from '../config/schema.js';

// Handle both ESM and CJS default exports
const pino = (pinoPkg as any).default || pinoPkg;

export type Logger = ReturnType<typeof pino>;

interface TransportTarget {
  target: string;
  level: string;
  options: Record<string, unknown>;
}

export function createLogger(config: LoggingConfig): Logger {
  const targets: TransportTarget[] = [
    {
      target: 'pino-pretty',
      level: config.level,
      options: {
        colorize: true,
        translateTime: 'SYS:standard',
        ignore: 'pid,hostname',
      },
    },
  ];

  // Add file transport if configured
  if (config.file) {
    targets.push({
      target: 'pino/file',
      level: config.level,
      options: {
        destination: config.file,
        mkdir: true,
      },
    });
  }

  const transport = pino.transport({
    targets,
  });

  return pino(
    {
      level: config.level,
    },
    transport
  );
}

// Default logger for when config is not yet loaded
export const defaultLogger: Logger = pino({
  level: 'info',
  transport: {
    target: 'pino-pretty',
    options: {
      colorize: true,
      translateTime: 'SYS:standard',
      ignore: 'pid,hostname',
    },
  },
});
