import type { QueueItem, Workspace } from '../types/queue';

export function buildClaudeCodePrompt(
  item: QueueItem,
  workspace?: Workspace,
): string {
  const clientLabel = workspace
    ? `${workspace.name} (${workspace.slug})`
    : item.workspaceSlug;

  const lines = [
    `# Task: ${item.title}`,
    '',
    `- **Client Workspace**: ${clientLabel}`,
    `- **Category**: ${item.category}`,
    `- **Queue Item ID**: \`${item.id}\``,
  ];

  if (workspace?.githubRepo) {
    lines.push(`- **GitHub Repo**: \`${workspace.githubRepo}\``);
  }
  if (workspace?.repoPath) {
    lines.push(`- **Local Project Path**: \`${workspace.repoPath}\``);
  }

  lines.push(
    '',
    '## Summary',
    item.description || item.title,
  );

  if (item.notesText?.trim() || (item.notesImages?.length ?? 0) > 0) {
    lines.push('', '## Task Notes & Implementation Spec (Follow Closely)');
    if (item.notesText?.trim()) {
      lines.push(item.notesText.trim());
    }
    if ((item.notesImages?.length ?? 0) > 0) {
      const count = item.notesImages!.length;
      lines.push(
        `\n_${count} reference ${count === 1 ? 'image' : 'images'} attached to Task Notes in The Queue._`,
      );
    }
  }

  lines.push(
    '',
    '## Original Client Request',
    `> ${item.rawInput.replace(/\n/g, '\n> ')}`,
  );

  if (item.notes && item.notes.length > 0) {
    lines.push('', '## Comments');
    for (const note of item.notes) {
      const role = note.author === 'builder' ? 'Builder' : 'Client';
      const imgTag = note.imageUrl ? ' [Attached image]' : '';
      lines.push(`- **${note.authorName} (${role})**: ${note.body || '(image)'}${imgTag}`);
    }
  }

  if (item.screenshotUrl) {
    lines.push('', '## Attachment', 'Client attached a screenshot in The Queue.');
  }

  lines.push(
    '',
    '## Instructions',
    '1. Inspect the relevant files in this project before making changes.',
    '2. Implement the fix/feature cleanly, matching existing conventions and mobile-first styling.',
    '3. Verify the change compiles and behaves cleanly on iOS Safari viewports.',
  );

  return lines.join('\n');
}

function shellEscapeDoubleQuotes(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\$/g, '\\$').replace(/`/g, '\\`');
}

export function buildAgentLaunchCommand(
  agent: 'claude' | 'antigravity',
  item: QueueItem,
  workspace?: Workspace,
): string {
  const prompt = buildClaudeCodePrompt(item, workspace);
  const compactPrompt = prompt.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim();
  const escaped = shellEscapeDoubleQuotes(compactPrompt);
  const folder = workspace?.repoPath?.trim();
  const cdPrefix = folder ? `cd ${folder} && ` : '';

  if (agent === 'claude') {
    return `${cdPrefix}claude "${escaped}"`;
  }
  return `${cdPrefix}agy "${escaped}"`;
}
