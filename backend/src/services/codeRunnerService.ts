import { spawn, execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

export type SupportedLanguage = 'javascript' | 'typescript' | 'python' | 'java' | 'c' | 'cpp';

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
const EXECUTION_TIMEOUT_MS = 4000;
const COMPILE_TIMEOUT_MS = 10000;

function normalizeOut(val: string): string {
  return String(val || '').replace(/\r\n/g, '\n').trim();
}

export function normalizeLanguage(language: string): SupportedLanguage {
  const l = String(language || '').toLowerCase().trim();
  if (l === 'py' || l.includes('python')) return 'python';
  if (l === 'ts' || l.includes('typescript')) return 'typescript';
  if (l === 'java') return 'java';
  if (l === 'c++' || l === 'cpp') return 'cpp';
  if (l === 'c') return 'c';
  return 'javascript';
}

function stripComments(language: SupportedLanguage, code: string): string {
  if (language === 'python') {
    return code.replace(/#.*$/gm, '');
  }
  return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

export function checkRequiredLogic(
  language: SupportedLanguage,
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
    if (rule === 'loop' || rule === 'loops' || rule === 'for-loop' || rule === 'while-loop') {
      matched =
        language === 'python'
          ? /\b(for|while)\b/.test(clean)
          : language === 'javascript' || language === 'typescript'
            ? /\b(for|while|do)\b|\.(forEach|map|reduce|filter)\s*\(/.test(clean)
            : /\b(for|while|do)\b/.test(clean);
    } else if (rule === 'if-else' || rule === 'if/else' || rule === 'if else') {
      matched =
        language === 'python'
          ? /\bif\b[\s\S]*\b(?:elif|else)\b/.test(clean)
          : /\bif\b[\s\S]*\belse\b/.test(clean);
    } else if (rule === 'condition' || rule === 'conditional' || rule === 'if' || rule === 'branch') {
      matched =
        language === 'python'
          ? /\b(if|elif)\b/.test(clean)
          : /\b(if|switch)\b|\?[^:]+:/.test(clean);
    } else if (rule === 'modulo' || rule === 'mod' || rule === 'remainder' || rule === '%') {
      matched = /%|\bmod\b/i.test(clean);
    } else if (rule === 'ternary') {
      matched = language === 'python' ? /\bif\b.*\belse\b/.test(clean) : /\?[^:]+:/.test(clean);
    } else if (rule === 'switch') {
      matched = language === 'python' ? /\bmatch\b/.test(clean) : /\bswitch\b/.test(clean);
    } else if (rule === 'try-catch' || rule === 'exception') {
      matched = language === 'python' ? /\btry\b[\s\S]*\bexcept\b/.test(clean) : /\btry\b[\s\S]*\bcatch\b/.test(clean);
    } else if (rule === 'function' || rule === 'fn') {
      if (language === 'python') {
        matched = /\bdef\s+[a-zA-Z_]\w*\s*\(/.test(clean);
      } else if (language === 'javascript' || language === 'typescript') {
        matched = /\bfunction\b|=>/.test(clean);
      } else {
        matched = /\b[a-zA-Z_][\w<>\[\]\*&\s]+\s+[a-zA-Z_]\w*\s*\([^)]*\)\s*\{/.test(clean);
      }
    } else if (rule === 'recursion' || rule === 'recursive') {
      const names: string[] = [];
      if (language === 'python') {
        for (const item of clean.matchAll(/\bdef\s+([a-zA-Z_]\w*)\s*\(/g)) names.push(item[1]);
      } else if (language === 'javascript' || language === 'typescript') {
        for (const item of clean.matchAll(/\bfunction\s+([a-zA-Z_$][\w$]*)\s*\(/g)) names.push(item[1]);
        for (const item of clean.matchAll(/\b(?:const|let|var)\s+([a-zA-Z_$][\w$]*)\s*=\s*(?:\([^)]*\)|[a-zA-Z_$][\w$]*)\s*=>/g)) {
          names.push(item[1]);
        }
      } else {
        for (const item of clean.matchAll(/\b([a-zA-Z_]\w*)\s*\([^;{}]*\)\s*\{/g)) {
          if (!['if', 'for', 'while', 'switch', 'catch', 'main'].includes(item[1])) {
            names.push(item[1]);
          }
        }
      }
      matched = names.some((fn) => {
        const calls = clean.match(new RegExp(`\\b${fn}\\s*\\(`, 'g'));
        return Boolean(calls && calls.length >= 2);
      });
    } else if (rule === 'array' || rule === 'list') {
      matched = /\[|\b(?:Array|ArrayList|List|vector|std::vector)\b|\blist\s*\(/.test(clean);
    } else {
      const lower = clean.toLowerCase();
      const parts = rule.split(/[-_\s/]+/).filter(Boolean);
      matched = lower.includes(rule) || (parts.length > 1 && parts.every((p) => lower.includes(p)));
    }
    if (!matched) missing.push(rule);
  }

  return { ok: missing.length === 0, missing };
}

function wrapFunctionHarness(
  language: SupportedLanguage,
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

  if (language === 'javascript' || language === 'typescript') {
    return `${code}

// --- HRXam Function Harness ---
(function () {
  const _fs = require('fs');
  const _raw = _fs.readFileSync(0, 'utf8').trim();
  const _parse = (s: string) => { try { return JSON.parse(s); } catch { return s; } };
  let _res: any;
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
`.replace(language === 'javascript' ? ': string' : '__noop__', '')
     .replace(language === 'javascript' ? ': any' : '__noop__', '');
  }

  return code;
}

function runCommandWithStdin(
  cmd: string,
  args: string[],
  testCase: CodingTestCase,
  index: number,
  cwd?: string
): Promise<TestCaseResult> {
  return new Promise((resolve) => {
    const start = Date.now();
    let stdout = '';
    let stderr = '';
    let settled = false;

    const child = spawn(cmd, args, {
      cwd,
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
        error: `Time Limit Exceeded (${EXECUTION_TIMEOUT_MS / 1000}s)`,
        timeMs: Date.now() - start,
      });
    }, EXECUTION_TIMEOUT_MS);

    child.stdout.on('data', (chunk: Buffer) => {
      if (stdout.length < MAX_OUTPUT_BYTES) stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < MAX_OUTPUT_BYTES) stderr += chunk.toString('utf8');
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
      if (testCase.input) child.stdin.write(testCase.input);
      child.stdin.end();
    } catch {}
  });
}

function execAsync(cmd: string, args: string[], cwd?: string): Promise<{ ok: boolean; stderr: string }> {
  return new Promise((resolve) => {
    execFile(cmd, args, { cwd, timeout: COMPILE_TIMEOUT_MS }, (err, _stdout, stderr) => {
      if (err) {
        resolve({ ok: false, stderr: normalizeOut(String(stderr || err.message || 'Compilation failed')) });
      } else {
        resolve({ ok: true, stderr: '' });
      }
    });
  });
}

function buildCompileErrorResults(testCases: CodingTestCase[], compileErr: string): TestCaseResult[] {
  return testCases.map((tc, i) => ({
    index: i + 1,
    input: tc.input,
    expectedOutput: normalizeOut(tc.expectedOutput),
    actualOutput: '',
    passed: false,
    error: `Compilation Error: ${compileErr}`,
    timeMs: 0,
  }));
}

export async function runCodingTestCases(
  language: string,
  code: string,
  testCases: CodingTestCase[],
  options: CodingRunOptions = {}
): Promise<CodeRunSummary> {
  const normLang = normalizeLanguage(language);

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

  if (normLang === 'javascript' || normLang === 'typescript' || normLang === 'python') {
    const cmd = normLang === 'python' ? 'python' : 'node';
    const flag = normLang === 'python' ? '-c' : '-e';
    for (let i = 0; i < testCases.length; i++) {
      results.push(await runCommandWithStdin(cmd, [flag, executableCode], testCases[i], i + 1));
    }
  } else if (normLang === 'java') {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hrx-java-'));
    try {
      const javaFile = path.join(tempDir, 'Main.java');
      fs.writeFileSync(javaFile, executableCode, 'utf8');
      const compiled = await execAsync('javac', ['Main.java'], tempDir);
      if (!compiled.ok) {
        return {
          passed: 0,
          total: testCases.length,
          logicCheck,
          results: buildCompileErrorResults(testCases, compiled.stderr),
        };
      }
      for (let i = 0; i < testCases.length; i++) {
        results.push(await runCommandWithStdin('java', ['-cp', tempDir, 'Main'], testCases[i], i + 1, tempDir));
      }
    } finally {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch {}
    }
  } else if (normLang === 'c' || normLang === 'cpp') {
    const isCpp = normLang === 'cpp';
    const compiler = isCpp ? 'g++' : 'gcc';
    const ext = isCpp ? 'cpp' : 'c';
    const jobId = `hrx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const b64 = Buffer.from(executableCode, 'utf8').toString('base64');
    const wslSrc = `/tmp/${jobId}.${ext}`;
    const wslBin = `/tmp/${jobId}.out`;

    try {
      const compiled = await execAsync('wsl', [
        'bash',
        '-lc',
        `echo '${b64}' | base64 -d > ${wslSrc} && ${compiler} -O2 ${wslSrc} -o ${wslBin} -lm`,
      ]);
      if (!compiled.ok) {
        return {
          passed: 0,
          total: testCases.length,
          logicCheck,
          results: buildCompileErrorResults(testCases, compiled.stderr),
        };
      }
      for (let i = 0; i < testCases.length; i++) {
        results.push(await runCommandWithStdin('wsl', ['bash', '-lc', wslBin], testCases[i], i + 1));
      }
    } finally {
      execFile('wsl', ['bash', '-lc', `rm -f ${wslSrc} ${wslBin}`], () => {});
    }
  }

  const passed = results.filter((r) => r.passed).length;
  return {
    passed,
    total: testCases.length,
    results,
    logicCheck,
  };
}
