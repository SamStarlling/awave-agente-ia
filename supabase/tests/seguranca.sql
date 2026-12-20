-- Testes de segurança e integridade do banco.
-- Como rodar: cole no SQL Editor do Supabase. Cria duas empresas fictícias, tenta invadir
-- e SEMPRE termina em erro de propósito, para o banco desfazer tudo. Leia a mensagem:
--   "PASSOU: N testes"  ou  "FALHOU: x de N" com a lista.
DO $teste$
DECLARE
  falhas text[] := '{}'; total int := 0; tb text; k text; x text;
  dono uuid := gen_random_uuid(); adm uuid := gen_random_uuid(); atd uuid := gen_random_uuid();
  dono_b uuid := gen_random_uuid(); estranho uuid := gen_random_uuid();
  convidado uuid := gen_random_uuid(); sem_confirmar uuid := gen_random_uuid();
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid();
  agente_a uuid := gen_random_uuid(); agente_b uuid := gen_random_uuid();
  inst_a uuid := gen_random_uuid(); inst_a2 uuid := gen_random_uuid(); inst_b uuid := gen_random_uuid();
  cont_a uuid := gen_random_uuid(); cont_b uuid := gen_random_uuid();
  conv_a uuid := gen_random_uuid(); conv_b uuid := gen_random_uuid();
  doc_a uuid := gen_random_uuid(); doc_b uuid := gen_random_uuid();
  convite_a uuid := gen_random_uuid(); convite_p uuid := gen_random_uuid();
  zeros text := repeat(',0', 1534);
  tabelas text[] := ARRAY['organizations','organization_members','organization_invitations','organization_secrets',
    'contacts','agents','evolution_instances','knowledge_documents','knowledge_chunks','knowledge_faqs',
    'conversations','messages','conversation_notes','conversation_metrics'];
BEGIN
  -- tenta(papel, usuário, sql): executa como aquele usuário e devolve o resultado ou o bloqueio.
  EXECUTE $f$
  CREATE FUNCTION pg_temp.tenta(papel text, quem uuid, comando text, manter boolean DEFAULT false) RETURNS text LANGUAGE plpgsql AS $b$
  DECLARE n bigint; res text; mail text;
  BEGIN
    SELECT email INTO mail FROM auth.users WHERE id = quem;
    BEGIN
      PERFORM set_config('request.jwt.claims', json_build_object('sub', quem, 'role', papel, 'email', mail)::text, true);
      PERFORM set_config('role', papel, true);
      IF comando ILIKE 'select%' THEN EXECUTE comando INTO res; res := coalesce(nullif(res, ''), 'ok');
      ELSE EXECUTE comando; GET DIAGNOSTICS n = ROW_COUNT; res := n::text; END IF;
      IF manter THEN PERFORM set_config('role', 'postgres', true);
      ELSE RAISE EXCEPTION 'desfazer' USING ERRCODE = 'ZZ999'; END IF;
    EXCEPTION WHEN SQLSTATE 'ZZ999' THEN NULL; WHEN OTHERS THEN res := 'BLOQUEADO: ' || SQLERRM;
    END;
    RETURN res;
  END $b$ $f$;
  -- confere(nome, obtido, esperado): 'nada' aceita 0 linhas ou bloqueio. Devolve NULL se passou.
  EXECUTE $f$
  CREATE FUNCTION pg_temp.confere(nome text, obtido text, esperado text) RETURNS text LANGUAGE sql AS $b$
    SELECT CASE WHEN (esperado = 'nada' AND (obtido = '0' OR obtido LIKE 'BLOQUEADO%'))
                  OR (esperado = 'bloqueado' AND obtido LIKE 'BLOQUEADO%')
                  OR obtido = esperado THEN NULL
           ELSE format('%s (esperado %s, veio %s)', nome, esperado, coalesce(obtido, 'nulo')) END
  $b$ $f$;

  -- Cenário
  INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
    (dono,'dono-a@t.invalid',now()), (adm,'admin-a@t.invalid',now()), (atd,'atendente-a@t.invalid',now()),
    (dono_b,'dono-b@t.invalid',now()), (estranho,'estranho@t.invalid',now()),
    (convidado,'convidado@t.invalid',now()), (sem_confirmar,'pendente@t.invalid',NULL);
  INSERT INTO organizations (id, name, slug) VALUES (a,'A','t-a'), (b,'B','t-b');
  INSERT INTO organization_members (organization_id, user_id, role) VALUES (a,dono,'owner'), (a,adm,'admin'), (a,atd,'agent'), (b,dono_b,'owner');
  INSERT INTO organization_invitations (id, organization_id, email, role, invited_by, expires_at) VALUES
    (convite_a,a,'Convidado@T.invalid','admin',dono,now()+interval '7 days'), (convite_p,a,'pendente@t.invalid','admin',adm,now()+interval '7 days');
  INSERT INTO contacts (id, organization_id, phone) VALUES (cont_a,a,'1'), (cont_b,b,'2');
  INSERT INTO agents (id, organization_id, name, system_prompt) VALUES (agente_a,a,'a','p'), (agente_b,b,'b','p');
  INSERT INTO evolution_instances (id, organization_id, instance_name, instance_id) VALUES (inst_a,a,'a','t-a'), (inst_a2,a,'a2','t-a2'), (inst_b,b,'b','t-b');
  INSERT INTO knowledge_documents (id, agent_id, organization_id, title, file_name, file_url, file_type, file_size_bytes)
    VALUES (doc_a,agente_a,a,'t','f','u','txt',1), (doc_b,agente_b,b,'t','f','u','txt',1);
  INSERT INTO knowledge_chunks (document_id, organization_id, content, embedding, chunk_index)
    SELECT doc_a, a, 'A', format('[1,%s%s]', i * 0.0001, zeros)::vector, i FROM generate_series(0, 299) i;
  INSERT INTO knowledge_chunks (document_id, organization_id, content, embedding, chunk_index)
    SELECT doc_b, b, 'B', format('[0.1,1%s]', zeros)::vector, i FROM generate_series(0, 2) i;
  INSERT INTO knowledge_faqs (agent_id, organization_id, question, answer) VALUES (agente_a,a,'q','a'), (agente_b,b,'q','a');
  INSERT INTO conversations (id, organization_id, agent_id, evolution_instance_id, contact_id) VALUES (conv_a,a,agente_a,inst_a,cont_a), (conv_b,b,agente_b,inst_b,cont_b);
  INSERT INTO messages (conversation_id, organization_id, role, content, evolution_message_id) VALUES (conv_a,a,'contact','oi','t-msg');
  INSERT INTO conversation_notes (conversation_id, organization_id, user_id, content) VALUES (conv_a,a,dono,'n');
  INSERT INTO conversation_metrics (conversation_id, organization_id) VALUES (conv_a,a);

  CREATE TEMP TABLE r (nome text, obtido text, esperado text) ON COMMIT DROP;

  -- Chaves de IA
  INSERT INTO r VALUES
    ('dono grava chave', pg_temp.tenta('authenticated',dono,format('select set_organization_secret(%L,''openai'',''chave-falsa-a'')::text',a),true), 'ok'),
    ('admin troca chave', pg_temp.tenta('authenticated',adm,format('select set_organization_secret(%L,''openai'',''x'')::text',a)), 'ok'),
    ('atendente não grava chave', pg_temp.tenta('authenticated',atd,format('select set_organization_secret(%L,''google'',''x'')::text',a)), 'bloqueado'),
    ('outra empresa não grava chave', pg_temp.tenta('authenticated',dono_b,format('select set_organization_secret(%L,''google'',''x'')::text',a)), 'bloqueado'),
    ('sem login não grava chave', pg_temp.tenta('anon',NULL,format('select set_organization_secret(%L,''google'',''x'')::text',a)), 'bloqueado'),
    ('nem o dono lê a chave no navegador', pg_temp.tenta('authenticated',dono,format('select get_organization_secret(%L,''openai'')',a)), 'bloqueado'),
    ('worker lê a chave', pg_temp.tenta('service_role',NULL,format('select get_organization_secret(%L,''openai'')',a)), 'chave-falsa-a');
  INSERT INTO r VALUES -- comando separado: precisa enxergar a chave já gravada
    ('chave existe no cofre', (SELECT count(*)::text FROM vault.decrypted_secrets WHERE decrypted_secret = 'chave-falsa-a'), '1'),
    ('chave não fica em texto puro', (SELECT count(*)::text FROM vault.secrets WHERE secret LIKE '%chave-falsa-a%'), '0'),
    ('coluna encrypted_key não existe mais', (SELECT count(*)::text FROM information_schema.columns WHERE table_schema='public' AND column_name='encrypted_key'), '0');

  -- Leitura e escrita indevidas, nas 14 tabelas
  FOREACH tb IN ARRAY tabelas LOOP
    k := CASE WHEN tb = 'organizations' THEN 'id' ELSE 'organization_id' END;
    INSERT INTO r VALUES
      (tb||': sem login não lê', pg_temp.tenta('anon',NULL,format('select count(*) from %I',tb)), 'nada'),
      (tb||': outra empresa não lê', pg_temp.tenta('authenticated',dono_b,format('select count(*) from %I where %I=%L',tb,k,a)), '0'),
      (tb||': estranho não lê', pg_temp.tenta('authenticated',estranho,format('select count(*) from %I',tb)), '0'),
      (tb||': dono lê', pg_temp.tenta('authenticated',dono,format('select (count(*)>0)::text from %I where %I=%L',tb,k,a)), 'true'),
      (tb||': atendente lê', pg_temp.tenta('authenticated',atd,format('select (count(*)>0)::text from %I where %I=%L',tb,k,a)), CASE tb WHEN 'organization_secrets' THEN 'false' ELSE 'true' END),
      (tb||': sem login não apaga', pg_temp.tenta('anon',NULL,format('delete from %I where true',tb)), 'nada'),
      (tb||': outra empresa não apaga', pg_temp.tenta('authenticated',dono_b,format('delete from %I where %I=%L',tb,k,a)), 'nada'),
      (tb||': outra empresa não altera', pg_temp.tenta('authenticated',dono_b,format('update %I set %I=%I where %I=%L',tb,k,k,k,a)), 'nada'),
      (tb||': atendente não apaga', pg_temp.tenta('authenticated',atd,format('delete from %I where %I=%L',tb,k,a)), 'nada');
  END LOOP;

  -- Papéis
  INSERT INTO r VALUES
    ('atendente não muda prompt', pg_temp.tenta('authenticated',atd,format('update agents set system_prompt=''x'' where id=%L',agente_a)), 'nada'),
    ('atendente não cria FAQ', pg_temp.tenta('authenticated',atd,format('insert into knowledge_faqs(agent_id,organization_id,question,answer) values(%L,%L,''q'',''x'')',agente_a,a)), 'bloqueado'),
    ('atendente não convida', pg_temp.tenta('authenticated',atd,format('insert into organization_invitations(organization_id,email,role,invited_by,expires_at) values(%L,''z@t.invalid'',''admin'',%L,now())',a,atd)), 'bloqueado'),
    ('atendente não forja mensagem', pg_temp.tenta('authenticated',atd,format('insert into messages(conversation_id,organization_id,role,content) values(%L,%L,''contact'',''x'')',conv_a,a)), 'bloqueado'),
    ('atendente não assina nota por outro', pg_temp.tenta('authenticated',atd,format('insert into conversation_notes(conversation_id,organization_id,user_id,content) values(%L,%L,%L,''x'')',conv_a,a,dono)), 'bloqueado'),
    ('atendente escreve a própria nota', pg_temp.tenta('authenticated',atd,format('insert into conversation_notes(conversation_id,organization_id,user_id,content) values(%L,%L,%L,''x'')',conv_a,a,atd)), '1'),
    ('atendente assume conversa', pg_temp.tenta('authenticated',atd,format('update conversations set is_human_takeover=true, human_takeover_at=now(), assigned_to=%L, tags=''{x}'', status=''waiting'' where id=%L',atd,conv_a)), '1'),
    ('outra empresa não mexe na conversa', pg_temp.tenta('authenticated',dono_b,format('update conversations set status=''closed'' where id=%L',conv_a)), '0'),
    ('admin muda prompt', pg_temp.tenta('authenticated',adm,format('update agents set system_prompt=''x'' where id=%L',agente_a)), '1'),
    ('outra empresa não muda prompt', pg_temp.tenta('authenticated',dono_b,format('update agents set system_prompt=''x'' where id=%L',agente_a)), '0'),
    ('admin cria FAQ', pg_temp.tenta('authenticated',adm,format('insert into knowledge_faqs(agent_id,organization_id,question,answer) values(%L,%L,''q'',''x'')',agente_a,a)), '1'),
    ('admin convida', pg_temp.tenta('authenticated',adm,format('insert into organization_invitations(organization_id,email,role,invited_by,expires_at) values(%L,''z@t.invalid'',''agent'',%L,now())',a,adm)), '1'),
    ('admin não convida em nome do dono', pg_temp.tenta('authenticated',adm,format('insert into organization_invitations(organization_id,email,role,invited_by,expires_at) values(%L,''z@t.invalid'',''agent'',%L,now())',a,dono)), 'bloqueado'),
    ('admin não muda o plano', pg_temp.tenta('authenticated',adm,format('update organizations set plan=''enterprise'' where id=%L',a)), 'bloqueado'),
    ('admin não muda os limites', pg_temp.tenta('authenticated',adm,format('update organizations set settings=''{}'' where id=%L',a)), 'bloqueado'),
    ('admin muda o nome', pg_temp.tenta('authenticated',adm,format('update organizations set name=''x'' where id=%L',a)), '1'),
    ('admin não cria dono', pg_temp.tenta('authenticated',adm,format('insert into organization_members(organization_id,user_id,role) values(%L,%L,''owner'')',a,estranho)), 'bloqueado'),
    ('admin não promove a dono', pg_temp.tenta('authenticated',adm,format('update organization_members set role=''owner'' where user_id=%L',atd)), 'bloqueado'),
    ('admin não se promove', pg_temp.tenta('authenticated',adm,format('update organization_members set role=''owner'' where user_id=%L',adm)), 'nada'),
    ('admin não rebaixa o dono', pg_temp.tenta('authenticated',adm,format('update organization_members set role=''agent'' where user_id=%L',dono)), 'nada'),
    ('admin muda papel do atendente', pg_temp.tenta('authenticated',adm,format('update organization_members set role=''admin'' where user_id=%L',atd)), '1'),
    ('admin não remove membro', pg_temp.tenta('authenticated',adm,format('delete from organization_members where user_id=%L',atd)), 'nada'),
    ('dono remove membro', pg_temp.tenta('authenticated',dono,format('delete from organization_members where user_id=%L',atd)), '1'),
    ('único dono não se remove', pg_temp.tenta('authenticated',dono,format('delete from organization_members where user_id=%L',dono)), 'nada'),
    ('dono cancela convite', pg_temp.tenta('authenticated',dono,format('delete from organization_invitations where id=%L',convite_a)), '1'),
    ('admin não aponta instância para WhatsApp alheio', pg_temp.tenta('authenticated',adm,format('update evolution_instances set instance_name=''b'' where id=%L',inst_a)), 'bloqueado'),
    ('admin não cria documento com endereço próprio', pg_temp.tenta('authenticated',adm,format('insert into knowledge_documents(agent_id,organization_id,title,file_name,file_url,file_type,file_size_bytes) values(%L,%L,''t'',''f'',''http://interno'',''txt'',1)',agente_a,a)), 'bloqueado');

  -- Mistura de empresas: nem a API (service_role) consegue
  INSERT INTO r VALUES
    ('FAQ de B no agente de A (navegador)', pg_temp.tenta('authenticated',dono_b,format('insert into knowledge_faqs(agent_id,organization_id,question,answer) values(%L,%L,''q'',''x'')',agente_a,b)), 'bloqueado'),
    ('FAQ de B no agente de A', pg_temp.tenta('service_role',NULL,format('insert into knowledge_faqs(agent_id,organization_id,question,answer) values(%L,%L,''q'',''x'')',agente_a,b)), 'bloqueado'),
    ('documento de B no agente de A', pg_temp.tenta('service_role',NULL,format('update knowledge_documents set agent_id=%L where id=%L',agente_a,doc_b)), 'bloqueado'),
    ('trecho de B no documento de A', pg_temp.tenta('service_role',NULL,format('update knowledge_chunks set document_id=%L where document_id=%L and chunk_index=0',doc_a,doc_b)), 'bloqueado'),
    ('instância de B com agente de A', pg_temp.tenta('service_role',NULL,format('update evolution_instances set active_agent_id=%L where id=%L',agente_a,inst_b)), 'bloqueado'),
    ('mensagem de B na conversa de A', pg_temp.tenta('service_role',NULL,format('insert into messages(conversation_id,organization_id,role,content) values(%L,%L,''system'',''x'')',conv_a,b)), 'bloqueado'),
    ('nota de B na conversa de A', pg_temp.tenta('authenticated',dono_b,format('insert into conversation_notes(conversation_id,organization_id,user_id,content) values(%L,%L,%L,''x'')',conv_a,b,dono_b)), 'bloqueado'),
    ('métrica de B na conversa de A', pg_temp.tenta('service_role',NULL,format('insert into conversation_metrics(conversation_id,organization_id) values(%L,%L)',conv_a,b)), 'bloqueado'),
    ('conversa de B com agente de A', pg_temp.tenta('service_role',NULL,format('update conversations set agent_id=%L where id=%L',agente_a,conv_b)), 'bloqueado'),
    ('conversa de B com instância de A', pg_temp.tenta('service_role',NULL,format('update conversations set evolution_instance_id=%L where id=%L',inst_a,conv_b)), 'bloqueado'),
    ('conversa de B com contato de A', pg_temp.tenta('service_role',NULL,format('update conversations set contact_id=%L where id=%L',cont_a,conv_b)), 'bloqueado'),
    ('instância aceita agente da própria empresa', pg_temp.tenta('service_role',NULL,format('update evolution_instances set active_agent_id=%L where id=%L',agente_a,inst_a)), '1');

  -- Criação de empresa e convites
  INSERT INTO r VALUES
    ('sem login não cria empresa', pg_temp.tenta('anon',NULL,'insert into organizations(name,slug) values(''z'',''t-z'')'), 'bloqueado'),
    ('sem login não cria empresa pela função', pg_temp.tenta('anon',NULL,'select (create_organization(''z'',''t-z'')).plan'), 'bloqueado'),
    ('empresa não nasce enterprise', pg_temp.tenta('authenticated',estranho,'insert into organizations(name,slug,plan) values(''z'',''t-z'',''enterprise'')'), 'bloqueado'),
    ('usuário cria a primeira empresa', pg_temp.tenta('authenticated',estranho,'select (create_organization(''Z'',''t-z'')).plan',true), 'free'),
    ('e vira dono dela', pg_temp.tenta('authenticated',estranho,'select m.role from organization_members m join organizations o on o.id=m.organization_id where o.slug=''t-z'''), 'owner'),
    ('estranho não entra sozinho', pg_temp.tenta('authenticated',estranho,format('insert into organization_members(organization_id,user_id,role) values(%L,%L,''agent'')',a,estranho)), 'bloqueado'),
    ('estranho não aceita convite alheio', pg_temp.tenta('authenticated',estranho,format('select accept_invitation(%L)::text',convite_a)), 'bloqueado'),
    ('sem login não aceita convite', pg_temp.tenta('anon',NULL,format('select accept_invitation(%L)::text',convite_a)), 'bloqueado'),
    ('e-mail não confirmado não aceita convite', pg_temp.tenta('authenticated',sem_confirmar,format('select accept_invitation(%L)::text',convite_p)), 'bloqueado'),
    ('convidado vê o próprio convite', pg_temp.tenta('authenticated',convidado,'select count(*) from organization_invitations'), '1'),
    ('convidado aceita', pg_temp.tenta('authenticated',convidado,format('select accept_invitation(%L)::text',convite_a),true), 'ok');
  INSERT INTO r VALUES -- comando separado: precisa enxergar o convite já aceito
    ('e entra com o papel certo', (SELECT role FROM organization_members WHERE user_id=convidado AND organization_id=a), 'admin'),
    ('convite não serve duas vezes', pg_temp.tenta('authenticated',convidado,format('select accept_invitation(%L)::text',convite_a)), 'bloqueado');

  -- Integridade
  INSERT INTO r VALUES
    ('mesma mensagem em outra empresa é aceita', pg_temp.tenta('service_role',NULL,format('insert into messages(conversation_id,organization_id,role,evolution_message_id) values(%L,%L,''contact'',''t-msg'')',conv_b,b)), '1'),
    ('mensagem repetida na conversa é recusada', pg_temp.tenta('service_role',NULL,format('insert into messages(conversation_id,organization_id,role,evolution_message_id) values(%L,%L,''contact'',''t-msg'')',conv_a,a)), 'bloqueado'),
    ('segunda conversa aberta igual é recusada', pg_temp.tenta('service_role',NULL,format('insert into conversations(organization_id,agent_id,evolution_instance_id,contact_id) values(%L,%L,%L,%L)',a,agente_a,inst_a,cont_a)), 'bloqueado'),
    ('conversa em outro número é aceita', pg_temp.tenta('service_role',NULL,format('insert into conversations(organization_id,agent_id,evolution_instance_id,contact_id) values(%L,%L,%L,%L)',a,agente_a,inst_a2,cont_a)), '1'),
    ('atendimento humano exige horário', pg_temp.tenta('service_role',NULL,format('update conversations set is_human_takeover=true where id=%L',conv_a)), 'bloqueado'),
    ('trecho repetido é recusado', pg_temp.tenta('service_role',NULL,format('insert into knowledge_chunks(document_id,organization_id,content,embedding,chunk_index) select document_id,organization_id,content,embedding,chunk_index from knowledge_chunks where document_id=%L limit 1',doc_a)), 'bloqueado'),
    ('realtime ligado', (SELECT string_agg(tablename, ',' ORDER BY tablename) FROM pg_publication_tables WHERE pubname='supabase_realtime'), 'conversations,messages'),
    ('arquivos em pasta privada', (SELECT public::text FROM storage.buckets WHERE id='knowledge-documents'), 'false'),
    ('funções com search_path fixo', (SELECT count(*)::text FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proconfig IS NULL
       AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid=p.oid AND d.deptype='e')), '0');

  -- Busca: 300 trechos de A mais próximos não podem esconder os 3 de B
  PERFORM set_config('enable_seqscan','off',true), set_config('enable_bitmapscan','off',true), set_config('enable_sort','off',true);
  INSERT INTO r VALUES ('busca acha conteúdo de empresa pequena',
    pg_temp.tenta('service_role',NULL,format('select count(*) from search_knowledge_chunks(%L::vector,5,%L,%L)','[1,0'||zeros||']',b,agente_b)), '3');
  PERFORM set_config('enable_seqscan','on',true), set_config('enable_bitmapscan','on',true), set_config('enable_sort','on',true);

  -- Apagar não destrói histórico
  DELETE FROM agents WHERE id = agente_a;
  DELETE FROM evolution_instances WHERE id = inst_a;
  INSERT INTO r VALUES ('apagar agente e instância preserva a conversa', (SELECT count(*)::text FROM messages WHERE organization_id = a), '1');
  BEGIN DELETE FROM auth.users WHERE id = dono; x := 'ok'; EXCEPTION WHEN OTHERS THEN x := 'BLOQUEADO: ' || SQLERRM; END;
  INSERT INTO r VALUES ('usuário que convidou e anotou pode ser excluído', x, 'ok');
  DELETE FROM organizations WHERE id = a;
  INSERT INTO r VALUES ('apagar empresa apaga a chave do cofre', (SELECT count(*)::text FROM vault.decrypted_secrets WHERE decrypted_secret = 'chave-falsa-a'), '0');

  SELECT count(*), coalesce(array_agg(f) FILTER (WHERE f IS NOT NULL), '{}') INTO total, falhas
  FROM (SELECT pg_temp.confere(nome, obtido, esperado) f FROM r) s;
  IF cardinality(falhas) = 0 THEN RAISE EXCEPTION 'PASSOU: % testes (tudo desfeito de propósito)', total; END IF;
  RAISE EXCEPTION E'FALHOU: % de %\n- %', cardinality(falhas), total, array_to_string(falhas, E'\n- ');
END $teste$;
