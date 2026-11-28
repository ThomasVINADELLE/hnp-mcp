/**
 * Security Fixes Test Suite
 * Tests for SEC-1 (API key CLI) and SEC-2 (path traversal)
 */

import { strict as assert } from 'assert';
import { spawn } from 'child_process';
import { validateFilePath, isPathAllowed, getAllowedDirectories } from '../../dist/utils/file-validation.js';
import { readFileAsBuffer, writeBufferToFile, ensureDirectoryExists } from '../../dist/utils/file.js';
import fs from 'fs/promises';
import path from 'path';

console.log('Running Security Fixes Test Suite...\n');

// ============ SEC-1: API Key CLI Argument Tests ============

async function testApiKeyCLIRejection() {
  console.log('TEST: SEC-1 - API key CLI argument rejection');

  return new Promise((resolve, reject) => {
    const child = spawn('node', ['dist/index.js', '--api-key=test123'], {
      stdio: 'pipe',
      env: { ...process.env, HACKNPLAN_API_KEY: undefined }
    });

    let stderr = '';
    child.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    child.on('exit', (code) => {
      try {
        assert.strictEqual(code, 1, 'Should exit with code 1');
        assert.ok(stderr.includes('ERROR: API key detected'), 'Should show error message');
        assert.ok(stderr.includes('insecure'), 'Should mention security risk');
        assert.ok(stderr.includes('environment variables'), 'Should suggest env vars');
        console.log('  ✓ CLI argument correctly rejected\n');
        resolve();
      } catch (err) {
        reject(err);
      }
    });

    setTimeout(() => child.kill(), 2000);
  });
}

async function testApiKeyEnvVarAccepted() {
  console.log('TEST: SEC-1 - API key env var accepted');

  return new Promise((resolve, reject) => {
    const child = spawn('node', ['dist/index.js'], {
      stdio: 'pipe',
      env: { ...process.env, HACKNPLAN_API_KEY: 'test-key-from-env' }
    });

    let stderr = '';
    child.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    child.on('exit', (code) => {
      try {
        // Should not exit with security error
        assert.ok(!stderr.includes('API key detected in CLI arguments'), 'Should not reject env var');
        console.log('  ✓ Environment variable correctly accepted\n');
        resolve();
      } catch (err) {
        reject(err);
      }
    });

    // Server will keep running (no API key error), so kill after short time
    setTimeout(() => {
      child.kill();
      resolve();
    }, 1000);
  });
}

// ============ SEC-2: Path Traversal Tests ============

async function testPathTraversalBlocked() {
  console.log('TEST: SEC-2 - Path traversal blocked');

  const attackPaths = [
    '../../../etc/passwd',
    '../../sensitive.txt',
    '.cache/../../etc/shadow',
    'attachments/../../../etc/hosts',
  ];

  for (const attackPath of attackPaths) {
    try {
      validateFilePath(attackPath);
      throw new Error(`Path traversal not blocked: ${attackPath}`);
    } catch (err) {
      assert.ok(err.message.includes('Path traversal blocked'), `Should block: ${attackPath}`);
      console.log(`  ✓ Blocked: ${attackPath}`);
    }
  }

  console.log();
}

async function testAllowedPathsAccepted() {
  console.log('TEST: SEC-2 - Allowed paths accepted');

  const validPaths = [
    '.cache/test.json',
    '.cache/subdir/file.txt',
    'attachments/image.png',
    'attachments/docs/document.pdf',
  ];

  for (const validPath of validPaths) {
    try {
      const resolved = validateFilePath(validPath);
      assert.ok(resolved, `Should accept: ${validPath}`);
      assert.ok(path.isAbsolute(resolved), 'Should return absolute path');
      console.log(`  ✓ Accepted: ${validPath} → ${resolved}`);
    } catch (err) {
      throw new Error(`Valid path rejected: ${validPath} - ${err.message}`);
    }
  }

  console.log();
}

async function testIsPathAllowedHelper() {
  console.log('TEST: SEC-2 - isPathAllowed helper');

  assert.strictEqual(isPathAllowed('.cache/test.json'), true, 'Should return true for valid path');
  assert.strictEqual(isPathAllowed('../../../etc/passwd'), false, 'Should return false for attack path');

  console.log('  ✓ isPathAllowed works correctly\n');
}

async function testGetAllowedDirectories() {
  console.log('TEST: SEC-2 - getAllowedDirectories');

  const dirs = getAllowedDirectories();
  assert.ok(Array.isArray(dirs), 'Should return array');
  assert.ok(dirs.length >= 2, 'Should have at least .cache and attachments');
  assert.ok(dirs.some(d => d.includes('.cache')), 'Should include .cache');
  assert.ok(dirs.some(d => d.includes('attachments')), 'Should include attachments');

  console.log(`  ✓ Returns ${dirs.length} allowed directories\n`);
}

async function testFileOperationsWithValidation() {
  console.log('TEST: SEC-2 - File operations enforce validation');

  const testDir = '.cache/security-test';
  const testFile = path.join(testDir, 'test.txt');
  const testData = Buffer.from('security test data');

  try {
    // Create directory (should succeed)
    await ensureDirectoryExists(testDir);
    console.log('  ✓ ensureDirectoryExists works for valid path');

    // Write file (should succeed)
    await writeBufferToFile(testFile, testData);
    console.log('  ✓ writeBufferToFile works for valid path');

    // Read file (should succeed)
    const readData = await readFileAsBuffer(testFile);
    assert.deepStrictEqual(readData, testData, 'Data should match');
    console.log('  ✓ readFileAsBuffer works for valid path');

    // Try to write outside allowed dirs (should fail)
    try {
      await writeBufferToFile('../../../etc/attack.txt', testData);
      throw new Error('Should have blocked path traversal in write');
    } catch (err) {
      assert.ok(err.message.includes('Path traversal blocked'), 'Should block write attack');
      console.log('  ✓ writeBufferToFile blocks path traversal');
    }

    // Try to read outside allowed dirs (should fail)
    try {
      await readFileAsBuffer('../../../etc/passwd');
      throw new Error('Should have blocked path traversal in read');
    } catch (err) {
      assert.ok(err.message.includes('Path traversal blocked'), 'Should block read attack');
      console.log('  ✓ readFileAsBuffer blocks path traversal');
    }

    // Cleanup
    await fs.unlink(testFile);
    await fs.rmdir(testDir);
    console.log('  ✓ Cleanup successful\n');

  } catch (err) {
    // Ensure cleanup even on error
    try {
      await fs.unlink(testFile).catch(() => {});
      await fs.rmdir(testDir).catch(() => {});
    } catch {}
    throw err;
  }
}

// ============ Run All Tests ============

async function runTests() {
  try {
    // SEC-1 tests
    await testApiKeyCLIRejection();
    await testApiKeyEnvVarAccepted();

    // SEC-2 tests
    await testPathTraversalBlocked();
    await testAllowedPathsAccepted();
    await testIsPathAllowedHelper();
    await testGetAllowedDirectories();
    await testFileOperationsWithValidation();

    console.log('='.repeat(60));
    console.log('✅ ALL SECURITY TESTS PASSED');
    console.log('='.repeat(60));
    process.exit(0);
  } catch (err) {
    console.error('\n❌ TEST FAILED:', err.message);
    console.error(err.stack);
    process.exit(1);
  }
}

runTests();
