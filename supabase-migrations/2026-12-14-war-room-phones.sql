alter table public.sales_pipeline add column if not exists crm_phones text[];
comment on column public.sales_pipeline.crm_phones is 'Validated contact numbers from 8X phones and description. Primary phone stays independent. NULL means not yet checked.';
