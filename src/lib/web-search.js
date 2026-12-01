/**
 * Web search with fallback chain: Tavily → Serper → Brave.
 *
 * Each provider is used only when its API key is present in the environment.
 * Returns { provider, answer, results: [{ title, url, snippet }] } or null.
 */
const TIMEOUT_MS = 8000;

function withTimeout(promise) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  return { controller, timer, promise };
}

export function webSearchEnabled(env = process.env) {
  return Boolean(env.TAVILY_API_KEY || env.SERPER_API_KEY || env.BRAVE_SEARCH_API_KEY);
}

async function searchTavily(query, env) {
  const key = env.TAVILY_API_KEY;
  if (!key) return null;
  const { controller, timer } = withTimeout();
  try {
    const res = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        api_key: key,
        query,
        search_depth: 'basic',
        include_answer: true,
        max_results: 5,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    const results = (data.results || []).map((r) => ({
      title: r.title,
      url: r.url,
      snippet: r.content || r.snippet || '',
    }));
    return { provider: 'Tavily', answer: data.answer || '', results };
  } catch {
    clearTimeout(timer);
    return null;
  }
}

async function searchSerper(query, env) {
  const key = env.SERPER_API_KEY;
  if (!key) return null;
  const { controller, timer } = withTimeout();
  try {
    const res = await fetch('https://google.serper.dev/search', {
      method: 'POST',
      headers: { 'X-API-KEY': key, 'content-type': 'application/json' },
      body: JSON.stringify({ q: query, num: 5 }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    const results = (data.organic || []).map((r) => ({
      title: r.title,
      url: r.link,
      snippet: r.snippet || '',
    }));
    const answer = data.answerBox?.answer || data.answerBox?.snippet || '';
    return { provider: 'Serper', answer, results };
  } catch {
    clearTimeout(timer);
    return null;
  }
}

async function searchBrave(query, env) {
  const key = env.BRAVE_SEARCH_API_KEY;
  if (!key) return null;
  const { controller, timer } = withTimeout();
  try {
    const url = new URL('https://api.search.brave.com/res/v1/web/search');
    url.searchParams.set('q', query);
    url.searchParams.set('count', '5');
    const res = await fetch(url, {
      headers: { 'X-Subscription-Token': key, accept: 'application/json' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    const results = (data.web?.results || []).map((r) => ({
      title: r.title,
      url: r.url,
      snippet: r.description || '',
    }));
    return { provider: 'Brave', answer: '', results };
  } catch {
    clearTimeout(timer);
    return null;
  }
}

export async function webSearch(query, env = process.env) {
  const q = String(query || '').trim();
  if (!q) return null;
  // Tavily → Serper → Brave
  let result = await searchTavily(q, env);
  if (!result || (!result.answer && !result.results.length)) result = await searchSerper(q, env);
  if (!result || (!result.answer && !result.results.length)) result = await searchBrave(q, env);
  return result;
}

export function formatSearchContext(result) {
  if (!result) return '';
  const lines = [];
  if (result.answer) lines.push(`Answer: ${result.answer}`);
  for (const r of result.results.slice(0, 5)) {
    lines.push(`- ${r.title} (${r.url}): ${r.snippet}`);
  }
  return lines.join('\n');
}
