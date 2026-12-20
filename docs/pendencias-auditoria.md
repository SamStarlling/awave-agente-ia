# Pendências para a auditoria (fases 2 a 8)

Implementação concluída em 19/12/2026. Nada foi testado em navegador com login, nem contra Supabase, Redis ou Evolution reais.

## Precisam de decisão

- **Nomes de membros e de organização no convite:** o banco não deixa o navegador ler o nome ou o e-mail de outros usuários. A equipe aparece como "Membro 3f9a1c2b" e o convite não diz de qual empresa é. Exige uma migration nova.
- **Modelo padrão antigo:** `gpt-4o-mini` segue em `DEFAULT_AGENT_SETTINGS` (sem uso no código) e no `DEFAULT` de `agents.model`. Fontes secundárias indicam desligamento em 14/01/2027. Agentes salvos com ele precisam ser trocados.
- **No design, sem task nos planos:** métricas no inbox, transcrição de áudio (Whisper), envio de imagem ao modelo, extração de texto de documentos recebidos pelo WhatsApp.

## Conferir contra os serviços reais

- Campo `ownerJid` da Evolution (telefone da instância) e a mensagem "instance does not exist" na exclusão.
- Erro "already in use" da Evolution (vira 409 ao criar instância).
- Modelos com raciocínio gastam `max_tokens`: valor baixo pode dar resposta vazia.
- `apps/worker/healthcheck.js` usa o host fixo `redis`.

## Falhas menores conhecidas

- A lista de instâncias mostra o status salvo no banco (o webhook não assina `CONNECTION_UPDATE`).
- Envio humano: poucas retentativas; se o Redis só estiver lento, a mensagem apagada do histórico ainda pode ser enviada; `getInstanceById` fora do `try` em `messages/send.ts`.
- O worker de envio não reconfere se um humano assumiu a conversa.
- Excluir um agente deixa os arquivos dos documentos no Storage.
- Reprocessar um documento que falha antes da gravação apaga os trechos antigos.
- Criar instância que estoura o tempo limite pode deixar uma órfã na Evolution.
- Inbox: sem paginação (1000 conversas); com eventos contínuos e consulta lenta a lista pode não atualizar; rascunho sobrevive ao logout sem recarregar; `human_takeover_at` usa o relógio do navegador.
- Formulário de agente: sem mínimo de `max_tokens`; temperatura acima de 1 não é ajustada ao trocar para Anthropic.
- Algumas mensagens de erro ainda aparecem em inglês (documentos e FAQs).
