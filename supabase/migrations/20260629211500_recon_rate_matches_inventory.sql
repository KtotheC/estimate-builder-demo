update public.price_book_versions
set
  rules = jsonb_set(rules, '{planningRates,recon}', rules #> '{planningRates,inv}', true),
  updated_at = now()
where rules #> '{planningRates,inv}' is not null
  and coalesce(rules #>> '{planningRates,recon}', '') is distinct from rules #>> '{planningRates,inv}';
