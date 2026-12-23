import { defineConfig } from '@playwright/test';
import base from './playwright.config';

/** Screenshots of the main screens, for design review: `npm run screens`. Not part of the test run. */
export default defineConfig({ ...base, testMatch: '**/*.shots.ts' });
