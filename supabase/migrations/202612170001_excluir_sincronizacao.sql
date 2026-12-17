-- O login de execução continua limitado pelas políticas do workspace.
do $$
begin
  if exists (select from pg_roles where rolname = 'fluxo_app') then
    grant delete on fluxo.expenses, fluxo.revisions, fluxo.batches, fluxo.validations to fluxo_app;
  end if;
end $$;
