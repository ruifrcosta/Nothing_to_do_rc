#!/usr/bin/env python3
"""Verifica as APIs públicas que o NOTHING usa, com pedidos iguais aos da app.

Corre no GitHub Actions (workflow Verificar APIs). Escreve o resultado numa anotação
e no resumo da execução. Sai com erro se alguma fonte essencial falhar.
"""
import json
import os
import time
import urllib.parse
import urllib.request
from datetime import date

AGENT = 'NOTHING/1.0 (github.com/ruifrcosta/Nothing_to_do_rc)'
q = urllib.parse.urlencode
hoje = date.today()

CASOS = [
    ('Música: Radio Browser, Angola', f'https://all.api.radio-browser.info/json/stations/search?{q({"countrycode": "AO", "hidebroken": "true", "order": "clickcount", "reverse": "true", "limit": 40})}', lambda d: len(d)),
    ('Música: Radio Browser, kizomba', f'https://all.api.radio-browser.info/json/stations/search?{q({"tag": "kizomba", "hidebroken": "true", "limit": 40})}', lambda d: len(d)),
    ('Streaming: Internet Archive', 'https://archive.org/advancedsearch.php?' + q({'q': 'collection:(feature_films) AND mediatype:(movies) AND (licenseurl:*publicdomain* OR licenseurl:*creativecommons*)', 'fl[]': 'identifier', 'rows': 30, 'output': 'json', 'sort[]': 'downloads desc'}) + '&fl[]=title&fl[]=year&fl[]=licenseurl', lambda d: len(d['response']['docs'])),
    ('Streaming: TVmaze', f'https://api.tvmaze.com/search/shows?{q({"q": "friends"})}', lambda d: len(d)),
    ('Treino: wger', 'https://wger.de/api/v2/exerciseinfo/?limit=40&offset=0', lambda d: len(d['results'])),
    ('Leitura: Gutendex', f'https://gutendex.com/books/?{q({"languages": "pt"})}', lambda d: len(d['results'])),
    ('Leitura: Wikipedia pt', 'https://pt.wikipedia.org/api/rest_v1/page/random/summary', lambda d: 1 if d.get('title') else 0),
    ('Bíblia: bible-api arc1911', 'https://bible-api.com/data/arc1911/JHN/3', lambda d: len(d.get('verses', []))),
    ('Mapas: Open-Meteo', f'https://api.open-meteo.com/v1/forecast?{q({"latitude": -8.8383, "longitude": 13.2344, "current": "temperature_2m,weather_code", "timezone": "auto"})}', lambda d: 1 if 'current' in d else 0),
    ('Mapas: Nominatim', f'https://nominatim.openstreetmap.org/search?{q({"q": "farmácia Luanda", "format": "jsonv2", "limit": 10})}', lambda d: len(d)),
    ('Notícias: Wikipedia destaques', f'https://en.wikipedia.org/api/rest_v1/feed/featured/{hoje:%Y/%m/%d}', lambda d: len(d.get('news', []))),
    ('Notícias: Hacker News', 'https://hacker-news.firebaseio.com/v0/topstories.json', lambda d: len(d)),
    ('Notícias: Spaceflight News', 'https://api.spaceflightnewsapi.net/v4/articles/?limit=20', lambda d: len(d['results'])),
    ('Motivação: ZenQuotes', 'https://zenquotes.io/api/today', lambda d: len(d)),
    ('Música: Internet Archive netlabels', 'https://archive.org/advancedsearch.php?' + q({'q': 'mediatype:(audio) AND collection:(netlabels) AND (licenseurl:*creativecommons* OR licenseurl:*publicdomain*)', 'rows': 30, 'output': 'json', 'sort[]': 'downloads desc'}) + '&fl[]=identifier&fl[]=title', lambda d: len(d['response']['docs'])),
    ('Podcasts: iTunes Search', f'https://itunes.apple.com/search?{q({"media": "podcast", "limit": 30, "term": "Angola", "country": "PT"})}', lambda d: len([x for x in d['results'] if x.get('feedUrl')])),
    ('Audiolivros: LibriVox', f'https://librivox.org/api/feed/audiobooks/?{q({"format": "json", "limit": 10, "extended": 1})}', lambda d: len(d.get('books', []))),
    ('Histórias: LibriVox infantil', f'https://librivox.org/api/feed/audiobooks/?{q({"format": "json", "limit": 10, "extended": 1, "genre": "Children\'s Fiction"})}', lambda d: len(d.get('books', []))),
    ('Treino: free-exercise-db', 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json', lambda d: len(d)),
    ('APIs: catálogo public-apis', 'https://raw.githubusercontent.com/public-apis/public-apis/master/README.md', None),
]


def correr():
    linhas, falhas = [], []
    for nome, url, contar in CASOS:
        t0 = time.time()
        try:
            req = urllib.request.Request(url, headers={'User-Agent': AGENT, 'Api-User-Agent': AGENT, 'Accept': 'application/json'})
            with urllib.request.urlopen(req, timeout=20) as r:
                corpo = r.read()
                estado = r.status
            ms = int((time.time() - t0) * 1000)
            n = contar(json.loads(corpo)) if contar else len(corpo)
            ok = estado == 200 and n > 0
            linhas.append(f'{"OK" if ok else "VAZIO"} | {nome} | HTTP {estado} | {n} itens | {ms} ms')
            if not ok:
                falhas.append(nome)
        except Exception as e:
            ms = int((time.time() - t0) * 1000)
            linhas.append(f'FALHA | {nome} | {type(e).__name__}: {str(e)[:120]} | {ms} ms')
            falhas.append(nome)
    return linhas, falhas


if __name__ == '__main__':
    linhas, falhas = correr()
    texto = '\n'.join(linhas)
    print(texto)
    resumo = os.environ.get('GITHUB_STEP_SUMMARY')
    if resumo:
        with open(resumo, 'a') as f:
            f.write('## Verificação das APIs\n\n```\n' + texto + '\n```\n')
    msg = texto.replace('%', '%25').replace('\r', '').replace('\n', '%0A')
    print(f'::notice title=Verificação das APIs::{msg}')
