\pset format unaligned
\pset tuples_only on
\pset fieldsep '|'
SET search_path = pg_catalog;
CREATE TEMP VIEW rel AS SELECT * FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relname NOT IN ('schema_migrations','schema_migrations_pkey');
CREATE TEMP VIEW fn AS SELECT p.*, p.oid::regprocedure::text AS sig FROM pg_proc p WHERE p.pronamespace='public'::regnamespace;
CREATE FUNCTION pg_temp.acl(a aclitem[], d aclitem[]) RETURNS text LANGUAGE sql AS $$
 SELECT coalesce(string_agg(format('%s>%s:%s%s', grantor::regrole, CASE grantee WHEN 0 THEN 'PUBLIC' ELSE grantee::regrole::text END, privilege_type, CASE WHEN is_grantable THEN '*' ELSE '' END), ',' ORDER BY grantee, privilege_type), '-') FROM aclexplode(coalesce(a,d)) $$;
SELECT 'extension', extname, extversion, extnamespace::regnamespace FROM pg_extension ORDER BY 2;
SELECT 'schema', nspname, nspowner::regrole, pg_temp.acl(nspacl, acldefault('n',nspowner)) FROM pg_namespace WHERE nspname !~ '^pg_|^information_schema$' ORDER BY 2;
SELECT 'defacl', defaclrole::regrole, defaclnamespace, defaclobjtype, pg_temp.acl(defaclacl,NULL) FROM pg_default_acl ORDER BY 2,3,4;
SELECT 'rel', relname, relkind, relowner::regrole, relpersistence, relrowsecurity, relforcerowsecurity, relreplident, coalesce(reloptions::text,'-'), pg_temp.acl(relacl, acldefault(CASE relkind WHEN 'S' THEN 's' ELSE 'r' END::"char", relowner)) FROM rel WHERE relkind<>'i' ORDER BY 2;
SELECT 'col', c.relname, row_number() OVER (PARTITION BY c.oid ORDER BY a.attnum), a.attname, format_type(a.atttypid,a.atttypmod), a.attnotnull, a.attidentity, a.attgenerated, a.attcollation::regcollation, a.attstorage, a.attcompression, a.attstattarget, coalesce(pg_get_expr(d.adbin,d.adrelid),'-'), coalesce(nullif(ARRAY(SELECT o FROM unnest(a.attoptions) o WHERE o NOT LIKE 'pg\_attver=%' ORDER BY o),'{}')::text,'-'), pg_temp.acl(a.attacl,NULL) FROM rel c JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum WHERE c.relkind IN ('r','p','v','m') ORDER BY 2,3;
SELECT 'con', conrelid::regclass, conname, contype, condeferrable, condeferred, convalidated, conenforced, connoinherit, pg_get_constraintdef(oid) FROM pg_constraint WHERE connamespace='public'::regnamespace AND conrelid::regclass::text !~ 'schema_migrations' ORDER BY conrelid::regclass::text, conname;
SELECT 'idx', c.relname, i.indisvalid, i.indisready, i.indislive, i.indisclustered, i.indisreplident, pg_get_indexdef(i.indexrelid) FROM pg_index i JOIN rel c ON c.oid=i.indexrelid ORDER BY 2;
SELECT 'pol', polrelid::regclass, polname, polcmd, polpermissive, (SELECT string_agg(CASE r WHEN 0 THEN 'PUBLIC' ELSE r::regrole::text END, ',' ORDER BY r) FROM unnest(polroles) r), coalesce(pg_get_expr(polqual,polrelid),'-'), coalesce(pg_get_expr(polwithcheck,polrelid),'-') FROM pg_policy ORDER BY polrelid::regclass::text, polname;
SELECT 'fn', sig, proowner::regrole, prosecdef, proleakproof, provolatile, proparallel, coalesce(proconfig::text,'-'), pg_temp.acl(proacl, acldefault('f',proowner)), md5(pg_get_functiondef(oid)) FROM fn WHERE prokind<>'a' ORDER BY 2;
SELECT 'trg', tgrelid::regclass, tgname, tgenabled, tgdeferrable, tginitdeferred, pg_get_triggerdef(oid) FROM pg_trigger WHERE NOT tgisinternal ORDER BY tgrelid::regclass::text, tgname;
SELECT 'seq', s.seqrelid::regclass, seqtypid::regtype, seqstart, seqincrement, seqmax, seqmin, seqcache, seqcycle, (SELECT string_agg(d.refobjid::regclass||'.'||a.attname||':'||d.deptype::text,',') FROM pg_depend d JOIN pg_attribute a ON a.attrelid=d.refobjid AND a.attnum=d.refobjsubid WHERE d.objid=s.seqrelid AND d.deptype IN ('a','i')) FROM pg_sequence s ORDER BY s.seqrelid::regclass::text;
SELECT 'type', typname, typtype, typowner::regrole, pg_temp.acl(typacl, acldefault('T',typowner)), (SELECT string_agg(enumlabel, ',' ORDER BY enumsortorder) FROM pg_enum WHERE enumtypid=t.oid) FROM pg_type t WHERE typnamespace='public'::regnamespace AND typtype IN ('e','d','r') ORDER BY 2;
SELECT 'stat', stxname, pg_get_statisticsobjdef(oid) FROM pg_statistic_ext ORDER BY 2;
SELECT 'evt', evtname, evtevent, evtenabled FROM pg_event_trigger ORDER BY 2;
SELECT 'pub', pubname, puballtables FROM pg_publication ORDER BY 2;
SELECT 'comment', pg_describe_object(classoid,objoid,objsubid), md5(description) FROM pg_description WHERE objoid >= 16384 ORDER BY 2;
SELECT 'other', 'opclass/operator/cast/rule', (SELECT count(*) FROM pg_opclass WHERE oid>=16384), (SELECT count(*) FROM pg_operator WHERE oid>=16384), (SELECT count(*) FROM pg_cast WHERE oid>=16384), (SELECT count(*) FROM pg_rewrite w JOIN rel ON rel.oid=w.ev_class);
SELECT format('SELECT %L, %L, count(*), coalesce(md5(string_agg(t::text, E''\n'' ORDER BY t::text)), ''-'') FROM %s t;', 'data', relname, oid::regclass) FROM rel WHERE relkind='r' ORDER BY relname \gexec
