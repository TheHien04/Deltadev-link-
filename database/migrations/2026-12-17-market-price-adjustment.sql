-- Modest public price adjustment for the two weight-based sausage products.
-- The gift box remains unchanged until its net weight and packaging cost are confirmed.
update public.products
set price_vnd = 200000, updated_at = now()
where id = 'lap-xuong-classic';

update public.products
set price_vnd = 230000, updated_at = now()
where id = 'lap-xuong-extra-lean';
