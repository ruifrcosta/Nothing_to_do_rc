# Protecção do repositório contra contribuições maliciosas

## Já no repositório

- `CODEOWNERS`: todas as alterações, e em especial compilação, plugins, código nativo e dependências, precisam da revisão do responsável.
- Workflow Verificar contribuição: em cada pull request, sem segredos e só com leitura, corre os tipos, os testes (incluindo as regras de arquitectura), a validação do XML do Android, a procura de segredos e o aviso de ficheiros sensíveis.
- Análise de segurança (CodeQL) em cada alteração e semanalmente; Dependabot para dependências e acções.
- A compilação que publica versões só corre em `main`, depois da integração.

## Definições a aplicar no GitHub (passo do responsável)

O GitHub não deixa estas definições serem alteradas a partir daqui. Levam cerca de cinco minutos:

1. **Regras do ramo main:** Settings, Rules, Rulesets, New ruleset, Import a ruleset, escolher `.github/rulesets/main.json`, Create. Resultado: sem apagar nem reescrever main, histórico linear, commits assinados, integração só por pull request com uma aprovação do responsável (CODEOWNERS), aprovação depois do último envio, conversas resolvidas e verificação `verificar` a passar. Os administradores ficam com acesso directo.
2. **Etiquetas de versão:** o mesmo, com `.github/rulesets/etiquetas.json`. Ninguém além dos administradores move ou apaga `v1.0.N` e `<app>-v<versão>`.
3. **Actions:** Settings, Actions, General:
   - Fork pull request workflows from outside collaborators: Require approval for all external contributors.
   - Workflow permissions: Read repository contents and packages permissions; desligar Allow GitHub Actions to create and approve pull requests.
4. **Segurança:** Settings, Advanced Security (ou Code security): ligar Dependabot alerts, Dependabot security updates, Secret Protection com Push protection, e Private vulnerability reporting.

Depois disto, uma contribuição de fora só entra em `main` com a revisão do responsável e com todas as verificações a passar, e os workflows de forks só correm depois de aprovados.
