// Classifica o conteúdo colado no baú: vídeo do YouTube, outro link ou dica em texto.

const PADRAO_URL = /https?:\/\/\S+/i;

function limparFinal(url) {
  // Tira pontuação colada no fim da URL (ex.: "...artigo.").
  return url.replace(/[.,;:!?)\]]+$/, '');
}

function idDoYoutube(u) {
  const host = u.hostname.replace(/^www\./, '').replace(/^m\./, '');
  if (host === 'youtu.be') return u.pathname.split('/')[1] || '';
  if (host === 'youtube.com') {
    if (u.pathname === '/watch') return u.searchParams.get('v') || '';
    const m = /^\/shorts\/([^/]+)/.exec(u.pathname);
    if (m) return m[1];
  }
  return '';
}

export function detectarTipo(texto) {
  const achado = PADRAO_URL.exec(String(texto ?? ''));
  if (!achado) return { tipo: 'dica' };

  const url = limparFinal(achado[0]);
  let u;
  try {
    u = new URL(url);
  } catch {
    return { tipo: 'link', url };
  }

  const videoId = idDoYoutube(u);
  if (videoId) return { tipo: 'video', url, videoId };
  return { tipo: 'link', url };
}
