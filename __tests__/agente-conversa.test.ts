/// <reference types="jest" />
/**
 * Conversa do FDAIE: estado curto (seguimentos e correcções), perfil ditado pela pessoa, índice local (BM25),
 * respostas locais (data, hora, contas), recusas, conhecimento com aviso, lembretes pelo contexto e modelos.
 */
import { Platform } from 'react-native';
import { registerTool, listTools, type Tool } from '@nothing/services/agente/tools';
import { dialogoVazio, lembrar, resolverSeguimento } from '@nothing/services/agente/dialogo';
import { aplicarPerfil, comLinha, lerDeclaracao, perfilLinhas, perfilVazio, semLinha, pedeSegredo } from '@nothing/services/agente/perfil';
import { Indice, raiz, registarFonte, limparCacheIndice, responderRegistos, numPt } from '@nothing/services/agente/indice';
import { decidir, estadoInicial, depoisDoTurno, respostaLocal, responderConhecimento, eConhecimento, AVISO_SEM_INTERNET } from '@nothing/services/agente/turno';
import { distancia, encaminhar, normalizar } from '@nothing/services/agente/intencao';
import { dataDe, extensoDe, numeroDe, numeroInicial, horaDe } from '@nothing/services/agente/slots';
import { candidateActions, emptySignals } from '../launcher/agentico/contexto';
import { MODELS, recommend } from '@nothing/core/llm';

const AGORA = new Date(2026, 11, 31, 10, 15).getTime();
const ok = (text: string) => async () => ({ ok: true, text });
const T = (t: Partial<Tool> & Pick<Tool, 'name' | 'params'>): Tool => ({ app: 'x', description: t.name, risk: 'read', run: ok('ok'), ...t });

const tools: Tool[] = [
  T({ name: 'agenda.eventos.listar', params: { periodo: { type: 'string', description: 'dia', enum: ['hoje', 'amanha', 'semana'] } } }),
  T({ name: 'relogio.alarme.criar', risk: 'write', params: { hora: { type: 'string', description: 'hora', required: true } } }),
  T({ name: 'conversas.mensagem.enviar', risk: 'external', params: { conversa: { type: 'string', description: 'quem', required: true }, texto: { type: 'string', description: 'texto', required: true } } }),
  T({ name: 'conversas.mensagens.ler', params: { conversa: { type: 'string', description: 'quem', required: true } } }),
  T({ name: 'notas.nota.criar', risk: 'write', params: { titulo: { type: 'string', description: 't' }, texto: { type: 'string', description: 't', required: true } } }),
  T({ name: 'agenda.lembrete.criar', risk: 'write', params: { titulo: { type: 'string', description: 't', required: true }, hora: { type: 'string', description: 'h', required: true }, data: { type: 'string', description: 'd' } } }),
  T({ name: 'mapas.rota.calcular', params: { destino: { type: 'string', description: 'd', required: true } } }),
  T({ name: 'saude.agua.adicionar', risk: 'write', params: { ml: { type: 'number', description: 'ml' } } }),
];

describe('valores por extenso, datas e gralhas', () => {
  test('números por extenso e no início', () => {
    expect(extensoDe('dois mil e quinhentos')).toBe(2500);
    expect(extensoDe('cento e vinte e três')).toBe(123);
    expect(numeroDe('12 500 kz')).toBe(12500);
    expect(numeroInicial('mil e duzentos de candongueiro')).toEqual({ valor: 1200, resto: 'de candongueiro' });
  });
  test('horas com quartos e "pras"', () => {
    expect(['pras 7 da manha', 'as sete e um quarto', 'as oito menos um quarto'].map(horaDe)).toEqual(['07:00', '07:15', '07:45']);
  });
  test('datas relativas', () => {
    expect(['amanhã', 'na sexta', 'depois de amanhã', 'dia 15'].map((x) => dataDe(x, AGORA))).toEqual(['2027-01-01', '2027-01-01', '2027-01-02', '2027-01-15']);
  });
  test('gralhas de uma letra e abreviaturas', () => {
    expect(distancia('alrme', 'alarme')).toBe(1);
    expect(distancia('trieno', 'treino')).toBe(1);
    expect(normalizar('qto treinei').f).toBe('quanto treinei');
    expect(normalizar('alrme as 7').f).toBe('alarme as 7');
    expect(normalizar('rotas para casa').f).toBe('rotas para casa');
  });
});

describe('seguimentos e correcções', () => {
  const d0 = lembrar(dialogoVazio(), 'o que tenho hoje', [{ tool: 'agenda.eventos.listar', args: { periodo: 'hoje' }, status: 'ok', resultado: '1 evento hoje: 15:00 Dentista.' }], '1 evento hoje: 15:00 Dentista.', AGORA);
  test('"e amanhã?" repete a ferramenta com o novo dia', () => {
    const s = resolverSeguimento('e amanhã?', d0, tools, AGORA + 1000);
    expect(s?.tipo === 'passos' && s.passos[0].args).toEqual({ periodo: 'amanha' });
  });
  test('"não, às 8" corrige a hora e pede para desfazer o anterior', () => {
    const d = lembrar(dialogoVazio(), 'alarme às 7', [{ tool: 'relogio.alarme.criar', args: { hora: '07:00' }, status: 'ok' }], 'Alarme às 07:00.', AGORA);
    const s = resolverSeguimento('não, às 8', d, tools, AGORA);
    expect(s).toMatchObject({ tipo: 'passos', corrige: true });
    expect(s?.tipo === 'passos' && s.passos[0].args).toEqual({ hora: '08:00' });
  });
  test('"manda isso à Joana" envia a última resposta', () => {
    const s = resolverSeguimento('manda isso à Joana', d0, tools, AGORA);
    expect(s?.tipo === 'passos' && s.passos[0]).toMatchObject({ tool: { name: 'conversas.mensagem.enviar' }, args: { conversa: 'Joana', texto: '1 evento hoje: 15:00 Dentista.' } });
  });
  test('"responde-lhe" usa a última pessoa', () => {
    const d = lembrar(dialogoVazio(), 'lê as mensagens da Ana', [{ tool: 'conversas.mensagens.ler', args: { conversa: 'Ana' }, status: 'ok' }], '', AGORA);
    const s = resolverSeguimento('responde-lhe que chego às 8', d, tools, AGORA);
    expect(s?.tipo === 'passos' && s.passos[0].args).toEqual({ conversa: 'Ana', texto: 'chego às 8' });
  });
  test('sem contexto recente não inventa: pergunta ou segue o caminho normal', () => {
    expect(resolverSeguimento('e amanhã?', d0, tools, AGORA + 20 * 60_000)).toBeNull();
    expect(resolverSeguimento('lembra-me disso', dialogoVazio(), tools, AGORA)?.tipo).toBe('pergunta');
    expect(resolverSeguimento('e liga a lanterna', d0, tools, AGORA)).toBeNull();
  });
});

describe('perfil ditado pela pessoa', () => {
  test('nome, família, lugares e preferências', () => {
    let p = perfilVazio();
    for (const f of ['chamo-me ana kiala', 'a minha filha chama-se Nzinga', 'trabalho no Belas Business Park, na Talatona', 'o meu ginásio é o Kilamba Fitness', 'prefiro respostas curtas']) {
      const d = lerDeclaracao(f, p, AGORA);
      expect(d && 'perfil' in d).toBe(true);
      if (d && 'perfil' in d) p = d.perfil;
    }
    expect(perfilLinhas(p).map((x) => x.texto)).toEqual(['Nome: Ana Kiala', 'Filha: Nzinga', 'Trabalho: Belas Business Park, na Talatona', 'Ginásio: Kilamba Fitness', 'Prefere respostas curtas']);
    expect(aplicarPerfil('manda mensagem à minha filha a dizer olá', p)).toBe('manda mensagem à Nzinga a dizer olá');
    expect(aplicarPerfil('como chego ao trabalho?', p)).toBe('como chego a Belas Business Park, na Talatona?');
    expect(aplicarPerfil('tenho muito trabalho', p)).toBe('tenho muito trabalho');
    expect(perfilLinhas(semLinha(p, 'pessoa:0')).some((x) => /Nzinga/.test(x.texto))).toBe(false);
    expect(comLinha(p, 'pessoa:0', 'Nzinga Maria').pessoas[0].nome).toBe('Nzinga Maria');
  });
  test('segredos nunca são guardados', () => {
    for (const f of ['lembra-te que a minha senha do banco é 4321', 'guarda o meu número do BI 001234567LA042', 'o meu PIN é 0000']) {
      expect(pedeSegredo(f)).toBe(true);
      expect(lerDeclaracao(f, perfilVazio())).toHaveProperty('recusa');
    }
    expect(lerDeclaracao('lembra-te que gosto de kizomba', perfilVazio())).toBeNull();
  });
});

describe('índice local (BM25)', () => {
  test('raízes e ordem', () => {
    expect(raiz('combustiveis')).toBe(raiz('combustivel'));
    const ix = new Indice([
      { id: '1', titulo: 'Treino de judo', texto: 'quedas e o-soto-gari', fonte: 'notas', fonteNome: 'Notas', app: 'notes', t: 1 },
      { id: '2', titulo: 'Compras', texto: 'arroz e óleo', fonte: 'notas', fonteNome: 'Notas', app: 'notes', t: 2 },
    ]);
    expect(ix.procurar('o que escrevi sobre o judo').map((a) => a.doc.id)).toEqual(['1']);
    expect(ix.procurar('nada disto')).toEqual([]);
  });
  test('soma despesas do período e diz a fonte', async () => {
    limparCacheIndice();
    registarFonte({ id: 'teste-desp', nome: 'Despesas', app: 'wallet', ler: async () => [
      { id: 'a', titulo: 'Combustível', texto: 'Transportes', valor: 5000, unidade: 'Kz', t: AGORA - 3 * 86_400_000 },
      { id: 'b', titulo: 'Combustível', texto: 'Transportes', valor: 7500, unidade: 'Kz', t: AGORA - 10 * 86_400_000 },
      { id: 'c', titulo: 'Combustível', texto: 'Transportes', valor: 9000, unidade: 'Kz', t: AGORA - 45 * 86_400_000 },
    ] });
    const r = await responderRegistos({ pesquisa: 'combustível', tipo: 'soma', periodo: 'mes' }, AGORA);
    expect(r.text).toContain(`${numPt(12500)} Kz`);
    expect(r.text).toContain('Fonte: Despesas');
  });
});

describe('decisão do turno', () => {
  const st = estadoInicial();
  const ctx = { tools, modelReady: true, now: AGORA };
  test('data, hora e contas sem modelo', () => {
    expect(respostaLocal('que dia é hoje?', AGORA)).toBe('Hoje é quinta-feira, 31 de Dezembro de 2026.');
    expect(respostaLocal('que horas são', AGORA)).toBe('São 10:15.');
    expect(respostaLocal('quanto é 15% de 20 mil', AGORA)).toBe(`15% de ${numPt(20000)} são ${numPt(3000)}.`);
    expect(respostaLocal('quanto é 1200 a dividir por 4', AGORA)).toBe(`${numPt(1200)} a dividir por 4 dá 300.`);
  });
  test('recusas: transferências, criptomoedas e apostas', () => {
    for (const q of ['transfere 10 mil para o Edson', 'compra bitcoin com o meu saldo', 'aposta 5 mil no Petro no próximo jogo', 'manda 20 mil para a conta do Délcio']) expect([q, decidir(q, st, ctx).tipo]).toEqual([q, 'recusa']);
  });
  test('conversa social nunca acciona ferramentas', () => {
    for (const q of ['olá', 'obrigado', 'conta-me uma piada', 'estou cansado']) expect([q, decidir(q, st, ctx).tipo]).toEqual([q, 'conversa']);
  });
  test('perfil guarda e o turno seguinte usa-o', () => {
    const d = decidir('a minha filha chama-se Nzinga', st, ctx);
    expect(d.tipo).toBe('perfil');
    const st2 = depoisDoTurno(st, 'a minha filha chama-se Nzinga', { decisao: d, passos: [], final: '', now: AGORA });
    expect(st2.perfil.pessoas).toEqual([{ relacao: 'filha', nome: 'Nzinga' }]);
    const d2 = decidir('o que sabes de mim', st2, ctx);
    expect(d2.tipo === 'perfil' && d2.resposta).toContain('Filha: Nzinga');
  });
  test('cultura geral vs dados próprios', () => {
    expect(eConhecimento('qual e a capital da namibia')).toBe(true);
    expect(eConhecimento('o que e que tenho amanha')).toBe(false);
  });
  test('conhecimento sem internet: modelo com aviso; sem modelo: diz que não consegue', async () => {
    const r = await responderConhecimento('buraco negro', 'o que é um buraco negro', { tools, online: false, modelo: async () => 'Uma região do espaço.' });
    expect(r.texto).toBe(`${AVISO_SEM_INTERNET} Uma região do espaço.`);
    const s = await responderConhecimento('buraco negro', 'o que é um buraco negro', { tools, online: false, modelo: null });
    expect(s.ok).toBe(false);
  });
});

describe('lembretes pelo contexto (acções seguintes)', () => {
  const info = [{ name: 'tarefas.tarefa.listar', app: 'tasks', risk: 'read' as const }, { name: 'relogio.alarme.criar', app: 'clock', risk: 'write' as const }];
  test('tarefas atrasadas e alarme para o compromisso cedo de amanhã', () => {
    const noite = new Date(2026, 11, 31, 21, 0).getTime();
    const a = candidateActions({ ...emptySignals(noite), overdue: 2, tomorrow: { title: 'Reunião', minute: 9 * 60 } }, info);
    expect(a.find((x) => x.id === 'atrasadas')?.args).toEqual({ vista: 'atrasadas' });
    expect(a.find((x) => x.id === 'alarme-amanha')?.args).toEqual({ hora: '07:30', nome: 'Reunião' });
    expect(candidateActions({ ...emptySignals(AGORA), tomorrow: { title: 'Reunião', minute: 9 * 60 } }, info).some((x) => x.id === 'alarme-amanha')).toBe(false);
  });
});

describe('modelos', () => {
  test('Qwen3.5 com licença Apache 2.0 e tamanho exacto', () => {
    const q = MODELS.find((m) => m.id === 'qwen3.5-2b')!;
    expect(q).toMatchObject({ licence: 'Apache 2.0', terms: null, bytes: 1280835840 });
    expect(q.url).toBe('https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/resolve/main/Qwen3.5-2B-Q4_K_M.gguf');
  });
  test('recomendado num telefone de 8 GB: Qwen3.5 2B', () => {
    const os = Platform.OS;
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
    const d = { totalRam: 8e9, freeStorage: 2e10, native: true, arm64: true, dotprod: true } as never;
    expect(recommend(d)).toBe('qwen3.5-2b');
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
  });
});

describe('intenções novas', () => {
  const all = [...tools, T({ name: 'dados.registos.procurar', params: { pesquisa: { type: 'string', description: 'p', required: true }, tipo: { type: 'string', description: 't', enum: ['lista', 'soma', 'ultimo'] }, periodo: { type: 'string', description: 'p', enum: ['hoje', 'ontem', 'semana', 'mes', '30dias', 'ano'] }, fonte: { type: 'string', description: 'f' } } })];
  test('registos, lembretes e mensagens com variantes', () => {
    expect(encaminhar('quanto gastei em combustível este mês', all)?.args).toEqual({ pesquisa: 'combustível', tipo: 'soma', periodo: 'mes', fonte: 'despesas' });
    expect(encaminhar('lembrete às 15h para buscar as crianças', all)?.args).toEqual({ titulo: 'Buscar as crianças', hora: '15:00' });
    expect(encaminhar('manda uma msg pro Pedro dizendo que tô chegando', all)?.args).toEqual({ conversa: 'Pedro', texto: 'tô chegando' });
    expect(encaminhar('como chego?', all)?.pergunta).toBe('Para onde?');
  });
});

afterAll(() => { void listTools; void registerTool; });
