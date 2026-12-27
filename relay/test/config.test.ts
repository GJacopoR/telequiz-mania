import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const text = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
const config = JSON.parse(text.replace(/^\s*\/\/.*$/gm, ''));
const { staging, production } = config.env;

test('trial and production are two Workers, each with its own pages', () => {
  expect(Object.keys(config.env)).toEqual(['staging', 'production']);
  expect(new Set([config.name, staging.name, production.name]).size).toBe(3);
  expect(staging.assets.directory).toMatch(/\/staging$/);
  expect(production.assets.directory).toMatch(/\/production$/);
});

// Wrangler does not copy these from the top level to the environments.
test('both run the same relay', () => {
  for (const { assets, durable_objects } of [staging, production]) {
    expect(durable_objects).toEqual(config.durable_objects);
    expect({ ...assets, directory: null }).toEqual({ ...config.assets, directory: null });
  }
});

test('a deploy without an environment is not public, and nothing says whose account it is', () => {
  expect(config.workers_dev).toBe(false);
  expect([staging.workers_dev, production.workers_dev]).toEqual([true, true]);
  expect(config.preview_urls).toBe(false);
  expect(config.observability.enabled).toBe(false);
  expect(text).not.toMatch(/account_id|"routes?"|[\w-]+\.workers\.dev/);
});
