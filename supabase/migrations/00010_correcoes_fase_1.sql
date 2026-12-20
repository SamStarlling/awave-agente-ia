-- Correções da auditoria da fase 1 (19/12/2026). Testes: supabase/tests/seguranca.sql
-- Regra geral: o navegador (authenticated) só faz o que as telas das fases 4 a 8 fazem.
-- Todo o resto passa pela API e pelo worker, que usam service_role.

-- ---------------------------------------------------------------- 1. Papéis
CREATE SCHEMA private;
GRANT USAGE ON SCHEMA private TO authenticated;

-- Empresas em que o usuário logado tem um dos papéis. SECURITY DEFINER evita a recursão
-- que acontecia quando a política de organization_members consultava a própria tabela.
CREATE FUNCTION private.user_org_ids(roles text[] DEFAULT ARRAY['owner', 'admin', 'agent'])
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT organization_id FROM public.organization_members
  WHERE user_id = (SELECT auth.uid()) AND role = ANY (roles)
$$;
REVOKE EXECUTE ON FUNCTION private.user_org_ids(text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.user_org_ids(text[]) TO authenticated;

-- ---------------------------------------------------------------- 2. Permissões
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO authenticated;

GRANT UPDATE (name) ON organizations TO authenticated;
GRANT UPDATE (role), DELETE ON organization_members TO authenticated;
GRANT INSERT, DELETE ON organization_invitations TO authenticated;
GRANT DELETE ON organization_secrets TO authenticated;
GRANT INSERT, UPDATE, DELETE ON agents, knowledge_faqs TO authenticated;
GRANT UPDATE (status, is_human_takeover, human_takeover_at, assigned_to, tags) ON conversations TO authenticated;
GRANT INSERT ON conversation_notes TO authenticated;

-- ---------------------------------------------------------------- 3. Políticas de acesso
DO $$
DECLARE
  p record;
  tbl text;
BEGIN
  FOR p IN SELECT tablename, policyname FROM pg_policies WHERE schemaname = 'public' LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, p.tablename);
  END LOOP;

  -- Todo membro lê os dados da própria empresa.
  FOREACH tbl IN ARRAY ARRAY[
    'organization_members', 'contacts', 'agents', 'evolution_instances',
    'knowledge_documents', 'knowledge_chunks', 'knowledge_faqs',
    'conversations', 'messages', 'conversation_notes', 'conversation_metrics'
  ] LOOP
    EXECUTE format(
      'CREATE POLICY "%1$s_select" ON %1$I FOR SELECT TO authenticated
         USING (organization_id IN (SELECT private.user_org_ids()))', tbl);
  END LOOP;

  -- Só dono e admin configuram agentes e FAQs.
  FOREACH tbl IN ARRAY ARRAY['agents', 'knowledge_faqs'] LOOP
    EXECUTE format(
      'CREATE POLICY "%1$s_insert" ON %1$I FOR INSERT TO authenticated
         WITH CHECK (organization_id IN (SELECT private.user_org_ids(ARRAY[''owner'', ''admin''])))', tbl);
    EXECUTE format(
      'CREATE POLICY "%1$s_update" ON %1$I FOR UPDATE TO authenticated
         USING (organization_id IN (SELECT private.user_org_ids(ARRAY[''owner'', ''admin''])))
         WITH CHECK (organization_id IN (SELECT private.user_org_ids(ARRAY[''owner'', ''admin''])))', tbl);
    EXECUTE format(
      'CREATE POLICY "%1$s_delete" ON %1$I FOR DELETE TO authenticated
         USING (organization_id IN (SELECT private.user_org_ids(ARRAY[''owner'', ''admin''])))', tbl);
  END LOOP;
END $$;

DROP FUNCTION get_user_org_ids();

CREATE POLICY "organizations_select" ON organizations FOR SELECT TO authenticated
  USING (id IN (SELECT private.user_org_ids()));
CREATE POLICY "organizations_update" ON organizations FOR UPDATE TO authenticated
  USING (id IN (SELECT private.user_org_ids(ARRAY['owner', 'admin'])))
  WITH CHECK (id IN (SELECT private.user_org_ids(ARRAY['owner', 'admin'])));

-- Ninguém cria, altera ou remove um dono pelo navegador, nem muda o próprio papel.
CREATE POLICY "organization_members_update" ON organization_members FOR UPDATE TO authenticated
  USING (
    organization_id IN (SELECT private.user_org_ids(ARRAY['owner', 'admin']))
    AND role <> 'owner' AND user_id <> (SELECT auth.uid())
  )
  WITH CHECK (
    organization_id IN (SELECT private.user_org_ids(ARRAY['owner', 'admin']))
    AND role <> 'owner'
  );
CREATE POLICY "organization_members_delete" ON organization_members FOR DELETE TO authenticated
  USING (organization_id IN (SELECT private.user_org_ids(ARRAY['owner'])) AND role <> 'owner');

CREATE POLICY "organization_invitations_select" ON organization_invitations FOR SELECT TO authenticated
  USING (
    organization_id IN (SELECT private.user_org_ids())
    OR lower(email) = lower((SELECT auth.jwt() ->> 'email'))
  );
CREATE POLICY "organization_invitations_insert" ON organization_invitations FOR INSERT TO authenticated
  WITH CHECK (
    organization_id IN (SELECT private.user_org_ids(ARRAY['owner', 'admin']))
    AND invited_by = (SELECT auth.uid())
  );
CREATE POLICY "organization_invitations_delete" ON organization_invitations FOR DELETE TO authenticated
  USING (organization_id IN (SELECT private.user_org_ids(ARRAY['owner', 'admin'])));

-- Dono e admin veem quais provedores têm chave. A chave em si fica no Vault (seção 5).
CREATE POLICY "organization_secrets_select" ON organization_secrets FOR SELECT TO authenticated
  USING (organization_id IN (SELECT private.user_org_ids(ARRAY['owner', 'admin'])));
CREATE POLICY "organization_secrets_delete" ON organization_secrets FOR DELETE TO authenticated
  USING (organization_id IN (SELECT private.user_org_ids(ARRAY['owner', 'admin'])));

CREATE POLICY "conversations_update" ON conversations FOR UPDATE TO authenticated
  USING (organization_id IN (SELECT private.user_org_ids()))
  WITH CHECK (organization_id IN (SELECT private.user_org_ids()));
CREATE POLICY "conversation_notes_insert" ON conversation_notes FOR INSERT TO authenticated
  WITH CHECK (organization_id IN (SELECT private.user_org_ids()) AND user_id = (SELECT auth.uid()));

-- ---------------------------------------------------------------- 4. Empresas e convites
-- Cria a empresa e o primeiro dono juntos. Plano e limites ficam sempre no padrão.
CREATE FUNCTION create_organization(org_name text, org_slug text)
RETURNS organizations
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  org public.organizations;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Login required' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.organizations (name, slug) VALUES (org_name, org_slug) RETURNING * INTO org;
  INSERT INTO public.organization_members (organization_id, user_id, role) VALUES (org.id, auth.uid(), 'owner');
  RETURN org;
END;
$$;
REVOKE EXECUTE ON FUNCTION create_organization(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION create_organization(text, text) TO authenticated;

-- Só aceita quem tem, confirmado, o mesmo e-mail do convite.
CREATE OR REPLACE FUNCTION accept_invitation(invitation_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  inv public.organization_invitations;
BEGIN
  SELECT i.* INTO inv
  FROM public.organization_invitations i
  JOIN auth.users u ON lower(u.email) = lower(i.email)
  WHERE i.id = invitation_id AND i.status = 'pending' AND i.expires_at > now()
    AND u.id = auth.uid() AND u.email_confirmed_at IS NOT NULL
  FOR UPDATE OF i;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid or expired invitation';
  END IF;

  INSERT INTO public.organization_members (organization_id, user_id, role)
  VALUES (inv.organization_id, auth.uid(), inv.role);

  UPDATE public.organization_invitations SET status = 'accepted' WHERE id = inv.id;
END;
$$;
REVOKE EXECUTE ON FUNCTION accept_invitation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION accept_invitation(uuid) TO authenticated;

-- ---------------------------------------------------------------- 5. Chaves de IA no Vault
-- A tabela estava vazia; a chave em texto puro dá lugar ao id do segredo no Vault.
ALTER TABLE organization_secrets DROP COLUMN encrypted_key, ADD COLUMN vault_secret_id uuid NOT NULL;

CREATE FUNCTION set_organization_secret(org_id uuid, secret_provider text, secret_value text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  current_id uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM private.user_org_ids(ARRAY['owner', 'admin']) o WHERE o = org_id) THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;
  IF coalesce(trim(secret_value), '') = '' THEN
    RAISE EXCEPTION 'Secret value is required';
  END IF;

  UPDATE public.organization_secrets SET updated_at = now()
  WHERE organization_id = org_id AND provider = secret_provider
  RETURNING vault_secret_id INTO current_id;

  IF FOUND THEN
    PERFORM vault.update_secret(current_id, secret_value);
  ELSE
    INSERT INTO public.organization_secrets (organization_id, provider, vault_secret_id)
    VALUES (org_id, secret_provider, vault.create_secret(secret_value));
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION set_organization_secret(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION set_organization_secret(uuid, text, text) TO authenticated;

-- Só a API e o worker leem a chave.
CREATE FUNCTION get_organization_secret(org_id uuid, secret_provider text)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT v.decrypted_secret
  FROM public.organization_secrets s
  JOIN vault.decrypted_secrets v ON v.id = s.vault_secret_id
  WHERE s.organization_id = org_id AND s.provider = secret_provider
$$;
REVOKE EXECUTE ON FUNCTION get_organization_secret(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION get_organization_secret(uuid, text) TO service_role;

CREATE FUNCTION private.delete_vault_secret()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  DELETE FROM vault.secrets WHERE id = OLD.vault_secret_id;
  RETURN NULL;
END;
$$;
CREATE TRIGGER trg_org_secrets_delete_vault
  AFTER DELETE ON organization_secrets
  FOR EACH ROW EXECUTE FUNCTION private.delete_vault_secret();

-- ---------------------------------------------------------------- 6. Vínculos só dentro da mesma empresa
-- A chave estrangeira passa a incluir a empresa: nem a API consegue misturar duas.
ALTER TABLE agents ADD UNIQUE (id, organization_id);
ALTER TABLE contacts ADD UNIQUE (id, organization_id);
ALTER TABLE evolution_instances ADD UNIQUE (id, organization_id);
ALTER TABLE knowledge_documents ADD UNIQUE (id, organization_id);
ALTER TABLE conversations ADD UNIQUE (id, organization_id);

ALTER TABLE evolution_instances
  DROP CONSTRAINT evolution_instances_active_agent_id_fkey,
  ADD CONSTRAINT evolution_instances_active_agent_id_fkey FOREIGN KEY (active_agent_id, organization_id)
    REFERENCES agents (id, organization_id) ON DELETE SET NULL (active_agent_id);
ALTER TABLE knowledge_documents
  DROP CONSTRAINT knowledge_documents_agent_id_fkey,
  ADD CONSTRAINT knowledge_documents_agent_id_fkey FOREIGN KEY (agent_id, organization_id)
    REFERENCES agents (id, organization_id) ON DELETE CASCADE;
ALTER TABLE knowledge_faqs
  DROP CONSTRAINT knowledge_faqs_agent_id_fkey,
  ADD CONSTRAINT knowledge_faqs_agent_id_fkey FOREIGN KEY (agent_id, organization_id)
    REFERENCES agents (id, organization_id) ON DELETE CASCADE;
ALTER TABLE knowledge_chunks
  DROP CONSTRAINT knowledge_chunks_document_id_fkey,
  ADD CONSTRAINT knowledge_chunks_document_id_fkey FOREIGN KEY (document_id, organization_id)
    REFERENCES knowledge_documents (id, organization_id) ON DELETE CASCADE;

-- Apagar um agente ou uma instância preserva as conversas (o campo fica vazio).
ALTER TABLE conversations
  ALTER COLUMN agent_id DROP NOT NULL,
  ALTER COLUMN evolution_instance_id DROP NOT NULL,
  DROP CONSTRAINT conversations_agent_id_fkey,
  DROP CONSTRAINT conversations_evolution_instance_id_fkey,
  DROP CONSTRAINT conversations_contact_id_fkey,
  ADD CONSTRAINT conversations_agent_id_fkey FOREIGN KEY (agent_id, organization_id)
    REFERENCES agents (id, organization_id) ON DELETE SET NULL (agent_id),
  ADD CONSTRAINT conversations_evolution_instance_id_fkey FOREIGN KEY (evolution_instance_id, organization_id)
    REFERENCES evolution_instances (id, organization_id) ON DELETE SET NULL (evolution_instance_id),
  ADD CONSTRAINT conversations_contact_id_fkey FOREIGN KEY (contact_id, organization_id)
    REFERENCES contacts (id, organization_id) ON DELETE CASCADE;

ALTER TABLE messages
  DROP CONSTRAINT messages_conversation_id_fkey,
  ADD CONSTRAINT messages_conversation_id_fkey FOREIGN KEY (conversation_id, organization_id)
    REFERENCES conversations (id, organization_id) ON DELETE CASCADE;
ALTER TABLE conversation_notes
  DROP CONSTRAINT conversation_notes_conversation_id_fkey,
  ADD CONSTRAINT conversation_notes_conversation_id_fkey FOREIGN KEY (conversation_id, organization_id)
    REFERENCES conversations (id, organization_id) ON DELETE CASCADE;
ALTER TABLE conversation_metrics
  DROP CONSTRAINT conversation_metrics_conversation_id_fkey,
  ADD CONSTRAINT conversation_metrics_conversation_id_fkey FOREIGN KEY (conversation_id, organization_id)
    REFERENCES conversations (id, organization_id) ON DELETE CASCADE;

-- ---------------------------------------------------------------- 7. Duplicados e exclusão de usuários
-- O mesmo id de mensagem pode chegar para duas empresas (um grupo em comum, por exemplo).
DROP INDEX idx_messages_evolution_id;
CREATE UNIQUE INDEX idx_messages_evolution_id ON messages (conversation_id, evolution_message_id)
  WHERE evolution_message_id IS NOT NULL;

-- Duas mensagens simultâneas não abrem duas conversas.
CREATE UNIQUE INDEX idx_conversations_one_open ON conversations (contact_id, agent_id, evolution_instance_id)
  WHERE status IN ('open', 'waiting');

-- Sem horário, o atendimento humano nunca expirava.
ALTER TABLE conversations ADD CONSTRAINT conversations_takeover_has_time
  CHECK (NOT is_human_takeover OR human_takeover_at IS NOT NULL);

ALTER TABLE knowledge_chunks ADD UNIQUE (document_id, chunk_index);

ALTER TABLE organization_invitations
  ALTER COLUMN invited_by DROP NOT NULL,
  DROP CONSTRAINT organization_invitations_invited_by_fkey,
  ADD CONSTRAINT organization_invitations_invited_by_fkey FOREIGN KEY (invited_by)
    REFERENCES auth.users (id) ON DELETE SET NULL;
ALTER TABLE conversation_notes
  ALTER COLUMN user_id DROP NOT NULL,
  DROP CONSTRAINT conversation_notes_user_id_fkey,
  ADD CONSTRAINT conversation_notes_user_id_fkey FOREIGN KEY (user_id)
    REFERENCES auth.users (id) ON DELETE SET NULL;

-- ---------------------------------------------------------------- 8. Busca, tempo real e arquivos
ALTER FUNCTION update_updated_at() SET search_path = '';

-- strict_order continua a varredura do índice até achar trechos da empresa certa; sem isso,
-- os vizinhos mais próximos podiam ser todos de outra empresa e a busca voltava vazia.
SELECT '[1]'::vector; -- carrega o pgvector, que registra o parâmetro abaixo
ALTER FUNCTION search_knowledge_chunks(vector, int, uuid, uuid) SET search_path = public, pg_temp;
ALTER FUNCTION search_knowledge_chunks(vector, int, uuid, uuid) SET hnsw.iterative_scan = 'strict_order';
REVOKE EXECUTE ON FUNCTION search_knowledge_chunks(vector, int, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION search_knowledge_chunks(vector, int, uuid, uuid) TO service_role;

ALTER PUBLICATION supabase_realtime ADD TABLE conversations, messages;

-- Privado: só a API e o worker acessam os arquivos.
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('knowledge-documents', 'knowledge-documents', false, 52428800)
ON CONFLICT (id) DO UPDATE SET public = false;
