import { chromium } from '@playwright/test';

// Restricted macOS runners cannot register Chromium's interprocess Mach service.
export const restrictedMac = process.platform === 'darwin' && process.env.CODEX_SANDBOX === 'seatbelt';
const processArgs = restrictedMac ? ['--single-process', '--in-process-gpu'] : [];
// The game follows the browser language on a first visit, and Chromium takes that from
// the host locale. Suites that expect English get English on any runner. A context
// `locale` still overrides this, as in the localization suite and the budget check.
export const launchOptions = {
  args: ['--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader', '--lang=en-US', ...processArgs],
};

if (import.meta.main) {
  try {
    const browser = await chromium.launch(launchOptions);
    await browser.close();
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes("Executable doesn't exist")) throw error;
    console.error('Chromium headless shell is missing. Run npx playwright install --only-shell chromium');
    process.exitCode = 1;
  }
}
