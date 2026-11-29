import type { R2ProposalItem } from '../types';

export interface LocalFileHandleLike {
  name: string;
  getFile: () => Promise<File>;
  createWritable: () => Promise<{
    write: (data: string) => Promise<void>;
    close: () => Promise<void>;
  }>;
}

interface FilePickerWindow extends Window {
  showOpenFilePicker?: (options?: {
    multiple?: boolean;
    types?: Array<{
      description?: string;
      accept: Record<string, string[]>;
    }>;
  }) => Promise<LocalFileHandleLike[]>;
}

export function supportsFileSystemAccess(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as FilePickerWindow).showOpenFilePicker === 'function'
  );
}

export async function openLocalFileWithPicker(): Promise<{
  fileName: string;
  content: string;
  handle: LocalFileHandleLike;
} | null> {
  const picker = (window as FilePickerWindow).showOpenFilePicker;
  if (!picker) return null;

  try {
    const handles = await picker({
      multiple: false,
      types: [
        {
          description: 'Code & Config Files',
          accept: {
            'text/plain': [
              '.ts',
              '.tsx',
              '.js',
              '.jsx',
              '.json',
              '.env',
              '.sql',
              '.py',
              '.md',
              '.yaml',
              '.yml',
              '.sh',
              '.txt',
            ],
          },
        },
      ],
    });
    const handle = handles[0];
    if (!handle) return null;
    const file = await handle.getFile();
    const content = await file.text();
    return {
      fileName: file.name || handle.name,
      content,
      handle,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return null;
    }
    throw err;
  }
}

export async function saveContentToFileHandle(
  handle: LocalFileHandleLike,
  content: string,
): Promise<void> {
  const writable = await handle.createWritable();
  await writable.write(content);
  await writable.close();
}

export function toRawGitHubUrl(
  inputUrl: string,
  locale: 'en' | 'zh' = 'en',
): {
  resolvedUrl: string;
  fileName: string;
} {
  const isZh = locale === 'zh';
  const trimmed = inputUrl.trim();
  if (!trimmed) {
    throw new Error(
      isZh ? '请输入 GitHub 文件链接' : 'Please enter a GitHub file URL',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(isZh ? '无效的 URL 格式' : 'Invalid URL format');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(
      isZh ? '仅支持 HTTP(S) 链接' : 'Only HTTP(S) URLs are supported',
    );
  }

  let resolvedUrl = parsed.toString();

  if (
    parsed.hostname === 'github.com' ||
    parsed.hostname === 'www.github.com'
  ) {
    // Convert https://github.com/{owner}/{repo}/blob/{branch}/{path}
    // to https://raw.githubusercontent.com/{owner}/{repo}/{branch}/{path}
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length >= 5 && (parts[2] === 'blob' || parts[2] === 'raw')) {
      const [owner, repo, , branch, ...rest] = parts;
      resolvedUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${rest.join('/')}`;
    } else {
      throw new Error(
        isZh
          ? '请提供具体的文件链接（如 github.com/user/repo/blob/main/file.ts）'
          : 'Please provide a specific file URL (e.g. github.com/user/repo/blob/main/file.ts)',
      );
    }
  } else if (parsed.hostname !== 'raw.githubusercontent.com') {
    throw new Error(
      isZh
        ? '仅支持 github.com 或 raw.githubusercontent.com 链接'
        : 'Only github.com or raw.githubusercontent.com URLs are allowed',
    );
  }

  const finalPathParts = new URL(resolvedUrl).pathname
    .split('/')
    .filter(Boolean);
  const fileName =
    decodeURIComponent(finalPathParts[finalPathParts.length - 1] || '') ||
    'github-file.txt';

  return { resolvedUrl, fileName };
}

export async function fetchGitHubSource(
  inputUrl: string,
  signal?: AbortSignal,
  locale: 'en' | 'zh' = 'en',
): Promise<{ fileName: string; content: string; resolvedUrl: string }> {
  const { resolvedUrl, fileName } = toRawGitHubUrl(inputUrl, locale);
  const res = await fetch(resolvedUrl, { signal });
  if (!res.ok) {
    throw new Error(
      locale === 'zh'
        ? `GitHub 拉取失败 (HTTP ${res.status}): ${resolvedUrl}`
        : `GitHub fetch failed (HTTP ${res.status}): ${resolvedUrl}`,
    );
  }
  const content = await res.text();
  return { fileName, content, resolvedUrl };
}

export interface PatchApplyResult {
  updatedCode: string;
  appliedMode: 'REPLACED' | 'APPENDED';
  changedLines: number;
}

export function applyPatchToCode(
  currentCode: string,
  proposal: R2ProposalItem,
): PatchApplyResult {
  const target = proposal.targetSnippet?.trim();
  const replacement =
    proposal.replacementSnippet?.trim() ||
    proposal.diffAfter
      .split('\n')
      .map((line) => line.replace(/^\+\s?/, ''))
      .join('\n')
      .trim();

  if (target && currentCode.includes(target)) {
    const updatedCode = currentCode.replace(target, replacement);
    const changedLines = Math.max(
      target.split('\n').length,
      replacement.split('\n').length,
    );
    return {
      updatedCode,
      appliedMode: 'REPLACED',
      changedLines,
    };
  }

  const patchBlock = [
    '',
    `// [PROMISE R2 APPROVED PATCH: ${proposal.id} - ${proposal.title}]`,
    replacement,
  ].join('\n');

  const updatedCode = `${currentCode.trimEnd()}\n${patchBlock}\n`;
  return {
    updatedCode,
    appliedMode: 'APPENDED',
    changedLines: replacement.split('\n').length + 1,
  };
}

export function buildOutputFileName(
  baseFileName: string | null,
  suffix: 'patched' | 'sanitized' | 'audit',
): string {
  if (suffix === 'audit') {
    const stamp = new Date().toISOString().slice(0, 10);
    return `promise-audit-${stamp}.json`;
  }

  const cleanBase = (baseFileName || 'snippet.ts').trim();
  const lastDot = cleanBase.lastIndexOf('.');
  if (lastDot > 0 && lastDot < cleanBase.length - 1) {
    const name = cleanBase.slice(0, lastDot);
    const ext = cleanBase.slice(lastDot);
    return `${name}.${suffix}${ext}`;
  }
  return `${cleanBase}.${suffix}.txt`;
}

export function downloadTextFile(
  fileName: string,
  content: string,
  mimeType = 'text/plain;charset=utf-8',
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
