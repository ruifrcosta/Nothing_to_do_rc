# Segurança

## Relatar uma falha

Não abra um aviso público. Use o relato privado do GitHub: separador **Security**, **Report a vulnerability**, ou directamente em <https://github.com/ruifrcosta/Nothing_to_do_rc/security/advisories/new>.

Indique a versão do NOTHING, o aparelho, os passos para reproduzir e o impacto. A resposta inicial é dada em até 7 dias.

## O que está protegido

- Nenhuma chave de serviço fica no código nem no APK. O FDAIE não usa chaves: o modelo corre no telefone.
- A compilação e a publicação de versões correm só a partir de `main`, com permissões mínimas. Os pedidos de alteração (pull requests) são verificados sem acesso a segredos e sem permissão de escrita.
- O actualizador da app só descarrega versões publicadas neste repositório e o Android pede sempre confirmação antes de instalar.
- Todas as alterações passam pela revisão do responsável (ver `.github/CODEOWNERS`).

## Versões suportadas

Só a versão mais recente publicada em Releases recebe correcções.
