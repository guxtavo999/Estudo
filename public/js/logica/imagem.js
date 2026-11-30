// Redução de imagens antes do envio: o lado maior vai até `max` px, mantendo a proporção.
// Imagem já menor que o limite não é ampliada.

export class ImagemIlegivel extends Error {}

export function medidasReduzidas(largura, altura, max = 1600) {
  const maior = Math.max(largura, altura);
  if (maior <= max) return { largura, altura };
  const escala = max / maior;
  return {
    largura: Math.round(largura * escala),
    altura: Math.round(altura * escala),
  };
}

// Decodifica respeitando a orientação EXIF. Se a opção não existir ou falhar, tenta <img>.
// Devolve a fonte desenhável e a função que a libera.
async function decodificar(arquivo) {
  try {
    const bitmap = await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
    return { origem: bitmap, largura: bitmap.width, altura: bitmap.height, liberar: () => bitmap.close() };
  } catch {
    // Navegador sem a opção de orientação, ou formato que só o <img> lê.
  }
  const url = URL.createObjectURL(arquivo);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { origem: img, largura: img.naturalWidth, altura: img.naturalHeight, liberar: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    throw new ImagemIlegivel('Não foi possível decodificar a imagem.');
  }
}

// Desenha num canvas reduzido e devolve um JPEG (qualidade 0.85). Libera a fonte no fim.
export async function reduzirImagem(arquivo) {
  const { origem, largura: larguraOriginal, altura: alturaOriginal, liberar } = await decodificar(arquivo);
  try {
    const { largura, altura } = medidasReduzidas(larguraOriginal, alturaOriginal);
    const canvas = new OffscreenCanvas(largura, altura);
    canvas.getContext('2d').drawImage(origem, 0, 0, largura, altura);
    return await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
  } finally {
    liberar();
  }
}
