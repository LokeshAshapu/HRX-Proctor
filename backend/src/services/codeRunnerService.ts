import { spawn } from 'child_process';

export interface CodingTestCase {
  input: string;
  expectedOutput: string;
}

export interface TestCaseResult {
  index: number;
  input: string;
  expectedOutput: string;
  actualOutput: string;
  passed: boolean;
  error?: string;
  timeMs: number;
}

export interface CodeRunSummary {
  passed: number;
  total: number;
  results: TestCaseResult[];
}

const MAX_OUTPUT_BYTES = 64 * 1024;
const EXECUTION_TIMEOUT_MS = 3000;

function normalizeOut(val: string): string {
  return String(val || '').replace(/\r\n/g, '\n').trim();
}

export function runSingleTestCase(
  language: 'javascript' | 'python',
  code: string,
  testCase: CodingTestCase,
  index: number
): Promise<TestCaseResult> {
  return new Promise((resolve) => {
    const start = Date.now();
    const cmd = language === 'python' ? 'python' : 'node';
    const args = language === 'python' ? ['-c', code] : ['-e', code];

    let stdout = '';
    let stderr = '';
    let settled = false;

    const child = spawn(cmd, args, {
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { PATH: process.env.PATH || '' },
    });

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill('SIGKILL');
      } catch {}
      resolve({
        index,
        input: testCase.input,
        expectedOutput: normalizeOut(testCase.expectedOutput),
        actualOutput: normalizeOut(stdout),
        passed: false,
        error: 'Time Limit Exceeded (3s)',
        timeMs: Date.now() - start,
      });
    }, EXECUTION_TIMEOUT_MS);

    child.stdout.on('data', (chunk: Buffer) => {
      if (stdout.length < MAX_OUTPUT_BYTES) {
        stdout += chunk.toString('utf8');
      }
    });

    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < MAX_OUTPUT_BYTES) {
        stderr += chunk.toString('utf8');
      }
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        index,
        input: testCase.input,
        expectedOutput: normalizeOut(testCase.expectedOutput),
        actualOutput: '',
        passed: false,
        error: err.message || 'Execution failed',
        timeMs: Date.now() - start,
      });
    });

    child.on('close', (exitCode) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const actual = normalizeOut(stdout);
      const expected = normalizeOut(testCase.expectedOutput);
      const errText = normalizeOut(stderr);
      const passed = exitCode === 0 && actual === expected;

      resolve({
        index,
        input: testCase.input,
        expectedOutput: expected,
        actualOutput: actual,
        passed,
        error: exitCode !== 0 ? errText || `Exited with code ${exitCode}` : undefined,
        timeMs: Date.now() - start,
      });
    });

    try {
      if (testCase.input) {
        child.stdin.write(testCase.input);
      }
      child.stdin.end();
    } catch {}
  });
}

export async function runCodingTestCases(
  language: string,
  code: string,
  testCases: CodingTestCase[]
): Promise<CodeRunSummary> {
  const normLang: 'javascript' | 'python' =
    String(language || '').toLowerCase().includes('py') ? 'python' : 'javascript';

  if (!code || !code.trim()) {
    return {
      passed: 0,
      total: testCases.length,
      results: testCases.map((tc, i) => ({
        index: i + 1,
        input: tc.input,
        expectedOutput: normalizeOut(tc.expectedOutput),
        actualOutput: '',
        passed: false,
        error: 'No code submitted',
        timeMs: 0,
      })),
    };
  }

  const results: TestCaseResult[] = [];
  for (let i = 0; i < testCases.length; i++) {
    const res = await runSingleTestCase(normLang, code, testCases[i], i + 1);
    results.push(res);
  }

  const passed = results.filter((r) => r.passed).length;
  return {
    passed,
    total: testCases.length,
    results,
  };
}
