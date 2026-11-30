// Criação de elementos sem innerHTML: todo texto vindo do banco entra por textContent.

export function el(tag, atributos = {}, filhos = []) {
  const no = document.createElement(tag);
  for (const [nome, valor] of Object.entries(atributos)) {
    if (valor === undefined || valor === null || valor === false) continue;
    if (nome === 'texto') no.textContent = valor;
    else if (nome === 'classe') no.className = valor;
    else if (nome === 'estilo') no.setAttribute('style', valor);
    else if (nome.startsWith('on') && typeof valor === 'function') no.addEventListener(nome.slice(2), valor);
    else no.setAttribute(nome, valor === true ? '' : String(valor));
  }
  for (const f of [].concat(filhos)) {
    if (f === undefined || f === null || f === false) continue;
    no.append(f instanceof Node ? f : document.createTextNode(String(f)));
  }
  return no;
}

// Cor vinda do banco: só entra em style se for hexadecimal.
export const corSegura = (c, reserva = '#a9acdc') =>
  typeof c === 'string' && /^#[0-9a-f]{3,8}$/i.test(c) ? c : reserva;

export const plural = (n, um, varios) => (n === 1 ? `${n} ${um}` : `${n} ${varios}`);
