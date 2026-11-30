// Tela Matéria: cabeçalho (nome, cor, apagar) e lista de assuntos com contagem de notas e prints.
import * as db from '../dados/db.js';
import { salvar, apagar, aoMudar } from '../dados/sync.js';
import { el, corSegura, plural } from '../ui/dom.js';
import { aviso } from '../ui/aviso.js';
import { diaLocal } from './inicio-dados.js';

export const id = 'materia';

const vivos = (lista) => lista.filter((l) => l.apagado_em == null);

export async function montar(alvo, params = {}) {
  let ativo = true;
  let versao = 0;

  async function carregar() {
    const [materias, assuntos, notas, prints] = await Promise.all(
      ['materias', 'assuntos', 'notas', 'prints'].map((e) => db.todos(e)),
    );
    return { materias: vivos(materias), assuntos: vivos(assuntos), notas: vivos(notas), prints: vivos(prints) };
  }

  async function desenhar() {
    const minha = ++versao;
    const dados = await carregar();
    if (!ativo || minha !== versao || (params.vigente && !params.vigente())) return;

    const materia = dados.materias.find((m) => m.id === params.id);
    if (!materia) {
      alvo.replaceChildren(el('p', { classe: 'vazio', texto: 'Matéria não encontrada.' }));
      return;
    }
    const assuntos = dados.assuntos
      .filter((a) => a.materia_id === materia.id)
      .sort((a, b) => (a.criado_em ?? 0) - (b.criado_em ?? 0));

    const cartaAssunto = (a) => {
      const notas = dados.notas.filter((n) => n.assunto_id === a.id);
      const prints = dados.prints.filter((p) => p.assunto_id === a.id);
      return el('a', { classe: 'mat-assunto', href: `#assunto/${encodeURIComponent(a.id)}` }, [
        el('h3', { texto: a.titulo || 'Sem título' }),
        el('p', { texto: `${plural(notas.length, 'nota', 'notas')}, ${plural(prints.length, 'print', 'prints')}` }),
      ]);
    };

    const nome = el('input', {
      classe: 'mat-nome', type: 'text', value: materia.nome, maxlength: '120',
      'aria-label': 'Nome da matéria',
    });
    nome.addEventListener('change', () => {
      const novo = nome.value.trim();
      if (!novo) { nome.value = materia.nome; return; }
      salvar('materias', { id: materia.id, nome: novo }).catch(() => aviso('Não foi possível renomear.', 'erro'));
    });

    const cor = el('input', { type: 'color', value: corSegura(materia.cor), 'aria-label': 'Cor da matéria' });
    cor.addEventListener('change', () => {
      salvar('materias', { id: materia.id, cor: cor.value }).catch(() => aviso('Não foi possível trocar a cor.', 'erro'));
    });

    const novoAssunto = el('button', { classe: 'btn-sec', type: 'button', texto: 'Novo assunto', onclick: () => criarAssunto(materia.id) });
    const apagarMateria = el('button', { classe: 'btn-sec perigo', type: 'button', texto: 'Apagar matéria', onclick: () => apagarSeVazia(materia, assuntos.length) });

    alvo.replaceChildren(
      el('div', { classe: 'cab-mat' }, [
        el('div', { classe: 'cab-mat-texto' }, [
          el('p', { classe: 'oi', texto: 'Matéria' }),
          el('div', { classe: 'mat-titulo' }, [cor, nome]),
        ]),
        el('div', { classe: 'acoes' }, [novoAssunto, apagarMateria]),
      ]),
      assuntos.length
        ? el('div', { classe: 'grade-assuntos' }, assuntos.map(cartaAssunto))
        : el('p', { classe: 'vazio', texto: 'Nenhum assunto ainda. Crie o primeiro com "Novo assunto".' }),
    );
  }

  async function criarAssunto(materiaId) {
    try {
      const linha = await salvar('assuntos', { materia_id: materiaId, titulo: 'Novo assunto', etiquetas: '[]' });
      await salvar('atividade', { id: diaLocal(new Date()) }).catch(() => {});
      location.hash = `#assunto/${encodeURIComponent(linha.id)}`;
    } catch {
      aviso('Não foi possível criar o assunto.', 'erro');
    }
  }

  async function apagarSeVazia(materia, quantosAssuntos) {
    if (quantosAssuntos > 0) {
      aviso('Apague ou mova os assuntos antes de apagar a matéria.', 'erro');
      return;
    }
    if (!window.confirm(`Apagar a matéria "${materia.nome}"? Essa ação não pode ser desfeita.`)) return;
    try {
      await apagar('materias', materia.id);
      location.hash = '#inicio';
    } catch {
      aviso('Não foi possível apagar a matéria.', 'erro');
    }
  }

  await desenhar();
  const parar = aoMudar(() => desenhar());
  return () => {
    ativo = false;
    parar();
  };
}
