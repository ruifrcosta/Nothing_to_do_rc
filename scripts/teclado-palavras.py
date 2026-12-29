#!/usr/bin/env python3
"""Gera a lista de palavras do teclado do NOTHING (modules/ponto/android/src/main/assets/teclado/pt.txt).

Origem: FrequencyWords de Hermit Dave, ficheiro content/2018/pt/pt_50k.txt
(https://github.com/hermitdave/FrequencyWords), contagens de legendas do OpenSubtitles 2018.
Licença do conteúdo: CC BY-SA 4.0. A lista gerada é uma obra derivada e fica com a mesma licença.

Uso: python3 scripts/teclado-palavras.py caminho/para/pt_50k.txt

Formato do ficheiro gerado (UTF-8):
  linhas com # no início: créditos e licença;
  uma palavra por linha, da mais frequente para a menos frequente;
  linhas com = no início: palavra anterior e até cinco palavras seguintes prováveis (lista escrita para o NOTHING).
"""
import os
import re
import sys
import unicodedata

MAX_WORDS = 42000
OK = re.compile(r"^[a-záàâãäçéèêëíìîïóòôõöúùûüñ]+(-[a-záàâãäçéèêëíìîïóòôõöúùûüñ]+)*$")
SINGLE = {"a", "e", "o", "é", "à", "ó", "ah", "oh"}
# Uma palavra sem acentos sai da lista quando a mesma palavra com acentos aparece pelo menos 20 vezes mais
# (nao, voce, amanha são erros das legendas). Assim o teclado corrige-as para não, você, amanhã.
DOMINATED = 20


def fold(w: str) -> str:
    return "".join(ch for ch in unicodedata.normalize("NFD", w) if unicodedata.category(ch) != "Mn")

# Palavras de Angola e de Portugal que as legendas quase não trazem. Escritas para o NOTHING.
EXTRA = """
luanda angolano angolana angolanos angolanas kwanza kwanzas benguela huambo lobito lubango cabinda malanje
namibe uíge kuito cunene moxico bié soyo kilamba talatona viana cacuaco maianga ingombota sambizanga
cazenga rangel samba kinaxixi mutamba candongueiro candongueiros zungueira zungueiras kota kotas mambo
mambos bué fixe kuduro semba kizomba funge muamba quitanda quitandeira mufete calulu kissângua
multicaixa
email telemóvel telemóveis aplicação aplicações actualização actualizações actualizar actualizado
óptima óptimos óptimas objectivos projectos direcções acções selecção selecções colecção colecções
correcção correcções protecção eléctrico eléctrica arquitecto arquitecta arquitectura
""".split()

# Palavra seguinte provável, escrita para o NOTHING (não vem da lista de frequências).
NEXT = """
bom dia noite trabalho fim
boa noite tarde sorte viagem semana
muito obrigado obrigada bem bom
obrigado pela por obrigado
obrigada pela por
tudo bem certo isso
está bem tudo certo a
por favor isso causa aqui
de nada novo manhã hoje facto
até logo amanhã já breve depois
se calhar for possível quiser
não sei é há tenho posso
eu estou vou sei tenho acho
estou a bem em aqui cansado
vou ver fazer ter sair estar
vamos ver lá embora fazer
tenho de que uma um saudades
tens de razão tempo que
posso ajudar ir ter ligar
podes ligar ver mandar enviar
quero ver ir saber falar
gosto muito de
feliz aniversário natal ano
bom fim-de-semana
um abraço beijo pouco bocado
uma vez coisa pergunta
com certeza licença
sem problema dúvida
daqui a pouco bocado
em casa breve princípio
na boa sexta minha
já estou está chego vou
chego já daqui
a caminho minha tua
o que meu teu
que horas bom pena dia
quando chegares puderes
onde estás é fica
como estás está vai foi
estás bem a em
estamos a juntos
espero que bem
qualquer coisa dúvida
mais tarde logo ou
fico a feliz contente
ligo-te já mais
diz-me alguma
""".strip().splitlines()


def main() -> None:
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)
    counts: dict[str, int] = {}
    with open(sys.argv[1], encoding="utf-8") as f:
        for line in f:
            parts = line.strip().split(" ")
            if len(parts) != 2:
                continue
            w, c = parts[0].lower(), int(parts[1])
            if not OK.match(w):
                continue
            if len(w) == 1 and w not in SINGLE:
                continue
            if w not in counts:
                counts[w] = c
    accented: dict[str, int] = {}
    for w, c in counts.items():
        f = fold(w)
        if f != w:
            accented[f] = max(accented.get(f, 0), c)
    counts = {w: c for w, c in counts.items() if not (fold(w) == w and accented.get(w, 0) >= DOMINATED * c)}
    ranked = sorted(counts.items(), key=lambda kv: -kv[1])[:MAX_WORDS]
    words = [w for w, _ in ranked]
    seen = set(words)
    # As palavras extra entram por volta da posição 9000, para aparecerem nas sugestões sem passar à frente das comuns.
    insert_at = min(9000, len(words))
    extra = [w for w in EXTRA if w not in seen]
    words = words[:insert_at] + extra + words[insert_at:]

    here = os.path.dirname(os.path.abspath(__file__))
    out = os.path.join(here, "..", "modules", "ponto", "android", "src", "main", "assets", "teclado", "pt.txt")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        f.write("# Lista de palavras do teclado do NOTHING, português.\n")
        f.write("# Derivada de FrequencyWords, de Hermit Dave (https://github.com/hermitdave/FrequencyWords),\n")
        f.write("# ficheiro content/2018/pt/pt_50k.txt, com base no OpenSubtitles 2018 (http://opus.nlpl.eu/OpenSubtitles2018.php).\n")
        f.write("# Licença: Creative Commons Atribuição-PartilhaIgual 4.0 Internacional (CC BY-SA 4.0), https://creativecommons.org/licenses/by-sa/4.0/\n")
        f.write("# Alterações: só palavras com letras, ordem por frequência sem as contagens, palavras de Angola e de Portugal acrescentadas,\n")
        f.write("# palavras sem acentos retiradas quando a forma com acentos é muito mais frequente,\n")
        f.write("# linhas = com palavras seguintes escritas para o NOTHING. Gerado por scripts/teclado-palavras.py.\n")
        for w in words:
            f.write(w + "\n")
        for line in NEXT:
            parts = line.split()
            if len(parts) >= 2:
                f.write("=" + " ".join(parts[:6]) + "\n")
    print(f"{len(words)} palavras, {len(NEXT)} linhas de palavras seguintes, {os.path.getsize(out)} bytes: {os.path.normpath(out)}")


if __name__ == "__main__":
    main()
