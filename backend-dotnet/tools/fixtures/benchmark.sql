BEGIN;

INSERT INTO odonto.clinics (id,slug,name)
SELECT md5('bench clinic '||n)::uuid,'bench-'||n,'Clínica Sintética '||n FROM generate_series(1,10) AS x(n);
INSERT INTO odonto.subscriptions (clinic_id,plan)
SELECT id,'clinic' FROM odonto.clinics WHERE slug LIKE 'bench-%';
INSERT INTO odonto.users (id,clinic_id,email,display_name,role,password_hash)
SELECT md5('bench user '||n)::uuid,md5('bench clinic '||n)::uuid,'bench-'||n||'@example.test',
  'Recepção Sintética','reception',(SELECT password_hash FROM odonto.users WHERE email='recepcao@clinica.example.test')
FROM generate_series(1,10) AS x(n);

INSERT INTO odonto.units (id,clinic_id,code,name,address,city,uf,active)
SELECT md5('bench unit '||n)::uuid,md5('bench clinic '||n)::uuid,'U1',
 'Unidade Sintética','Rua de Teste','São Paulo','SP',true FROM generate_series(1,10) AS x(n);
INSERT INTO odonto.dentists (id,clinic_id,name,cro,cro_uf,state)
SELECT md5('bench dentist '||n)::uuid,md5('bench clinic '||n)::uuid,'Dentista Sintético','TESTE-'||n,'SP','active'
FROM generate_series(1,10) AS x(n);
INSERT INTO odonto.dentist_units (clinic_id,dentist_id,unit_id)
SELECT md5('bench clinic '||n)::uuid,md5('bench dentist '||n)::uuid,md5('bench unit '||n)::uuid
FROM generate_series(1,10) AS x(n);
INSERT INTO odonto.unit_hours (clinic_id,unit_id,weekday,opens,closes)
SELECT md5('bench clinic '||n)::uuid,md5('bench unit '||n)::uuid,w,480,1080
FROM generate_series(1,10) AS x(n) CROSS JOIN generate_series(1,7) AS y(w);
INSERT INTO odonto.dentist_hours (clinic_id,dentist_id,unit_id,weekday,opens,closes,step)
SELECT md5('bench clinic '||n)::uuid,md5('bench dentist '||n)::uuid,md5('bench unit '||n)::uuid,w,480,1080,30
FROM generate_series(1,10) AS x(n) CROSS JOIN generate_series(1,7) AS y(w);
INSERT INTO odonto.procedures (id,clinic_id,code,name,duration,base_price,buffer_before,buffer_after,active)
SELECT md5('bench procedure '||n)::uuid,md5('bench clinic '||n)::uuid,'P1','Consulta Sintética',30,
  100,0,0,true FROM generate_series(1,10) AS x(n);
INSERT INTO odonto.patients (id,clinic_id,dentist_id,name,age_group,phone,whatsapp,state)
SELECT md5('bench patient '||n||'/'||i)::uuid,md5('bench clinic '||n)::uuid,md5('bench dentist '||n)::uuid,
       'Paciente Sintético '||i,'adult','11999990000',false,'active'
FROM generate_series(1,10) AS x(n) CROSS JOIN generate_series(1,5000) AS y(i);
INSERT INTO odonto.appointments (id,clinic_id,dentist_id,unit_id,patient_id,procedure_id,mode,
 starts_at,ends_at,busy_start,busy_end,duration,amount,currency,price_source,status,source)
SELECT md5('bench appointment '||n||'/'||i)::uuid,md5('bench clinic '||n)::uuid,
 md5('bench dentist '||n)::uuid,md5('bench unit '||n)::uuid,md5('bench patient '||n||'/'||i)::uuid,
 md5('bench procedure '||n)::uuid,'private',ts,ts+interval '30 minutes',ts,ts+interval '30 minutes',
 30,100,'BRL','base','completed','manual'
FROM generate_series(1,10) AS x(n) CROSS JOIN generate_series(1,5000) AS y(i)
CROSS JOIN LATERAL (SELECT now() - interval '150 days' + i * interval '15 minutes' AS ts) times;

ANALYZE odonto.patients;
ANALYZE odonto.appointments;
COMMIT;
