create schema if not exists fluxo;
revoke all on schema fluxo from public;
create table fluxo.workspaces (
 id uuid primary key, settings jsonb not null,version bigint not null default 1,
 revoked boolean not null default false, last_call timestamptz,created_at timestamptz default now(),updated_at timestamptz default now()
);
insert into fluxo.workspaces(id,settings) values ('00000000-0000-4000-8000-000000000001','{"name":"Meu workspace","currency":"BRL","timezone":"America/Sao_Paulo","date_format":"DD/MM/AAAA","page_size":10,"auto_classify":true,"chart":"Linha","period":"Mês atual","compact":false}');
create table fluxo.platforms (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references fluxo.workspaces(id) default '00000000-0000-4000-8000-000000000001',
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),archived_at timestamptz,
 unique(workspace_id,id),
 name text not null,code text not null,unique(workspace_id,code)
);
create unique index platforms_name on fluxo.platforms(workspace_id,lower(name));
create table fluxo.products (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references fluxo.workspaces(id) default '00000000-0000-4000-8000-000000000001',
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),archived_at timestamptz,
 unique(workspace_id,id),
 name text not null,color text not null,description text
);
create unique index products_name on fluxo.products(workspace_id,lower(name));
create table fluxo.tags (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references fluxo.workspaces(id) default '00000000-0000-4000-8000-000000000001',
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),archived_at timestamptz,
 unique(workspace_id,id),
 name text not null,color text not null,description text
);
create unique index tags_name on fluxo.tags(workspace_id,lower(name));
create table fluxo.categories (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references fluxo.workspaces(id) default '00000000-0000-4000-8000-000000000001',
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),archived_at timestamptz,
 unique(workspace_id,id),
 name text not null,color text not null,description text,role text,unique(workspace_id,role)
);
create unique index categories_name on fluxo.categories(workspace_id,lower(name));
create table fluxo.accounts (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references fluxo.workspaces(id) default '00000000-0000-4000-8000-000000000001',
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),archived_at timestamptz,
 unique(workspace_id,id),
 name text not null,external_id text not null,platform_id uuid not null,product_id uuid,currency text not null,timezone text not null,provider text,status text,notes text,unique(workspace_id,platform_id,external_id),
 foreign key(workspace_id,platform_id) references fluxo.platforms(workspace_id,id),
 foreign key(workspace_id,product_id) references fluxo.products(workspace_id,id)
);

create table fluxo.rules (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references fluxo.workspaces(id) default '00000000-0000-4000-8000-000000000001',
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),archived_at timestamptz,
 unique(workspace_id,id),
 pattern text not null, mode text, priority integer, category_id uuid not null, platform_id uuid,product_id uuid, enabled boolean,ignore_case boolean,
 foreign key(workspace_id,platform_id) references fluxo.platforms(workspace_id,id),
 foreign key(workspace_id,product_id) references fluxo.products(workspace_id,id),
 foreign key(workspace_id,category_id) references fluxo.categories(workspace_id,id)
);

create table fluxo.expenses (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references fluxo.workspaces(id) default '00000000-0000-4000-8000-000000000001',
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),archived_at timestamptz,
 unique(workspace_id,id),
 date date not null,account_id uuid not null, campaign_name text not null,campaign_external_id text,category_id uuid not null,product_id uuid,tag_ids uuid[] not null default '{}',amount_minor bigint not null check(amount_minor between 0 and 999999999999),currency text not null check(currency in ('BRL','USD','EUR')),source text not null,notes text,granularity text not null check(granularity in ('daily_campaign','monthly_snapshot')),draft boolean not null default false,manual_category boolean default false,version int not null default 1,check(granularity='daily_campaign' or extract(day from date)=1),
 foreign key(workspace_id,product_id) references fluxo.products(workspace_id,id),
 foreign key(workspace_id,category_id) references fluxo.categories(workspace_id,id),
 foreign key(workspace_id,account_id) references fluxo.accounts(workspace_id,id)
);

create table fluxo.validations (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references fluxo.workspaces(id) default '00000000-0000-4000-8000-000000000001',
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),archived_at timestamptz,
 unique(workspace_id,id),
 payload jsonb not null, owner text not null, preview jsonb not null,revision bigint not null
);

create table fluxo.batches (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references fluxo.workspaces(id) default '00000000-0000-4000-8000-000000000001',
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),archived_at timestamptz,
 unique(workspace_id,id),
 validation_id uuid not null,request_key text not null,summary jsonb not null,period_start date,period_end date,platform text,source text,status text,duration int,unique(workspace_id,validation_id),unique(workspace_id,request_key),
 foreign key(workspace_id,validation_id) references fluxo.validations(workspace_id,id)
);

create table fluxo.revisions (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references fluxo.workspaces(id) default '00000000-0000-4000-8000-000000000001',
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),archived_at timestamptz,
 unique(workspace_id,id),
 expense_id uuid not null,batch_id uuid,before_data jsonb,after_data jsonb not null,actor text,
 foreign key(workspace_id,expense_id) references fluxo.expenses(workspace_id,id),
 foreign key(workspace_id,batch_id) references fluxo.batches(workspace_id,id)
);

create table fluxo.events (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references fluxo.workspaces(id) default '00000000-0000-4000-8000-000000000001',
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),archived_at timestamptz,
 unique(workspace_id,id),
 actor text not null,action text not null,detail jsonb
);

create table fluxo.limits (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references fluxo.workspaces(id) default '00000000-0000-4000-8000-000000000001',
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),archived_at timestamptz,
 unique(workspace_id,id),
 actor text not null,minute bigint,n int,unique(workspace_id,actor)
);

create unique index expense_identity on fluxo.expenses(workspace_id,account_id,campaign_external_id,date,currency,granularity) nulls not distinct
 where not draft and archived_at is null and (campaign_external_id is not null or granularity='monthly_snapshot');
create index expense_period on fluxo.expenses(workspace_id,currency,date);
create index expense_category on fluxo.expenses(workspace_id,category_id);
create index expense_product on fluxo.expenses(workspace_id,product_id);
create index revision_history on fluxo.revisions(workspace_id,expense_id,created_at);
create index revision_import on fluxo.revisions(workspace_id,batch_id);
create index batch_date on fluxo.batches(workspace_id,created_at);
create index audit_time on fluxo.events(workspace_id,created_at);
create function fluxo.check_tags() returns trigger language plpgsql set search_path='' as $$
begin
 if cardinality(new.tag_ids)<>(select count(*) from fluxo.tags where workspace_id=new.workspace_id and id=any(new.tag_ids)) then raise exception 'Tags inválidas'; end if;
 return new;
end $$;
create trigger expense_tags before insert or update on fluxo.expenses for each row execute function fluxo.check_tags();
insert into fluxo.platforms(name,code) values ('Meta Ads','meta_ads'),('Google Ads','google_ads'),('TikTok Ads','tiktok_ads');
insert into fluxo.categories(name,color,role) values ('Vendas','#8318ed','sales'),('Aquecimento','#ff923e','warm'),('Reconhecimento','#347aff',null),('Engajamento','#16b999',null),('Tráfego','#e75190',null),('Remarketing','#ffbd34',null),('Testes','#7166de',null),('Outros','#6e7f9f',null),('Pendente de classificação','#a7a6b5','pending');
do $$ declare r record; begin
 for r in select tablename from pg_tables where schemaname='fluxo' loop
 execute format('alter table fluxo.%I enable row level security',r.tablename);
 execute format('revoke all on fluxo.%I from public',r.tablename);
 end loop;
end $$;
