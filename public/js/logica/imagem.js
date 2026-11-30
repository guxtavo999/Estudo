// Redução de imagens antes do envio: o lado maior vai até `max` px, mantendo a proporção.
// Imagem já menor que o limite não é ampliada.

export function medidasReduzidas(largura, altura, max = 1600) {
  const maior = Math.max(largura, altura);
  if (maior <= max) return { largura, altura };
  const escala = max / maior;
  return {
    largura: Math.round(largura * escala),
    altura: Math.round(altura * escala),
  };
}

// Desenha o arquivo num canvas reduzido e devolve um JPEG (qualidade 0.85).
export async function reduzirImagem(arquivo) {
  const origem = await createImageBitmap(arquivo);
  const { largura, altura } = medidasReduzidas(origem.width, origem.height);
  const canvas = new OffscreenCanvas(largura, altura);
  canvas.getContext('2d').drawImage(origem, 0, 0, largura, altura);
  origem.close?.();
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
}
