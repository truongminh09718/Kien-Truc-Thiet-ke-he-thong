#!/usr/bin/env node
/**
 * Master E2E Test Runner - Mucardi FastCar Vietnam
 * Coordinates 4-tier E2E testing with syntax checks, server probing, and pass/fail reporting.
 *
 * Usage:
 *   node e2e_tests/run_tests.js                 # Run all 4 tiers (with server probe)
 *   node e2e_tests/run_tests.js --syntax-check  # Validate all test suites without network
 *   node e2e_tests/run_tests.js --tier 1        # Run specific tier
 */

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const { BASE_URL, checkServer } = require('./utils');

// ANSI Color Helpers
const colors = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
  white: '\x1b[37m'
};

const TIERS = [
  {
    name: 'Tier 1: Feature Coverage (FR01 - FR11)',
    file: 'tier1_features.test.js',
    minExpected: 21
  },
  {
    name: 'Tier 2: Boundary & Corner Cases',
    file: 'tier2_boundaries.test.js',
    minExpected: 16
  },
  {
    name: 'Tier 3: Cross-Feature Integration Workflows',
    file: 'tier3_integration.test.js',
    minExpected: 7
  },
  {
    name: 'Tier 4: Real-World Application Scenarios',
    file: 'tier4_scenarios.test.js',
    minExpected: 2
  }
];

const UTILS_FILES = ['utils.js', 'run_tests.js'];

/**
 * Validate syntax and count tests declared in a test file
 */
function inspectFile(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  // 1. Syntax check via Node VM compile
  try {
    new vm.Script(content, { filename: path.basename(filePath) });
  } catch (err) {
    return { ok: false, error: err.message, testCount: 0 };
  }

  // 2. Count test() declarations
  const matches = content.match(/test\s*\(\s*['"`](.*?)['"`]/g) || [];
  return { ok: true, error: null, testCount: matches.length };
}

/**
 * Run comprehensive syntax & structure check across all files
 */
function runSyntaxCheck() {
  console.log(`\n${colors.bold}${colors.cyan}========================================================================${colors.reset}`);
  console.log(`${colors.bold}${colors.cyan} FASTCAR E2E TEST SUITE: SYNTAX & STRUCTURE VERIFICATION ${colors.reset}`);
  console.log(`${colors.bold}${colors.cyan}========================================================================${colors.reset}\n`);

  let allOk = true;
  let totalTests = 0;

  // Check utility files
  console.log(`${colors.bold}Core Infrastructure:${colors.reset}`);
  for (const uFile of UTILS_FILES) {
    const fullPath = path.join(__dirname, uFile);
    if (!fs.existsSync(fullPath)) {
      console.log(`  ${colors.red}✖ [MISSING]${colors.reset} ${uFile}`);
      allOk = false;
      continue;
    }
    const res = inspectFile(fullPath);
    if (res.ok) {
      console.log(`  ${colors.green}✔ [PASS]${colors.reset} ${uFile.padEnd(25)} (Syntax OK)`);
    } else {
      console.log(`  ${colors.red}✖ [FAIL]${colors.reset} ${uFile.padEnd(25)} Error: ${res.error}`);
      allOk = false;
    }
  }

  console.log(`\n${colors.bold}Test Tiers (Opaque-box Verification):${colors.reset}`);
  for (const tier of TIERS) {
    const fullPath = path.join(__dirname, tier.file);
    if (!fs.existsSync(fullPath)) {
      console.log(`  ${colors.red}✖ [MISSING]${colors.reset} ${tier.file}`);
      allOk = false;
      continue;
    }

    const res = inspectFile(fullPath);
    if (res.ok) {
      totalTests += res.testCount;
      const passTag = res.testCount >= tier.minExpected
        ? `${colors.green}✔ [PASS]${colors.reset}`
        : `${colors.yellow}⚠ [WARN]${colors.reset}`;
      console.log(`  ${passTag} ${tier.file.padEnd(28)} ${colors.cyan}${res.testCount} tests${colors.reset} (min: ${tier.minExpected}) - ${colors.dim}${tier.name}${colors.reset}`);
    } else {
      console.log(`  ${colors.red}✖ [FAIL]${colors.reset} ${tier.file.padEnd(28)} Syntax Error: ${res.error}`);
      allOk = false;
    }
  }

  console.log(`\n${colors.cyan}------------------------------------------------------------------------${colors.reset}`);
  console.log(`Total Automated Tests Registered: ${colors.bold}${totalTests}${colors.reset} (Requirement Threshold: >= 46)`);
  console.log(`All Modules Syntactically Valid:   ${allOk ? colors.green + 'YES (100% PASS)' : colors.red + 'NO (ERRORS DETECTED)'}${colors.reset}`);
  console.log(`${colors.cyan}------------------------------------------------------------------------${colors.reset}\n`);

  return allOk;
}

/**
 * Execute a specific test file with node --test
 */
function executeTier(tier) {
  const filePath = path.join(__dirname, tier.file);
  console.log(`\n${colors.bold}${colors.blue}▶ Executing ${tier.name}...${colors.reset}`);
  console.log(`${colors.dim}  File: e2e_tests/${tier.file}${colors.reset}\n`);

  const startTime = Date.now();
  const proc = spawnSync(process.execPath, ['--test', filePath], {
    env: { ...process.env, BASE_URL },
    encoding: 'utf8',
    stdio: 'pipe'
  });
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);

  const stdout = proc.stdout || '';
  const stderr = proc.stderr || '';

  // Print output
  if (stdout) process.stdout.write(stdout);
  if (stderr) process.stderr.write(stderr);

  const passed = proc.status === 0;

  // Count passes from node:test TAP output
  const tapPassMatch = stdout.match(/ℹ pass (\d+)/);
  const tapFailMatch = stdout.match(/ℹ fail (\d+)/);
  let passCount = 0;
  let failCount = 0;

  if (tapPassMatch) {
    passCount = parseInt(tapPassMatch[1], 10);
  } else {
    const passMatches = stdout.match(/^\s*✔ /gm) || [];
    passCount = passMatches.length;
  }

  if (tapFailMatch) {
    failCount = parseInt(tapFailMatch[1], 10);
  } else {
    const failMatches = stdout.match(/^\s*✖ /gm) || [];
    failCount = failMatches.length;
  }

  if (passed) {
    console.log(`\n${colors.green}✔ ${tier.name} PASSED${colors.reset} (${passCount} tests passed, ${elapsed}s)`);
  } else {
    console.log(`\n${colors.red}✖ ${tier.name} FAILED${colors.reset} (Exit code: ${proc.status}, ${failCount} failed, ${elapsed}s)`);
  }

  return {
    tier: tier.name,
    file: tier.file,
    passed,
    passCount,
    failCount,
    durationSec: elapsed
  };
}

/**
 * Main execution controller
 */
async function main() {
  const args = process.argv.slice(2);

  // Handle --help / -h
  if (args.includes('--help') || args.includes('-h')) {
    console.log(`
${colors.bold}${colors.cyan}FastCar Master E2E Test Runner${colors.reset}

${colors.bold}Usage:${colors.reset}
  node e2e_tests/run_tests.js [options]

${colors.bold}Options:${colors.reset}
  -h, --help            Show CLI usage and options
  -s, --syntax-check    Validate all test suites without running network tests
  --tier <1-4>          Run a specific test tier (1 to 4)
                        1: Tier 1: Feature Coverage (FR01 - FR11)
                        2: Tier 2: Boundary & Corner Cases
                        3: Tier 3: Cross-Feature Integration Workflows
                        4: Tier 4: Real-World Application Scenarios

${colors.bold}Examples:${colors.reset}
  node e2e_tests/run_tests.js                 # Run all 4 tiers against live server
  node e2e_tests/run_tests.js --syntax-check  # Validate test code syntax & structure
  node e2e_tests/run_tests.js --tier 1        # Execute only Tier 1
`);
    process.exit(0);
  }

  const isSyntaxCheckOnly = args.includes('--syntax-check') || args.includes('-s');

  // Handle explicit --syntax-check
  if (isSyntaxCheckOnly) {
    const ok = runSyntaxCheck();
    process.exit(ok ? 0 : 1);
  }

  // Validate and parse target tier override (e.g., --tier 1)
  const tierIndexArg = args.indexOf('--tier');
  let selectedTiers = TIERS;
  if (tierIndexArg !== -1) {
    const rawVal = args[tierIndexArg + 1];
    const tierNum = parseInt(rawVal, 10);
    if (!rawVal || isNaN(tierNum) || tierNum < 1 || tierNum > TIERS.length || String(tierNum) !== rawVal.trim()) {
      console.error(`${colors.red}Error: Invalid tier. Valid options: 1 to 4${colors.reset}`);
      process.exit(1);
    }
    selectedTiers = [TIERS[tierNum - 1]];
  }

  // Probe server availability
  console.log(`${colors.dim}Probing FastCar backend server at ${BASE_URL}...${colors.reset}`);
  const serverOnline = await checkServer(BASE_URL, 2000);

  if (!serverOnline) {
    console.log(`\n${colors.yellow}╔══════════════════════════════════════════════════════════════════════╗${colors.reset}`);
    console.log(`${colors.yellow}║ [NOTICE] FastCar Backend Server is OFFLINE at ${BASE_URL.padEnd(22)} ║${colors.reset}`);
    console.log(`${colors.yellow}╚══════════════════════════════════════════════════════════════════════╝${colors.reset}`);
    console.log(`\nTo execute live network HTTP assertions against the REST API:`);
    console.log(`  1. Open a new terminal in the project root:`);
    console.log(`     ${colors.cyan}$ cd backend && npm run dev${colors.reset}`);
    console.log(`     (or: ${colors.cyan}$ node server.js${colors.reset})`);
    console.log(`  2. Re-run this master test runner:`);
    console.log(`     ${colors.cyan}$ node e2e_tests/run_tests.js${colors.reset}\n`);

    console.log(`${colors.bold}Performing offline syntax, structure & contract verification instead:${colors.reset}`);
    runSyntaxCheck();

    console.log(`${colors.yellow}⚠ Server is offline. Exiting with failure status 1.${colors.reset}\n`);
    process.exit(1);
  }

  // Server is ONLINE -> Run full 4-tier test execution
  console.log(`${colors.green}✔ Server is ONLINE at ${BASE_URL}. Starting 4-Tier E2E Test Execution.${colors.reset}`);
  runSyntaxCheck();

  const results = [];
  for (const tier of selectedTiers) {
    const res = executeTier(tier);
    results.push(res);
  }

  // Final Summary Scorecard
  console.log(`\n${colors.bold}${colors.cyan}========================================================================${colors.reset}`);
  console.log(`${colors.bold}${colors.cyan} FINAL E2E TEST SUMMARY SCORECARD ${colors.reset}`);
  console.log(`${colors.bold}${colors.cyan}========================================================================${colors.reset}`);

  let overallPass = true;
  let totalPassed = 0;
  let totalFailed = 0;

  for (const r of results) {
    const statusLabel = r.passed
      ? `${colors.green}[PASSED]${colors.reset}`
      : `${colors.red}[FAILED]${colors.reset}`;
    console.log(`  ${statusLabel} ${r.tier.padEnd(45)} (${r.passCount} passed, ${r.failCount} failed, ${r.durationSec}s)`);
    if (!r.passed) overallPass = false;
    totalPassed += r.passCount;
    totalFailed += r.failCount;
  }

  console.log(`${colors.cyan}------------------------------------------------------------------------${colors.reset}`);
  console.log(`Total Passed: ${colors.green}${totalPassed}${colors.reset} | Total Failed: ${totalFailed > 0 ? colors.red : colors.white}${totalFailed}${colors.reset}`);
  console.log(`Final Outcome: ${overallPass ? colors.bold + colors.green + 'ALL TESTS PASSED (100%)' : colors.bold + colors.red + 'FAILURES DETECTED'}${colors.reset}`);
  console.log(`${colors.cyan}========================================================================${colors.reset}\n`);

  process.exit(overallPass ? 0 : 1);
}

main().catch((err) => {
  console.error(`\n${colors.red}Fatal test runner error:${colors.reset}`, err);
  process.exit(1);
});
