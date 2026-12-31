# Histórias para dormir

Podcasts de 2 a 5 minutos sobre curiosidades da Wikipédia. Lia e Caio são vozes sintéticas, e as conversas são escritas por IA com base em artigos da Wikipédia (CC BY-SA 4.0). Podem ter erros.

**Ouvir:** https://fredpinheiro00.github.io/historias-para-dormir/

## Como funciona

1. A cada três horas, a partir das 6h23, o robô sorteia temas, escreve as conversas, confere com o artigo e grava as vozes.
2. Antes de gravar, a IA descarta temas pesados e compara a conversa com o artigo. Se sobrar dúvida, o tema é pulado.
3. O episódio pronto entra sozinho em `site/lista.json`, que o aplicativo lê. A coleção vai até 200: depois disso, cada novo tira o mais antigo.

## Para o dono

- **Chave do Google:** Settings > Secrets and variables > Actions > New repository secret, com o nome `GEMINI_API_KEY`. Nunca coloque a chave em um arquivo ou em uma Issue.
- **Hospedagem:** Settings > Pages > Source: GitHub Actions.
- **Gravar agora ou tirar um episódio do ar:** Actions > Robô dos episódios > Run workflow.
