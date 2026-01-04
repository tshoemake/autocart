import { readFile } from 'fs/promises';
import { resolve } from 'path';
import { AutoCartConfigSchema, type AutoCartConfig } from './schema.js';

/**
 * Load configuration from a JSON file
 */
export async function loadConfig(configPath: string): Promise<AutoCartConfig> {
  const absolutePath = resolve(configPath);

  try {
    const fileContent = await readFile(absolutePath, 'utf-8');
    const rawConfig = JSON.parse(fileContent);
    return AutoCartConfigSchema.parse(rawConfig);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new Error(`Configuration file not found: ${absolutePath}`);
    }
    if (error instanceof SyntaxError) {
      throw new Error(`Invalid JSON in configuration file: ${error.message}`);
    }
    throw error;
  }
}

/**
 * Get default configuration
 */
export function getDefaultConfig(): AutoCartConfig {
  return AutoCartConfigSchema.parse({});
}

export * from './schema.js';
