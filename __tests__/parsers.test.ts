/// <reference types="jest" />
import { parseRef } from '../src/modules/bible/books';
import { fromIntent, hostOf, toUrl } from '../src/modules/browser/engine';
import { guessProvider, guessServers } from '../src/modules/mail/providers';
import { addressList, htmlToText, initials, sizeLabel } from '../src/modules/mail/store';
import { licenceLabel, looksEnglish, seconds, stripHtml, subjects } from '../src/modules/streaming/sources';
import { htmlParagraphs } from '../src/modules/reading/sources';
import { qs } from '../src/core/http';

describe('Bíblia: referências', () => {
  test('livro, capítulo e versículo', () => {
    expect(parseRef('João 3:16')).toMatchObject({ chapter: 3, verse: 16 });
    expect(parseRef('joao 3:16')?.book[0]).toBe('João');
    expect(parseRef('Salmos 23')).toMatchObject({ chapter: 23, verse: undefined });
    expect(parseRef('1 João 1')?.book[0]).toBe('1 João');
    expect(parseRef('1joao 1')?.book[0]).toBe('1 João');
  });
  test('capítulo acima do último fica no último', () => {
    expect(parseRef('Judas 9')?.chapter).toBe(1);
  });
  test('texto sem referência', () => {
    expect(parseRef('olá')).toBeNull();
    expect(parseRef('Xyz 3')).toBeNull();
  });
});

describe('Navegador: endereços', () => {
  test('endereço, IP ou pesquisa', () => {
    expect(toUrl('')).toBe('about:blank');
    expect(toUrl('https://a.ao/x')).toBe('https://a.ao/x');
    expect(toUrl('jornaldeangola.ao')).toBe('https://jornaldeangola.ao');
    expect(toUrl('192.168.1.1:8080')).toBe('http://192.168.1.1:8080');
    expect(toUrl('tempo em luanda')).toBe('https://duckduckgo.com/?q=tempo%20em%20luanda&kl=pt-pt');
    expect(toUrl('judo', 'google')).toContain('https://www.google.com/search?q=judo');
  });
  test('domínio sem www', () => {
    expect(hostOf('https://www.exemplo.ao/a?b')).toBe('exemplo.ao');
    expect(hostOf('sem esquema')).toBe('sem esquema');
  });
  test('intent do Android com alternativa web', () => {
    const r = fromIntent('intent://scan/#Intent;scheme=zxing;package=com.x;S.browser_fallback_url=https%3A%2F%2Fexemplo.ao;end');
    expect(r).toEqual({ app: 'zxing://scan/', fallback: 'https://exemplo.ao' });
    expect(fromIntent('intent://x#Intent;scheme=y;S.browser_fallback_url=javascript%3Aalert(1);end').fallback).toBeNull();
    expect(fromIntent('https://a')).toEqual({ app: null, fallback: null });
  });
});

describe('Correio', () => {
  test('fornecedor pelo domínio', () => {
    expect(guessProvider('ana@gmail.com')).toBe('gmail');
    expect(guessProvider('ana@yahoo.com.br')).toBe('yahoo');
    expect(guessProvider('ana@empresa.ao')).toBeNull();
    expect(guessProvider('sem-arroba')).toBeNull();
    expect(guessServers('ana@empresa.ao')).toEqual({ imapHost: 'imap.empresa.ao', smtpHost: 'smtp.empresa.ao' });
  });
  test('HTML para texto', () => {
    expect(htmlToText('<style>p{}</style><p>Olá&nbsp;Ana</p><p>A &amp; B&#33;</p>')).toBe('Olá Ana\nA & B!');
  });
  test('tamanhos e iniciais', () => {
    expect(sizeLabel(500)).toBe('500 B');
    expect(sizeLabel(2048)).toBe('2 KB');
    expect(sizeLabel(5 * 1024 * 1024 + 100000)).toBe('5,1 MB');
    expect(initials({ name: 'Rui Costa', address: 'r@x.ao' })).toBe('RC');
    expect(initials(null)).toBe('?');
  });
  test('lista de endereços sem repetidos nem a própria conta', () => {
    expect(addressList([{ name: '', address: 'A@x.ao' }, { name: '', address: 'a@x.ao' }, { name: '', address: 'eu@x.ao' }], ['EU@x.ao'])).toBe('A@x.ao');
  });
});

describe('Filmes e séries: texto', () => {
  test('durações', () => {
    expect(seconds('1:23:45')).toBe(5025);
    expect(seconds('12:05')).toBe(725);
    expect(seconds('83 min')).toBe(4980);
    expect(seconds(90)).toBe(90);
    expect(seconds(undefined)).toBe(0);
    expect(seconds('?')).toBe(0);
  });
  test('licença', () => {
    expect(licenceLabel('http://creativecommons.org/publicdomain/mark/1.0/')).toBe('Domínio público');
    expect(licenceLabel('https://creativecommons.org/licenses/by/4.0/')).toBe('Creative Commons');
    expect(licenceLabel(undefined)).toBe('');
  });
  test('géneros em português e sem repetidos', () => {
    expect(subjects('Comedy; noir; Film Noir; desconhecido')).toEqual(['Comédia', 'Film noir']);
  });
  test('detecção de inglês e HTML', () => {
    expect(looksEnglish('The man and his dog went to the city with her')).toBe(true);
    expect(looksEnglish('O homem e o cão foram para a cidade com ela')).toBe(false);
    expect(stripHtml('<b>A</b>&amp;<i>B</i>')).toBe('A & B');
  });
});

describe('Leitura: parágrafos', () => {
  test('blocos e versos, sem notas nem scripts', () => {
    const html = '<script>x</script><p>As armas e os barões<br>assinalados</p><p>Que da ocidental<sup class="reference">[1]</sup> praia</p><table><tr><td>t</td></tr></table>';
    expect(htmlParagraphs(html)).toEqual(['As armas e os barões\nassinalados', 'Que da ocidental praia']);
  });
});

describe('qs', () => {
  test('omite vazios e codifica', () => {
    expect(qs({ q: 'rádio nacional', limit: 10, vazio: '', nada: undefined })).toBe('q=r%C3%A1dio%20nacional&limit=10');
  });
});
