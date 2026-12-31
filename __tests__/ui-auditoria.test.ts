/**
 * Sistema de desenho (docs/COMPONENTES.md): os ecrãs não escrevem cores, letras nem espaços fora da escala.
 * Corre scripts/ui-auditoria.mjs e compara com a lista de permitidos, que só pode descer.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { valorNaPista } from '@nothing/ui/componentes/Deslizador';
import { _anfitriao, alerta, filaDeDialogos, tirarDaFila } from '@nothing/ui/componentes/Dialogo';
import { ESPACO, LETRA, TOQUE } from '@nothing/ui/componentes/tokens';

const ROOT = join(__dirname, '..');
type Contagem = { cor: number; letra: number; espaco: number };
type Resultado = { total: Contagem; excessos: { ficheiro: string; tipo: string; tem: number; permitido: number }[]; porFicheiro: Record<string, Contagem> };

function auditar(): Resultado {
  const out = execFileSync('node', [join(ROOT, 'scripts', 'ui-auditoria.mjs'), '--json'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).toString();
  // O processo sai com 1 quando há excessos: execFileSync lança e o teste falha com a mensagem do script.
  return JSON.parse(out);
}

describe('auditoria da interface', () => {
  const res = (() => {
    try { return auditar(); }
    catch (e) { const so = (e as { stdout?: string }).stdout; return so ? JSON.parse(so) as Resultado : null; }
  })();

  it('nenhum ecrã passa do permitido (cores, letras e espaços fora da escala)', () => {
    expect(res).not.toBeNull();
    expect(res!.excessos).toEqual([]);
  });

  it('confirmações pelo diálogo do sistema de desenho (alerta), não pelo Alert do Android', () => {
    const lista = JSON.parse(readFileSync(join(ROOT, 'scripts', 'ui-auditoria-permitidos.json'), 'utf8')) as Record<string, unknown> & { _emCurso?: string[] };
    const emCurso = lista._emCurso ?? [];
    const andar = (d: string): string[] => readdirSync(join(ROOT, d), { withFileTypes: true })
      .flatMap((e) => (e.isDirectory() ? (e.name === 'node_modules' ? [] : andar(`${d}/${e.name}`)) : /\.tsx?$/.test(e.name) ? [`${d}/${e.name}`] : []));
    const comAlert = ['apps', 'launcher', 'packages/services'].flatMap(andar)
      .filter((f) => !emCurso.some((p) => f.startsWith(p)) && !(f in lista))
      .filter((f) => /\bAlert\.alert\(/.test(readFileSync(join(ROOT, f), 'utf8')));
    expect(comAlert).toEqual([]);
  });

  it('a lista de permitidos fica pequena (só trabalhos em curso)', () => {
    const lista = JSON.parse(readFileSync(join(ROOT, 'scripts', 'ui-auditoria-permitidos.json'), 'utf8')) as Record<string, unknown>;
    expect(Object.keys(lista).filter((f) => !f.startsWith('_')).length).toBeLessThanOrEqual(16);
  });
});

describe('biblioteca de componentes', () => {
  const dir = join(ROOT, 'packages', 'ui', 'componentes');
  const ficheiros = readdirSync(dir).filter((f) => f.endsWith('.tsx') || f.endsWith('.ts'));

  it('cada componente tem o seu ficheiro e o índice exporta todos', () => {
    const indice = readFileSync(join(dir, 'index.ts'), 'utf8');
    for (const f of ficheiros) {
      if (f === 'index.ts' || f === 'contexto.ts') continue;
      expect(indice).toContain(`'./${f.replace(/\.tsx?$/, '')}'`);
    }
  });

  it('nenhum componente escreve o nome de uma letra (vem sempre do tema)', () => {
    for (const f of ficheiros) {
      const src = readFileSync(join(dir, f), 'utf8');
      expect({ f, letra: /fontFamily\s*:\s*['"`]/.test(src) }).toEqual({ f, letra: false });
    }
  });

  it('o kit antigo só reexporta a biblioteca', () => {
    const kit = readFileSync(join(ROOT, 'packages', 'ui', 'kit.tsx'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').trim();
    expect(kit).toBe("export * from './componentes';");
  });

  it('escala de espaços de 4 pontos, letra por nome e alvo de toque de 48', () => {
    expect(Object.values(ESPACO).every((v) => v <= 2 || v % 4 === 0)).toBe(true);
    expect(LETRA.corpo).toBe(16);
    expect(TOQUE).toBe(48);
  });

  it('deslizador: posição na pista para valor, com passo e limites', () => {
    expect(valorNaPista(0, 200, 0, 10, 1)).toBe(0);
    expect(valorNaPista(200, 200, 0, 10, 1)).toBe(10);
    expect(valorNaPista(99, 200, 0, 10, 1)).toBe(5);
    expect(valorNaPista(-50, 200, 0, 10, 1)).toBe(0);
    expect(valorNaPista(500, 200, -12, 12, 0.5)).toBe(12);
    expect(valorNaPista(50, 200, 0, 1, 0.05)).toBe(0.25);
    expect(valorNaPista(10, 0, 3, 9, 1)).toBe(3);
  });

  it('diálogos em fila: um de cada vez, pela ordem, e o botão escolhido corre', () => {
    _anfitriao(1);
    const corridas: string[] = [];
    alerta('Apagar a nota?', 'Não pode ser desfeito.', [{ text: 'Cancelar', style: 'cancel' }, { text: 'Apagar', style: 'destructive', onPress: () => corridas.push('apagar') }]);
    alerta('Guardado');
    const fila = filaDeDialogos();
    expect(fila.map((p) => p.title)).toEqual(['Apagar a nota?', 'Guardado']);
    expect(fila[1].buttons).toEqual([{ text: 'OK' }]);
    fila[0].buttons[1].onPress?.();
    tirarDaFila(fila[0].id);
    tirarDaFila(fila[1].id);
    expect(corridas).toEqual(['apagar']);
    expect(filaDeDialogos()).toEqual([]);
    _anfitriao(-1);
  });
});
