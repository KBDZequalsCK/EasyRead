import { PRIVACY_POLICY_EFFECTIVE_DATE, PRIVACY_POLICY_MARKDOWN, PRIVACY_POLICY_VERSION } from './PrivacyPolicyData.generated';

function escapeHtml(text: string): string {
  return text
    .split('&').join('&amp;')
    .split('<').join('&lt;')
    .split('>').join('&gt;')
    .split('"').join('&quot;');
}

function inline(text: string): string {
  let out = escapeHtml(text);
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  return out;
}

/** Renders the trusted policy markdown after escaping HTML, into simple sheet markup. */
export function renderPrivacyPolicyHtml(markdown: string = PRIVACY_POLICY_MARKDOWN): string {
  const parts: string[] = [
    '<div class="privacy-policy-content">',
    '<p class="privacy-meta">生效日期：' + escapeHtml(PRIVACY_POLICY_EFFECTIVE_DATE) +
      ' · 版本 ' + escapeHtml(PRIVACY_POLICY_VERSION) + '</p>',
  ];
  let listOpen = false;
  for (const raw of markdown.split('\n')) {
    const line = raw.trim();
    if (line.length === 0) {
      if (listOpen) {
        parts.push('</ul>');
        listOpen = false;
      }
      continue;
    }
    if (line.startsWith('---')) {
      continue;
    }
    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading !== null) {
      if (listOpen) {
        parts.push('</ul>');
        listOpen = false;
      }
      const level = heading[1].length;
      if (level === 1) {
        continue;
      }
      if (level === 2) {
        parts.push('<h3>' + inline(heading[2]) + '</h3>');
      } else {
        parts.push('<h4>' + inline(heading[2]) + '</h4>');
      }
      continue;
    }
    if (line.startsWith('- ')) {
      if (!listOpen) {
        parts.push('<ul>');
        listOpen = true;
      }
      parts.push('<li>' + inline(line.slice(2)) + '</li>');
      continue;
    }
    if (listOpen) {
      parts.push('</ul>');
      listOpen = false;
    }
    parts.push('<p>' + inline(line) + '</p>');
  }
  if (listOpen) {
    parts.push('</ul>');
  }
  parts.push('</div>');
  return parts.join('');
}
