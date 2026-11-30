// Protótipo visual: navegação entre telas e interações principais.
const ir = (tela) => {
  document.body.dataset.tela = tela;
  document.querySelectorAll('[data-ir]').forEach(b => {
    const on = b.dataset.ir === tela;
    b.classList.toggle('ativa', on && b.classList.contains('aba') && b === document.querySelector('.aba[data-ir="'+tela+'"]'));
    b.classList.toggle('on', on && !b.classList.contains('aba'));
  });
  window.scrollTo(0, 0);
};
document.querySelectorAll('[data-ir]').forEach(b => b.addEventListener('click', () => ir(b.dataset.ir)));
document.querySelectorAll('[data-pilha]').forEach(p => p.addEventListener('click', () => p.closest('.assunto').classList.toggle('aberto')));
document.getElementById('flash').addEventListener('click', e => e.currentTarget.classList.toggle('virada'));
const veu = document.getElementById('veu');
document.querySelectorAll('[data-busca]').forEach(b => b.addEventListener('click', () => document.body.classList.add('buscando')));
veu.addEventListener('click', e => { if (e.target === veu) document.body.classList.remove('buscando'); });
addEventListener('keydown', e => {
  if (e.ctrlKey && e.key.toLowerCase() === 'k') { e.preventDefault(); document.body.classList.add('buscando'); }
  if (e.key === 'Escape') document.body.classList.remove('buscando');
});

// Estado inicial pelo endereço, usado para tirar as prints: telas.html#materia+aberto
const [tela, ...extras] = location.hash.slice(1).split('+');
if (tela) { ir(tela); document.body.classList.add('estatico'); }
if (extras.includes('aberto')) document.getElementById('a1').classList.add('aberto');
if (extras.includes('virada')) document.getElementById('flash').classList.add('virada');
if (extras.includes('busca')) document.body.classList.add('buscando');
