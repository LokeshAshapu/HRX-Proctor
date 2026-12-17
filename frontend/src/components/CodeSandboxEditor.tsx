'use client';

import React from 'react';
import dynamic from 'next/dynamic';

const MonacoEditor = dynamic(() => import('@monaco-editor/react'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full min-h-[260px] bg-[#1e1e1e] text-slate-400 text-xs font-mono flex items-center justify-center">
      Loading IDE syntax engine...
    </div>
  ),
});

export type CodingLanguage = 'javascript' | 'typescript' | 'python' | 'java' | 'c' | 'cpp';

export const CODING_TEMPLATES: Record<CodingLanguage, string> = {
  javascript:
    '// Read input from stdin and print output\nconst fs = require("fs");\nconst input = fs.readFileSync(0, "utf8").trim();\n',
  typescript:
    '// Read input from stdin and print output\nconst fs = require("fs");\nconst input: string = fs.readFileSync(0, "utf8").trim();\n',
  python:
    '# Read input from stdin and print output\nimport sys\ndata = sys.stdin.read().strip()\n',
  java:
    'import java.util.*;\n\npublic class Main {\n  public static void main(String[] args) {\n    Scanner sc = new Scanner(System.in);\n    // Write your solution here\n  }\n}\n',
  c: '#include <stdio.h>\n\nint main() {\n  // Write your solution here\n  return 0;\n}\n',
  cpp: '#include <iostream>\nusing namespace std;\n\nint main() {\n  // Write your solution here\n  return 0;\n}\n',
};

const MONACO_LANGUAGE_MAP: Record<CodingLanguage, string> = {
  javascript: 'javascript',
  typescript: 'typescript',
  python: 'python',
  java: 'java',
  c: 'c',
  cpp: 'cpp',
};

interface CodeSandboxEditorProps {
  language: string;
  value: string;
  onChange: (value: string) => void;
  height?: string;
}

export default function CodeSandboxEditor({
  language,
  value,
  onChange,
  height = '320px',
}: CodeSandboxEditorProps) {
  const normLang = (
    ['javascript', 'typescript', 'python', 'java', 'c', 'cpp'].includes(
      String(language || '').toLowerCase()
    )
      ? String(language).toLowerCase()
      : 'javascript'
  ) as CodingLanguage;

  const monacoLang = MONACO_LANGUAGE_MAP[normLang];

  return (
    <div className="rounded-xl overflow-hidden border border-slate-800 bg-[#1e1e1e] shadow-sm">
      <div className="flex items-center justify-between px-3.5 py-2 bg-[#14171f] border-b border-slate-800 text-[11px] font-mono text-slate-300">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          <span className="font-semibold text-white uppercase">{normLang}</span>
          <span className="text-slate-500">•</span>
          <span className="text-slate-400">IntelliSense &amp; Syntax Active</span>
        </div>
        <span className="text-slate-500">UTF-8 • Spaces: 2</span>
      </div>

      <MonacoEditor
        height={height}
        language={monacoLang}
        theme="vs-dark"
        value={value}
        onChange={(val) => onChange(val ?? '')}
        options={{
          minimap: { enabled: false },
          fontSize: 13,
          lineHeight: 20,
          tabSize: 2,
          insertSpaces: true,
          automaticLayout: true,
          scrollBeyondLastLine: false,
          wordWrap: 'on',
          bracketPairColorization: { enabled: true },
          autoClosingBrackets: 'always',
          autoClosingQuotes: 'always',
          autoIndent: 'full',
          formatOnPaste: false,
          suggestOnTriggerCharacters: true,
          quickSuggestions: true,
          padding: { top: 12, bottom: 12 },
        }}
      />
    </div>
  );
}
