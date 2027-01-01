import type { CycleReport } from '../types/models';

export function buildGeminiReadyPrompt(report: CycleReport): string {
  return [
    `Analyze my completed G.R.I.N.D 24-hour cycle report (${report.cycleLabel}) and give me:`,
    '1. Deep-work execution score & gap diagnosis',
    '2. Key weak areas / blockers to fix first',
    '3. Concrete priority plan for my next 24-hour cycle',
    '',
    '---',
    '',
    report.markdownContent,
  ].join('\n');
}

export function buildGeminiPrefillUrl(baseUrl: string, readyPrompt: string): string {
  const trimmed = (baseUrl || 'https://gemini.google.com/app').trim();
  if (!trimmed) return 'https://gemini.google.com/app';
  try {
    const parsed = new URL(trimmed);
    const encoded = encodeURIComponent(readyPrompt);
    // Attach ?prompt= for compatible Gemini URL-Prefill extensions/userscripts if total URL is within browser limits
    if (trimmed.length + encoded.length < 7500 && !parsed.searchParams.has('prompt')) {
      parsed.searchParams.set('prompt', readyPrompt);
      return parsed.toString();
    }
    return trimmed;
  } catch {
    return trimmed;
  }
}

export function downloadMarkdownFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function copyMarkdownToClipboard(content: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(content);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = content;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export async function triggerGeminiExportWorkflow(params: {
  report: CycleReport;
  geminiChatUrl: string;
  geminiWebhookUrl?: string;
}): Promise<{
  copiedToClipboard: boolean;
  openedGeminiTab: boolean;
  webhookDispatched: boolean;
  readyPrompt: string;
  launchUrl: string;
}> {
  const { report, geminiChatUrl, geminiWebhookUrl } = params;
  const readyPrompt = buildGeminiReadyPrompt(report);
  const launchUrl = buildGeminiPrefillUrl(geminiChatUrl, readyPrompt);

  const copiedToClipboard = await copyMarkdownToClipboard(readyPrompt);

  let openedGeminiTab = false;
  if (launchUrl) {
    const opened = window.open(launchUrl, '_blank', 'noopener,noreferrer');
    openedGeminiTab = Boolean(opened);
  }

  let webhookDispatched = false;
  if (geminiWebhookUrl && geminiWebhookUrl.trim()) {
    try {
      const res = await fetch(geminiWebhookUrl.trim(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cycleId: report.cycleId,
          cycleLabel: report.cycleLabel,
          cycleStatus: report.cycleStatus,
          markdown: report.markdownContent,
          prompt: readyPrompt,
          exportedAtMs: Date.now(),
        }),
      });
      webhookDispatched = res.ok;
    } catch {
      webhookDispatched = false;
    }
  }

  return {
    copiedToClipboard,
    openedGeminiTab,
    webhookDispatched,
    readyPrompt,
    launchUrl,
  };
}
