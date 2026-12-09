import React, { useMemo, useState } from 'react';
import { Check, Copy, Code2 } from 'lucide-react';

interface PrismaCodeBlockProps {
  language: string;
  code: string;
  highlighted?: boolean;
}

interface Token {
  type: 'keyword' | 'string' | 'comment' | 'number' | 'type' | 'plain';
  value: string;
}

const KEYWORDS = new Set([
  'pub', 'fn', 'let', 'mut', 'struct', 'enum', 'impl', 'use', 'mod', 'match', 'if', 'else',
  'for', 'in', 'while', 'return', 'const', 'auto', 'class', 'public', 'private', 'void',
  'int', 'size_t', 'bool', 'true', 'false', 'import', 'export', 'function', 'async', 'await',
  'interface', 'type', 'from', 'def', 'Ok', 'Err', 'Result', 'String', 'std',
]);

function tokenizeLine(line: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < line.length) {
    // Line comments
    if ((line[i] === '/' && line[i + 1] === '/') || line[i] === '#') {
      tokens.push({ type: 'comment', value: line.slice(i) });
      break;
    }

    // Strings
    if (line[i] === '"' || line[i] === "'" || line[i] === '`') {
      const quote = line[i];
      let j = i + 1;
      while (j < line.length && line[j] !== quote) {
        if (line[j] === '\\') j++;
        j++;
      }
      tokens.push({ type: 'string', value: line.slice(i, j + 1) });
      i = j + 1;
      continue;
    }

    // Numbers
    if (/[0-9]/.test(line[i]) && (i === 0 || !/[A-Za-z0-9_]/.test(line[i - 1]))) {
      let j = i;
      while (j < line.length && /[0-9a-fA-FxXoObB_.]/.test(line[j])) j++;
      tokens.push({ type: 'number', value: line.slice(i, j) });
      i = j;
      continue;
    }

    // Identifiers / keywords
    if (/[A-Za-z_]/.test(line[i])) {
      let j = i;
      while (j < line.length && /[A-Za-z0-9_]/.test(line[j])) j++;
      const word = line.slice(i, j);
      if (KEYWORDS.has(word)) {
        tokens.push({ type: 'keyword', value: word });
      } else if (/^[A-Z][A-Za-z0-9_]*$/.test(word)) {
        tokens.push({ type: 'type', value: word });
      } else {
        tokens.push({ type: 'plain', value: word });
      }
      i = j;
      continue;
    }

    // Whitespace & symbols
    let j = i;
    while (
      j < line.length &&
      !/[A-Za-z0-9_"'`#/]/.test(line[j])
    ) {
      j++;
    }
    if (j === i) j++;
    tokens.push({ type: 'plain', value: line.slice(i, j) });
    i = j;
  }

  return tokens;
}

const TOKEN_CLASSES: Record<Token['type'], string> = {
  keyword: 'text-[#7DD3FC]',
  string: 'text-[#86EFAC]',
  comment: 'text-[#64748B] italic',
  number: 'text-[#FDBA74]',
  type: 'text-[#C4B5FD]',
  plain: 'text-[#E2E8F0]',
};

export const PrismaCodeBlock: React.FC<PrismaCodeBlockProps> = ({
  language,
  code,
  highlighted = true,
}) => {
  const [copied, setCopied] = useState(false);

  const lines = useMemo(() => code.split('\n'), [code]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard blocked in sandboxed context
    }
  };

  return (
    <div className="mt-2 overflow-hidden rounded-lg border border-white/10 bg-[#07090D]">
      <div className="flex items-center justify-between border-b border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs text-slate-400">
        <span className="flex items-center gap-1.5 font-mono">
          <Code2 className="h-3.5 w-3.5 text-[#2AABEE]" />
          <span>{language || 'text'}</span>
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1 rounded px-2 py-0.5 text-xs text-slate-300 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2AABEE]"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-3 text-[12.5px] leading-relaxed">
        <code>
          {lines.map((line, idx) => (
            <div key={idx} className="flex">
              <span className="mr-3 inline-block w-5 select-none text-right text-slate-600">
                {idx + 1}
              </span>
              <span className="whitespace-pre">
                {highlighted
                  ? tokenizeLine(line).map((tok, tIdx) => (
                      <span key={tIdx} className={TOKEN_CLASSES[tok.type]}>
                        {tok.value}
                      </span>
                    ))
                  : line}
              </span>
            </div>
          ))}
        </code>
      </pre>
    </div>
  );
};
