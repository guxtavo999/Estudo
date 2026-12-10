// Regras do cliente para PDFs anexados a um assunto. O servidor confere tudo de novo: isto só poupa o envio.
export const LIMITE_BYTES = 10 * 1024 * 1024;

// Mensagem de erro (pt-BR) ou null se o arquivo pode ser enviado.
// Alguns navegadores deixam `type` vazio: nesse caso vale a extensão.
export function erroDoPdf(arquivo) {
  const ehPdf = arquivo.type === 'application/pdf' || (!arquivo.type && /\.pdf$/i.test(arquivo.name));
  if (!ehPdf) return 'Envie um arquivo PDF.';
  if (arquivo.size > LIMITE_BYTES) return 'O PDF passou de 10 MB.';
  return null;
}

// "850 KB" abaixo de 1 MB (arquivo não vazio nunca mostra 0), "2,3 MB" a partir daí.
export function formatarTamanho(bytes) {
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1).replace('.', ',') + ' MB';
  return (bytes > 0 ? Math.max(1, Math.round(bytes / 1024)) : 0) + ' KB';
}
