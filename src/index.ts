#!/usr/bin/env node

import { Command } from 'commander';
import { loadConfig, getDefaultConfig } from './config/index.js';
import { AutoCartApp } from './app.js';
import { defaultLogger } from './utils/logger.js';

const program = new Command();

program
  .name('autocart')
  .description('Shopify store auto-cart and notification tool')
  .version('1.0.0');

program
  .command('start')
  .description('Start monitoring for product availability')
  .option('-c, --config <path>', 'Path to config file', './config/config.json')
  .option('-i, --interval <ms>', 'Override polling interval (ms)')
  .option('-v, --verbose', 'Enable verbose/debug logging')
  .action(async (options) => {
    try {
      // Load configuration
      let config;
      try {
        config = await loadConfig(options.config);
      } catch (error) {
        defaultLogger.error(`Failed to load config: ${(error as Error).message}`);
        defaultLogger.info('Run "autocart init" to create a default config file');
        process.exit(1);
      }

      // Override settings from CLI
      if (options.interval) {
        config.monitor.pollingIntervalMs = parseInt(options.interval, 10);
      }
      if (options.verbose) {
        config.logging.level = 'debug';
      }

      // Create and start app
      const app = new AutoCartApp(config);
      await app.initialize();
      await app.start();
    } catch (error) {
      defaultLogger.error('Failed to start:', error);
      process.exit(1);
    }
  });

program
  .command('init')
  .description('Create a default configuration file')
  .option('-o, --output <path>', 'Output path for config file', './config/config.json')
  .action(async (options) => {
    const { writeFile, mkdir } = await import('fs/promises');
    const { dirname } = await import('path');

    try {
      const config = getDefaultConfig();

      // Add example targets
      config.targets = [
        {
          keywords: ['hoodie'],
          colorPriority: ['Black', 'Navy'],
          sizePriority: ['M', 'S', 'L'],
          quantity: 1,
          enabled: false, // Disabled by default
          addOnce: true,
        },
      ];

      // Ensure directory exists
      await mkdir(dirname(options.output), { recursive: true });

      // Write config file
      await writeFile(
        options.output,
        JSON.stringify(config, null, 2),
        'utf-8'
      );

      defaultLogger.info(`Config file created: ${options.output}`);
      defaultLogger.info('Edit the file to add your watch targets and enable them.');
    } catch (error) {
      defaultLogger.error('Failed to create config:', error);
      process.exit(1);
    }
  });

program
  .command('list')
  .description('List all available products from the store')
  .option('-c, --config <path>', 'Path to config file', './config/config.json')
  .option('--available', 'Only show products with available variants')
  .option('--json', 'Output as JSON')
  .action(async (options) => {
    try {
      const config = await loadConfig(options.config);
      const app = new AutoCartApp(config);
      await app.initialize();

      const monitor = app.getMonitor();

      // Do a single poll to get products
      await (monitor as any).poll(true);
      const snapshot = monitor.getSnapshot();

      if (!snapshot) {
        defaultLogger.error('Failed to fetch products');
        process.exit(1);
      }

      const products = Array.from(snapshot.products.values());

      if (options.json) {
        const output = products.map((p) => ({
          id: p.id,
          handle: p.handle,
          title: p.title,
          variants: Array.from(p.variants.values()).map((v) => ({
            id: v.id,
            option1: v.option1,
            option2: v.option2,
            available: v.available,
            price: v.price,
          })),
        }));
        console.log(JSON.stringify(output, null, 2));
      } else {
        for (const product of products) {
          const variants = Array.from(product.variants.values());
          const availableCount = variants.filter((v) => v.available).length;

          if (options.available && availableCount === 0) {
            continue;
          }

          console.log(`\n${product.title}`);
          console.log(`  Handle: ${product.handle}`);
          console.log(`  ID: ${product.id}`);
          console.log(`  Variants: ${availableCount}/${variants.length} available`);

          for (const variant of variants) {
            if (options.available && !variant.available) {
              continue;
            }
            const status = variant.available ? '✓' : '✗';
            const desc = [variant.option1, variant.option2, variant.option3]
              .filter(Boolean)
              .join(' / ');
            console.log(`    ${status} ${desc} - $${variant.price}`);
          }
        }
      }

      process.exit(0);
    } catch (error) {
      defaultLogger.error('Failed to list products:', error);
      process.exit(1);
    }
  });

program
  .command('cart')
  .description('Show current cart contents')
  .option('-c, --config <path>', 'Path to config file', './config/config.json')
  .action(async (options) => {
    try {
      const config = await loadConfig(options.config);
      const app = new AutoCartApp(config);
      await app.initialize();

      const cart = await app.getCart();

      if (cart.item_count === 0) {
        console.log('Cart is empty');
      } else {
        console.log(`Cart (${cart.item_count} items):\n`);
        for (const item of cart.items) {
          console.log(`  ${item.product_title}`);
          console.log(`    ${item.variant_title || 'Default'}`);
          console.log(`    Qty: ${item.quantity} - $${(item.final_line_price / 100).toFixed(2)}`);
        }
        console.log(`\nTotal: $${(cart.total_price / 100).toFixed(2)}`);
      }

      process.exit(0);
    } catch (error) {
      defaultLogger.error('Failed to get cart:', error);
      process.exit(1);
    }
  });

program
  .command('validate')
  .description('Validate configuration file')
  .option('-c, --config <path>', 'Path to config file', './config/config.json')
  .action(async (options) => {
    try {
      const config = await loadConfig(options.config);

      console.log('Configuration is valid!\n');
      console.log(`Store: ${config.store.baseUrl}`);
      console.log(`Polling interval: ${config.monitor.pollingIntervalMs}ms`);
      console.log(`Targets: ${config.targets.length} configured`);
      console.log(`  Enabled: ${config.targets.filter((t) => t.enabled).length}`);
      console.log(`Size priority: ${config.sizePriority.join(', ')}`);

      process.exit(0);
    } catch (error) {
      defaultLogger.error('Configuration validation failed:', error);
      process.exit(1);
    }
  });

program.parse();
