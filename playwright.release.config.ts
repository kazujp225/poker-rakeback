import { defineConfig, devices } from '@playwright/test'
import base from './playwright.config'

// Run each project separately via e2e:release so each receives a fresh isolated DB.
export default defineConfig({
  ...base,
  testMatch: /(?:zoom-navigation|content-language-switch|design-selector-hydration|member-promotion-layout|admin-user-recovery|default-header-layout|shop-staff-lifecycle|session-start-recovery|country-archival|session-approval-scope|master-operations-recovery|master-create-recovery|exchange-rate-recovery|exchange-rate-switch|hero-title-layout|login-sync-navigation|header-theme-contrast|language-loading|admin-header-layout|admin-table-layout|points-read-failures|points-summary|home-stats-layout|toast-navigation|active-session-failures|session-close|shop-session-detail|theme-menu-viewport|shop-history-filters|billing-period|point-balance-limit|session-read-failures|session-revocation|favorite-integrity|form-input-visibility|table-integrity|kyc-release|release-readiness|journey-[abc]-(?:player|shop|admin)|point-payment|admin-promo-filter-race)\.spec\.ts/,
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 950 } } },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'] } },
    { name: 'mobile-webkit', use: { ...devices['iPhone 15'] } },
  ],
})
