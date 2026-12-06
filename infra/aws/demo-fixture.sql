\set ON_ERROR_STOP on
BEGIN;

\if :production
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM odonto.clinics) OR EXISTS (SELECT 1 FROM odonto.users) THEN
        RAISE EXCEPTION 'The production bootstrap requires an empty application database.';
    END IF;
END $$;
\endif

INSERT INTO odonto.clinics (id,slug,name)
VALUES (:'clinic', :'slug', 'Clínica de Demonstração 2.0');
INSERT INTO odonto.subscriptions (clinic_id,plan)
VALUES (:'clinic','clinic');

INSERT INTO odonto.units (id,clinic_id,code,name,address,city,uf,active)
VALUES (:'unit',:'clinic','DEMO','Unidade de Demonstração','Rua de Teste','São Paulo','SP',true);
INSERT INTO odonto.dentists (id,clinic_id,name,cro,cro_uf,state)
VALUES (:'dentist',:'clinic','Dentista de Demonstração','900001','SP','active');
INSERT INTO odonto.dentist_units (clinic_id,dentist_id,unit_id)
VALUES (:'clinic',:'dentist',:'unit');
INSERT INTO odonto.unit_hours (clinic_id,unit_id,weekday,opens,closes)
SELECT :'clinic',:'unit',weekday,480,1080 FROM generate_series(1,7) weekday;
INSERT INTO odonto.dentist_hours (clinic_id,dentist_id,unit_id,weekday,opens,closes,step)
SELECT :'clinic',:'dentist',:'unit',weekday,480,1080,30 FROM generate_series(1,7) weekday;
INSERT INTO odonto.procedures (id,clinic_id,code,name,duration,base_price,buffer_before,buffer_after,active)
VALUES (:'procedure',:'clinic','DEMO','Consulta de demonstração',30,100,0,0,true);
INSERT INTO odonto.patients (id,clinic_id,dentist_id,name,age_group,whatsapp,state)
VALUES (:'patient',:'clinic',:'dentist','Paciente Sintético','adult',false,'active');

INSERT INTO odonto.users (id,clinic_id,dentist_id,email,display_name,role,password_hash)
VALUES
  (:'operator',NULL,NULL,:'operator_email','Operação de demonstração','operator',:'operator_hash'),
  (:'admin',:'clinic',NULL,:'admin_email','Administração de demonstração','admin',:'admin_hash'),
  (:'reception',:'clinic',NULL,:'reception_email','Recepção de demonstração','reception',:'reception_hash'),
  (:'dentist_user',:'clinic',:'dentist',:'dentist_email','Dentista de demonstração','dentist',:'dentist_hash');

INSERT INTO odonto.audit (clinic_id,actor_id,action,object_id)
VALUES (:'clinic',:'operator','demonstration.fixture.created',:'clinic');
COMMIT;
