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

export interface LogicCheckResult {
  ok: boolean;
  missing: string[];
}

export interface CodeRunSummary {
  passed: number;
  total: number;
  results: TestCaseResult[];
  logicCheck?: LogicCheckResult;
}

export interface CodingRunOptions {
  functionName?: string;
  requiredLogic?: string;
}

const MAX_OUTPUT_BYTES = 64 * 1024;
const EXECUTION_TIMEOUT_MS = 3000;

function normalizeOut(val: string): string {
  return String(val || '').replace(/\r\n/g, '\n').trim();
}

function stripComments(language: 'javascript' | 'python', code: string): string {
  if (language === 'python') {
    return code.replace(/#.*$/gm, '');
  }
  return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

export function checkRequiredLogic(
  language: 'javascript' | 'python',
  code: string,
  requiredLogic?: string
): LogicCheckResult {
  if (!requiredLogic || !requiredLogic.trim()) {
    return { ok: true, missing: [] };
  }
  const clean = stripComments(language, code);
  const rules = requiredLogic
    .split(',')
    .map((r) => r.trim().toLowerCase())
    .filter(Boolean);

  const missing: string[] = [];
  for (const rule of rules) {
    let matched = false;
    if (rule === 'loop' || rule === 'loops') {
      matched =
        language === 'python'
          ? /\b(for|while)\b/.test(clean)
          : /\b(for|while|do)\b|\.(forEach|map|reduce|filter)\s*\(/.test(clean);
    } else if (rule === 'condition' || rule === 'conditional' || rule === 'if') {
      matched =
        language === 'python'
          ? /\b(if|elif)\b/.test(clean)
          : /\b(if|switch)\b|\?[^:]+:/.test(clean);
    } else if (rule === 'function' || rule === 'fn') {
      matched =
        language === 'python'
          ? /\bdef\s+[a-zA-Z_]\w*\s*\(/.test(clean)
          : /\bfunction\b|=>/.test(clean);
    } else if (rule === 'recursion' || rule === 'recursive') {
      const names: string[] = [];
      if (language === 'python') {
        const m = clean.matchAll(/\bdef\s+([a-zA-Z_]\w*)\s*\(/g);
        for (const item of m) names.push(item[1]);
      } else {
        const m1 = clean.matchAll(/\bfunction\s+([a-zA-Z_$][\w$]*)\s*\(/g);
        for (const item of m1) names.push(item[1]);
        const m2 = clean.matchAll(/\b(?:const|let|var)\s+([a-zA-Z_$][\w$]*)\s*=\s*(?:\([^)]*\)|[a-zA-Z_$][\w$]*)\s*=>/g);
        for (const item of m2) names.push(item[1]);
      }
      matched = names.some((fn) => {
        const calls = clean.match(new RegExp(`\\b${fn}\\s*\\(`, 'g'));
        return Boolean(calls && calls.length >= 2);
      });
    } else if (rule === 'array' || rule === 'list') {
      matched = /\[|\bArray\.|\blist\s*\(/.test(clean);
    } else {
      matched = clean.toLowerCase().includes(rule);
    }
    if (!matched) missing.push(rule);
  }

  return { ok: missing.length === 0, missing };
}

function wrapFunctionHarness(
  language: 'javascript' | 'python',
  code: string,
  functionName?: string
): string {
  const fn = String(functionName || '').trim();
  if (!fn || !/^[a-zA-Z_$][\w$]*$/.test(fn)) {
    return code;
  }

  if (language === 'python') {
    return `${code}

# --- HRXam Function Harness ---
import sys as _hrx_sys, json as _hrx_json
_hrx_raw = _hrx_sys.stdin.read().strip()
def _hrx_parse_arg(s):
    try:
        return _hrx_json.loads(s)
    except Exception:
        return s
if _hrx_raw == "":
    _hrx_res = ${fn}()
else:
    try:
        _hrx_parsed = _hrx_json.loads(_hrx_raw)
        if isinstance(_hrx_parsed, list):
            _hrx_res = ${fn}(*_hrx_parsed)
        else:
            _hrx_res = ${fn}(_hrx_parsed)
    except Exception:
        _hrx_parts = [_hrx_parse_arg(p) for p in _hrx_raw.split()]
        _hrx_res = ${fn}(*_hrx_parts) if len(_hrx_parts) > 1 else ${fn}(_hrx_parts[0])
if isinstance(_hrx_res, (list, dict)):
    print(_hrx_json.dumps(_hrx_res))
elif isinstance(_hrx_res, bool):
    print("true" if _hrx_res else "false")
elif _hrx_res is not None:
    print(_hrx_res)
`;
  }

  return `${code}

// --- HRXam Function Harness ---
(function () {
  const _fs = require('fs');
  const _raw = _fs.readFileSync(0, 'utf8').trim();
  const _parse = (s) => { try { return JSON.parse(s); } catch { return s; } };
  let _res;
  if (_raw === '') {
    _res = ${fn}();
  } else {
    try {
      const _parsed = JSON.parse(_raw);
      _res = Array.isArray(_parsed) ? ${fn}(..._parsed) : ${fn}(_parsed);
    } catch {
      const _parts = _raw.split(/\\s+/).map(_parse);
      _res = _parts.length > 1 ? ${fn}(..._parts) : ${fn}(_parts[0]);
    }
  }
  if (_res !== undefined && _res !== null) {
    console.log(typeof _res === 'object' ? JSON.stringify(_res) : String(_res));
  }
})();
`;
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
  testCases: CodingTestCase[],
  options: CodingRunOptions = {}
): Promise<CodeRunSummary> {
  const normLang: 'javascript' | 'python' =
    String(language || '').toLowerCase().includes('py') ? 'python' : 'javascript';

  if (!code || !code.trim()) {
    return {
      passed: 0,
      total: testCases.length,
      logicCheck: checkRequiredLogic(normLang, '', options.requiredLogic),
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

  const logicCheck = checkRequiredLogic(normLang, code, options.requiredLogic);
  const executableCode = wrapFunctionHarness(normLang, code, options.functionName);

  const results: TestCaseResult[] = [];
  for (let i = 0; i < testCases.length; i++) {
    const res = await runSingleTestCase(normLang, executableCode, testCases[i], i + 1);
    results.push(res);
  }

  const passed = results.filter((r) => r.passed).length;
  return {
    passed,
    total: testCases.length,
    results,
    logicCheck,
  };
}
