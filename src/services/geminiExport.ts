import type { CycleReport } from '../types/models';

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
}> {
  const { report, geminiChatUrl, geminiWebhookUrl } = params;

  const copiedToClipboard = await copyMarkdownToClipboard(report.markdownContent);

  let openedGeminiTab = false;
  if (geminiChatUrl && geminiChatUrl.trim()) {
    const opened = window.open(geminiChatUrl.trim(), '_blank', 'noopener,noreferrer');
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
  };
}
