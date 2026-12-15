import type { ExtractedBrand } from '../../src/types/queue';

const NEUTRAL_HEX = new Set([
  '#000000', '#FFFFFF', '#FAFAFA', '#F8FAFC', '#F1F5F9', '#E2E8F0',
  '#CBD5E1', '#94A3B8', '#64748B', '#475569', '#334155', '#1E293B',
  '#0F172A', '#111113', '#161618', '#18181B', '#27272A', '#3F3F46',
  '#F9FAFB', '#F3F4F6', '#E5E7EB', '#D1D5DB', '#9CA3AF', '#6B7280',
  '#4B5563', '#374151', '#1F2937', '#111827', '#000', '#FFF',
]);

function normalizeHex(raw: string): string | null {
  const m = raw.trim().match(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/);
  if (!m) return null;
  let hex = m[1].toUpperCase();
  if (hex.length === 3) {
    hex = hex
      .split('')
      .map((c) => c + c)
      .join('');
  }
  return `#${hex}`;
}

function isInterestingBrandColor(hex: string): boolean {
  if (NEUTRAL_HEX.has(hex)) return false;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  // Skip near-pure grays, near-black, or near-white
  if (max - min < 22) return false;
  if (max < 35 || min > 235) return false;
  return true;
}

function extractBrandHexes(text: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const add = (candidate: string) => {
    const hex = normalizeHex(candidate);
    if (hex && isInterestingBrandColor(hex) && !seen.has(hex)) {
      seen.add(hex);
      found.push(hex);
    }
  };

  // Prioritize CSS variables / theme tokens
  const tokenRegex =
    /(?:--(?:primary|accent|brand|theme|highlight|color-primary|color-accent)[^:]*|theme_color|theme-color|accentColor|primary)['"]?\s*[:=]\s*['"]?(#[0-9a-fA-F]{3,6})/gi;
  for (const match of text.matchAll(tokenRegex)) {
    if (match[1]) add(match[1]);
  }

  // Secondary pass: any hex color
  const hexRegex = /#[0-9a-fA-F]{6}\b/g;
  for (const match of text.matchAll(hexRegex)) {
    add(match[0]);
    if (found.length >= 6) break;
  }

  return found.slice(0, 6);
}

function extractGoogleFont(htmlOrCss: string): {
  googleFontUrl?: string;
  titleFont?: string;
} {
  const linkMatch = htmlOrCss.match(
    /https:\/\/fonts\.googleapis\.com\/css2?\?[^"'()\s>]+/i,
  );
  if (linkMatch) {
    const url = linkMatch[0].replace(/&amp;/g, '&');
    const famMatch = url.match(/family=([^&:]+)/i);
    const titleFont = famMatch
      ? decodeURIComponent(famMatch[1]).replace(/\+/g, ' ').trim()
      : undefined;
    return { googleFontUrl: url, titleFont };
  }

  const fontFaceMatch = htmlOrCss.match(
    /@font-face\s*\{[^}]*font-family\s*:\s*['"]?([^'";}]+)['"]?/i,
  );
  if (fontFaceMatch?.[1]) {
    const fam = fontFaceMatch[1].trim();
    if (fam && !/^(inter|system-ui|sans-serif|serif|monospace)$/i.test(fam)) {
      return { titleFont: fam };
    }
  }

  return {};
}

function parseRepoSlug(raw?: string | null): string | null {
  if (!raw?.trim()) return null;
  const cleaned = raw
    .trim()
    .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  const parts = cleaned.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  return `${parts[0]}/${parts[1]}`;
}

function normalizeWebsiteUrl(raw?: string | null): string | null {
  if (!raw?.trim()) return null;
  let u = raw.trim();
  if (!/^https?:\/\//i.test(u)) {
    u = `https://${u}`;
  }
  try {
    const parsed = new URL(u);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function resolveUrl(href: string, base: string): string | null {
  try {
    return new URL(href.trim(), base).toString();
  } catch {
    return null;
  }
}

function getMetaContent(html: string, key: string): string | null {
  const patterns = [
    new RegExp(
      `<meta[^>]+(?:name|property)=["']${key}["'][^>]+content=["']([^"']+)["']`,
      'i',
    ),
    new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["']${key}["']`,
      'i',
    ),
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]?.trim()) {
      return decodeHtmlEntities(m[1].trim());
    }
  }
  return null;
}

function decodeHtmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function cleanSiteTitle(raw: string): string {
  return raw
    .split(/\s+[|–—-]\s+/)[0]
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48);
}

function extractLogoFromHtml(html: string, baseUrl: string): string | null {
  const candidates: Array<{ href: string; score: number }> = [];

  // <link rel="apple-touch-icon" ...> / <link rel="icon" ...>
  const linkTags = html.match(/<link\b[^>]*>/gi) ?? [];
  for (const tag of linkTags) {
    const rel = tag.match(/rel=["']([^"']+)["']/i)?.[1]?.toLowerCase() ?? '';
    const href = tag.match(/href=["']([^"']+)["']/i)?.[1];
    if (!href) continue;
    if (rel.includes('apple-touch-icon')) {
      candidates.push({ href, score: 100 });
    } else if (rel.includes('icon')) {
      const isSvg = href.toLowerCase().includes('.svg') || tag.toLowerCase().includes('image/svg');
      candidates.push({ href, score: isSvg ? 95 : 70 });
    }
  }

  // <img> with "logo" in src/alt/class
  const imgTags = html.match(/<img\b[^>]*>/gi) ?? [];
  for (const tag of imgTags) {
    const src = tag.match(/src=["']([^"']+)["']/i)?.[1];
    if (!src) continue;
    if (/logo/i.test(tag)) {
      const isSvg = src.toLowerCase().includes('.svg');
      candidates.push({ href: src, score: isSvg ? 90 : 80 });
    }
  }

  // Fallback: og:image
  const ogImg = getMetaContent(html, 'og:image');
  if (ogImg) {
    candidates.push({ href: ogImg, score: 40 });
  }

  candidates.sort((a, b) => b.score - a.score);
  for (const c of candidates) {
    const resolved = resolveUrl(c.href, baseUrl);
    if (resolved) return resolved;
  }
  return null;
}

async function fetchGithubJson<T>(url: string, ghToken?: string): Promise<T | null> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'the-queue-worker',
  };
  if (ghToken?.trim()) {
    headers.Authorization = `Bearer ${ghToken.trim()}`;
  }
  try {
    const res = await fetch(url, { headers });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function fetchGithubFileText(
  repo: string,
  path: string,
  ghToken?: string,
): Promise<string | null> {
  const data = await fetchGithubJson<{ content?: string; encoding?: string }>(
    `https://api.github.com/repos/${repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}`,
    ghToken,
  );
  if (!data?.content) return null;
  try {
    const cleaned = data.content.replace(/\s+/g, '');
    return atob(cleaned);
  } catch {
    return null;
  }
}

async function fetchGithubFileDataUrl(
  repo: string,
  path: string,
  ghToken?: string,
): Promise<string | null> {
  const data = await fetchGithubJson<{ content?: string; size?: number }>(
    `https://api.github.com/repos/${repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}`,
    ghToken,
  );
  if (!data?.content || (data.size && data.size > 350_000)) return null;
  const cleaned = data.content.replace(/\s+/g, '');
  const lower = path.toLowerCase();
  const mime = lower.endsWith('.svg')
    ? 'image/svg+xml'
    : lower.endsWith('.jpg') || lower.endsWith('.jpeg')
      ? 'image/jpeg'
      : lower.endsWith('.webp')
        ? 'image/webp'
        : 'image/png';
  return `data:${mime};base64,${cleaned}`;
}

export async function extractClientBrand(params: {
  websiteUrl?: string | null;
  githubRepo?: string | null;
  githubToken?: string;
}): Promise<ExtractedBrand> {
  const sources: string[] = [];
  const swatches: string[] = [];
  const addSwatch = (hex?: string | null) => {
    if (!hex) return;
    const norm = normalizeHex(hex);
    if (norm && isInterestingBrandColor(norm) && !swatches.includes(norm)) {
      swatches.push(norm);
    }
  };

  let name: string | undefined;
  let subtitle: string | undefined;
  let logoUrl: string | null | undefined;
  let titleFont: string | undefined;
  let googleFontUrl: string | undefined;
  let websiteUrl = normalizeWebsiteUrl(params.websiteUrl) ?? undefined;
  const githubRepo = parseRepoSlug(params.githubRepo) ?? undefined;
  let repoPath: string | undefined;

  // 1. Scan GitHub Repo (works for private repos via GITHUB_TOKEN)
  if (githubRepo) {
    const repoMeta = await fetchGithubJson<{
      name?: string;
      description?: string | null;
      homepage?: string | null;
      default_branch?: string;
    }>(`https://api.github.com/repos/${githubRepo}`, params.githubToken);

    if (repoMeta) {
      sources.push('GitHub Repo');
      if (repoMeta.name) {
        repoPath = `~/Projects/${repoMeta.name}`;
        name = repoMeta.name
          .replace(/[-_]+/g, ' ')
          .replace(/\b\w/g, (c) => c.toUpperCase());
      }
      if (repoMeta.description?.trim()) {
        subtitle = repoMeta.description.trim().slice(0, 80);
      }
      if (!websiteUrl && repoMeta.homepage) {
        websiteUrl = normalizeWebsiteUrl(repoMeta.homepage) ?? undefined;
      }

      const branch = repoMeta.default_branch || 'main';
      const treeData = await fetchGithubJson<{
        tree?: Array<{ path?: string; type?: string; size?: number }>;
      }>(
        `https://api.github.com/repos/${githubRepo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
        params.githubToken,
      );

      const files = (treeData?.tree ?? [])
        .filter((f) => f.type === 'blob' && typeof f.path === 'string')
        .map((f) => f.path!);

      // Find best logo file in repo
      const logoCandidates = files
        .filter((p) =>
          /(?:^|\/)(?:logo|icon|apple-touch-icon|brand|mark)[^/]*\.(?:svg|png|webp)$/i.test(p),
        )
        .filter((p) => !/node_modules|dist\/|build\/|\.next\//i.test(p))
        .sort((a, b) => {
          const score = (p: string) => {
            let s = 0;
            if (/logo/i.test(p)) s += 50;
            if (/apple-touch-icon/i.test(p)) s += 40;
            if (/icon/i.test(p)) s += 30;
            if (p.toLowerCase().endsWith('.svg')) s += 20;
            if (/public\//i.test(p)) s += 10;
            return s;
          };
          return score(b) - score(a);
        });

      if (logoCandidates[0]) {
        const dataUrl = await fetchGithubFileDataUrl(
          githubRepo,
          logoCandidates[0],
          params.githubToken,
        );
        if (dataUrl) logoUrl = dataUrl;
      }

      // Inspect manifest.json / index.html / main CSS for name, tagline, font & colors
      const manifestPath = files.find((p) =>
        /(?:^|\/)(?:manifest\.json|site\.webmanifest)$/i.test(p),
      );
      if (manifestPath) {
        const rawManifest = await fetchGithubFileText(githubRepo, manifestPath, params.githubToken);
        if (rawManifest) {
          try {
            const m = JSON.parse(rawManifest) as {
              name?: string;
              short_name?: string;
              description?: string;
              theme_color?: string;
            };
            if (m.name?.trim()) name = m.name.trim();
            else if (m.short_name?.trim()) name = m.short_name.trim();
            if (m.description?.trim()) subtitle = m.description.trim().slice(0, 80);
            if (m.theme_color) addSwatch(m.theme_color);
          } catch {
            // ignore malformed manifest
          }
        }
      }

      const styleAndHtmlPaths = files
        .filter(
          (p) =>
            /(?:^|\/)(?:index\.html|layout\.tsx|globals\.css|index\.css|app\.css|tailwind\.config\.(?:js|ts|mjs|cjs))$/i.test(
              p,
            ) && !/node_modules|dist\//i.test(p),
        )
        .slice(0, 4);

      for (const filePath of styleAndHtmlPaths) {
        const content = await fetchGithubFileText(githubRepo, filePath, params.githubToken);
        if (!content) continue;
        const fontInfo = extractGoogleFont(content);
        if (fontInfo.titleFont && !titleFont) titleFont = fontInfo.titleFont;
        if (fontInfo.googleFontUrl && !googleFontUrl) googleFontUrl = fontInfo.googleFontUrl;
        for (const hex of extractBrandHexes(content)) {
          addSwatch(hex);
        }
      }
    }
  }

  // 2. Scan Live Website URL
  if (websiteUrl) {
    try {
      const res = await fetch(websiteUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (compatible; TheQueueBrandBot/1.0; +https://the-queue.mikebianchini.workers.dev)',
          Accept: 'text/html,application/xhtml+xml',
        },
        redirect: 'follow',
      });
      if (res.ok) {
        const html = (await res.text()).slice(0, 220_000);
        sources.push('Website');

        const ogSite =
          getMetaContent(html, 'og:site_name') ||
          getMetaContent(html, 'application-name');
        const titleTag = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1];
        if (ogSite) {
          name = ogSite.slice(0, 48);
        } else if (titleTag && !name) {
          name = cleanSiteTitle(decodeHtmlEntities(titleTag));
        }

        const metaDesc =
          getMetaContent(html, 'description') ||
          getMetaContent(html, 'og:description');
        if (metaDesc && !subtitle) {
          subtitle = metaDesc.slice(0, 80);
        }

        const themeColor = getMetaContent(html, 'theme-color');
        if (themeColor) addSwatch(themeColor);

        if (!logoUrl) {
          const siteLogo = extractLogoFromHtml(html, res.url || websiteUrl);
          if (siteLogo) logoUrl = siteLogo;
        }

        const fontInfo = extractGoogleFont(html);
        if (fontInfo.titleFont && !titleFont) titleFont = fontInfo.titleFont;
        if (fontInfo.googleFontUrl && !googleFontUrl) googleFontUrl = fontInfo.googleFontUrl;

        for (const hex of extractBrandHexes(html)) {
          addSwatch(hex);
        }
      }
    } catch {
      // ignore unreachable website
    }
  }

  return {
    name,
    subtitle,
    logoUrl: logoUrl ?? null,
    titleFont,
    googleFontUrl,
    accentColor: swatches[0],
    swatches: swatches.slice(0, 5),
    websiteUrl,
    githubRepo,
    repoPath,
    sources,
  };
}
