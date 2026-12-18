-- Keep the operations UI's "pending" payment state aligned with the RPC rule.
-- Safe to rerun after the operational schema has been created.
do $$
declare
  definition text;
  old_check text := $old$p_payment_status not in ('unpaid', 'paid', 'failed', 'refunded')$old$;
  new_check text := $new$p_payment_status not in ('unpaid', 'pending', 'paid', 'failed', 'refunded')$new$;
begin
  definition := pg_get_functiondef('public.admin_update_order(uuid, text, bigint, text, text)'::regprocedure);
  if position(old_check in definition) > 0 then
    execute replace(definition, old_check, new_check);
  elsif position(new_check in definition) = 0 then
    raise exception 'Could not locate the payment status validation in public.admin_update_order';
  end if;
end;
$$;
