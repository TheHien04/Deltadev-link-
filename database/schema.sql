-- DeltaDev Link operational store schema for Supabase Postgres.
-- Apply once in the Supabase SQL Editor or through the Supabase CLI.
create extension if not exists pgcrypto;

create table if not exists public.products (
  id text primary key,
  name_vi text not null,
  name_en text not null,
  unit text not null check (unit in ('kg', 'box')),
  category text not null check (category in ('sausage', 'gift')),
  price_vnd bigint not null check (price_vnd > 0),
  active boolean not null default true,
  stock_on_hand integer,
  stock_reserved integer not null default 0 check (stock_reserved >= 0),
  updated_at timestamptz not null default now(),
  check (stock_on_hand is null or stock_on_hand >= stock_reserved)
);

insert into public.products (id, name_vi, name_en, unit, category, price_vnd)
values
  ('lap-xuong-classic', 'Lạp Xưởng Truyền Thống', 'Heritage Classic Link', 'kg', 'sausage', 200000),
  ('lap-xuong-gift', 'Hộp Quà Tặng', 'Gift Package', 'box', 'gift', 205000),
  ('lap-xuong-extra-lean', 'Nạc Đặc Biệt', 'Extra Lean', 'kg', 'sausage', 230000)
on conflict (id) do nothing;

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_code text not null unique,
  idempotency_key uuid not null unique,
  tracking_token_hash text not null,
  customer_name text not null,
  phone text not null,
  address text not null,
  note text not null default '',
  privacy_consent_at timestamptz not null default now(),
  payment_method text not null check (payment_method in ('COD', 'bank_transfer', 'momo', 'zalopay', 'vnpay')),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'pending', 'paid', 'failed', 'refunded')),
  status text not null default 'pending_confirmation' check (status in ('pending_confirmation', 'confirmed', 'processing', 'out_for_delivery', 'delivered', 'cancelled')),
  subtotal_vnd bigint not null check (subtotal_vnd > 0),
  delivery_fee_vnd bigint check (delivery_fee_vnd is null or delivery_fee_vnd >= 0),
  total_vnd bigint check (total_vnd is null or total_vnd >= subtotal_vnd),
  tracking_number text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.orders add column if not exists privacy_consent_at timestamptz not null default now();

create table if not exists public.order_items (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id text not null references public.products(id),
  product_name_vi text not null,
  product_name_en text not null,
  unit text not null,
  unit_price_vnd bigint not null check (unit_price_vnd > 0),
  quantity integer not null check (quantity between 1 and 20),
  line_total_vnd bigint not null check (line_total_vnd > 0)
);

create table if not exists public.order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  event_type text not null,
  message_vi text not null,
  message_en text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.order_admin_adjustments (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  previous_delivery_fee_vnd bigint not null check (previous_delivery_fee_vnd >= 0),
  new_delivery_fee_vnd bigint not null check (new_delivery_fee_vnd >= 0),
  previous_total_vnd bigint not null check (previous_total_vnd > 0),
  new_total_vnd bigint not null check (new_total_vnd > 0),
  reason text not null check (length(btrim(reason)) between 8 and 500),
  created_at timestamptz not null default now()
);
comment on table public.order_admin_adjustments is 'Internal reason and before/after values for manual delivery-fee corrections. Never exposed by customer tracking.';

create table if not exists public.payment_attempts (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  provider text not null check (provider in ('momo', 'zalopay', 'vnpay')),
  provider_transaction_id text,
  provider_order_reference text not null unique,
  amount_vnd bigint not null check (amount_vnd > 0),
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'expired', 'refunded')),
  checkout_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.admin_login_attempts (
  ip_digest text primary key,
  attempts integer not null default 0 check (attempts >= 0),
  window_started_at timestamptz not null default now(),
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.admin_sessions (
  session_id_hash text primary key check (session_id_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.storefront_order_rate_limits (
  ip_digest text primary key,
  attempts integer not null default 0 check (attempts >= 0),
  window_started_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists orders_status_created_idx on public.orders (status, created_at desc);
create index if not exists order_events_order_created_idx on public.order_events (order_id, created_at);
create index if not exists order_admin_adjustments_order_created_idx on public.order_admin_adjustments (order_id, created_at desc);
create index if not exists payment_attempts_order_idx on public.payment_attempts (order_id, created_at desc);
create index if not exists admin_sessions_expiry_idx on public.admin_sessions (expires_at);

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists products_touch_updated_at on public.products;
create trigger products_touch_updated_at before update on public.products
for each row execute function public.touch_updated_at();
drop trigger if exists orders_touch_updated_at on public.orders;
create trigger orders_touch_updated_at before update on public.orders
for each row execute function public.touch_updated_at();
drop trigger if exists payment_attempts_touch_updated_at on public.payment_attempts;
create trigger payment_attempts_touch_updated_at before update on public.payment_attempts
for each row execute function public.touch_updated_at();

create or replace function public.create_storefront_order(
  p_order_code text,
  p_idempotency_key uuid,
  p_tracking_token_hash text,
  p_customer_name text,
  p_phone text,
  p_address text,
  p_note text,
  p_payment_method text,
  p_privacy_consent boolean,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  existing_order public.orders%rowtype;
  order_id uuid := gen_random_uuid();
  item jsonb;
  product_row public.products%rowtype;
  item_quantity integer;
  subtotal bigint := 0;
begin
  if p_customer_name is null or length(btrim(p_customer_name)) not between 2 and 80 then
    raise exception 'INVALID_CUSTOMER_NAME';
  end if;
  if p_phone is null or length(regexp_replace(p_phone, '\D', '', 'g')) not between 9 and 11 then
    raise exception 'INVALID_PHONE';
  end if;
  if p_address is null or length(btrim(p_address)) not between 8 and 240 then
    raise exception 'INVALID_ADDRESS';
  end if;
  if p_payment_method not in ('COD', 'bank_transfer', 'momo', 'zalopay', 'vnpay') then
    raise exception 'INVALID_PAYMENT_METHOD';
  end if;
  if p_privacy_consent is distinct from true then raise exception 'PRIVACY_CONSENT_REQUIRED'; end if;
  select * into existing_order from public.orders where idempotency_key = p_idempotency_key;
  if found then
    if existing_order.tracking_token_hash <> p_tracking_token_hash then raise exception 'IDEMPOTENCY_CONFLICT'; end if;
    return jsonb_build_object(
      'id', existing_order.id, 'code', existing_order.order_code,
      'subtotalVnd', existing_order.subtotal_vnd, 'status', existing_order.status,
      'createdAt', existing_order.created_at
    );
  end if;
  if jsonb_typeof(p_items) <> 'array' then raise exception 'INVALID_ITEMS'; end if;
  if jsonb_array_length(p_items) not between 1 and 10 then raise exception 'INVALID_ITEMS'; end if;

  if exists (
    select 1
    from jsonb_array_elements(p_items) as incoming(value)
    group by incoming.value->>'productId'
    having count(*) > 1
  ) then
    raise exception 'DUPLICATE_PRODUCT';
  end if;

  for item in select value from jsonb_array_elements(p_items)
  loop
    item_quantity := (item->>'quantity')::integer;
    if item_quantity not between 1 and 20 then raise exception 'INVALID_QUANTITY'; end if;
    select * into product_row from public.products where id = item->>'productId' and active = true;
    if not found then raise exception 'PRODUCT_UNAVAILABLE'; end if;
    if product_row.stock_on_hand is not null and product_row.stock_on_hand - product_row.stock_reserved < item_quantity then
      raise exception 'INSUFFICIENT_STOCK';
    end if;
    subtotal := subtotal + product_row.price_vnd * item_quantity;
  end loop;

  insert into public.orders (
    id, order_code, idempotency_key, tracking_token_hash, customer_name,
    phone, address, note, payment_method, subtotal_vnd
  ) values (
    order_id, p_order_code, p_idempotency_key, p_tracking_token_hash,
    btrim(p_customer_name), regexp_replace(p_phone, '\s', '', 'g'),
    btrim(p_address), coalesce(left(p_note, 500), ''), p_payment_method, subtotal
  ) on conflict (idempotency_key) do nothing;

  if not found then
    select * into existing_order from public.orders where idempotency_key = p_idempotency_key;
    if existing_order.tracking_token_hash <> p_tracking_token_hash then raise exception 'IDEMPOTENCY_CONFLICT'; end if;
    return jsonb_build_object(
      'id', existing_order.id, 'code', existing_order.order_code,
      'subtotalVnd', existing_order.subtotal_vnd, 'status', existing_order.status,
      'createdAt', existing_order.created_at
    );
  end if;

  for item in select value from jsonb_array_elements(p_items)
  loop
    select * into product_row from public.products where id = item->>'productId';
    item_quantity := (item->>'quantity')::integer;
    insert into public.order_items (
      order_id, product_id, product_name_vi, product_name_en, unit,
      unit_price_vnd, quantity, line_total_vnd
    ) values (
      order_id, product_row.id, product_row.name_vi, product_row.name_en,
      product_row.unit, product_row.price_vnd, item_quantity,
      product_row.price_vnd * item_quantity
    );
  end loop;

  insert into public.order_events (order_id, event_type, message_vi, message_en)
  values (order_id, 'pending_confirmation', 'Đã nhận yêu cầu; chờ shop xác nhận.', 'Request received; waiting for shop confirmation.');

  return jsonb_build_object(
    'id', order_id, 'code', p_order_code, 'subtotalVnd', subtotal,
    'status', 'pending_confirmation', 'createdAt', now()
  );
end;
$$;

create or replace function public.admin_update_order(
  p_order_id uuid,
  p_new_status text,
  p_delivery_fee_vnd bigint default null,
  p_payment_status text default null,
  p_tracking_number text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  order_row public.orders%rowtype;
  item_row record;
  old_status text;
  old_payment_status text;
  old_tracking_number text;
  old_delivery_fee_vnd bigint;
  next_payment_status text;
  next_fee bigint;
begin
  select * into order_row from public.orders where id = p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  old_status := order_row.status;
  old_payment_status := order_row.payment_status;
  old_tracking_number := order_row.tracking_number;
  old_delivery_fee_vnd := order_row.delivery_fee_vnd;
  if p_new_status not in ('pending_confirmation', 'confirmed', 'processing', 'out_for_delivery', 'delivered', 'cancelled') then raise exception 'INVALID_STATUS'; end if;
  if p_payment_status is not null and p_payment_status not in ('unpaid', 'pending', 'paid', 'failed', 'refunded') then raise exception 'INVALID_PAYMENT_STATUS'; end if;
  if p_payment_status is not null and p_payment_status is distinct from order_row.payment_status then
    if order_row.payment_status = 'refunded'
       or (order_row.payment_status = 'paid' and p_payment_status <> 'refunded')
       or (p_payment_status = 'refunded' and order_row.payment_status <> 'paid') then
      raise exception 'INVALID_PAYMENT_TRANSITION';
    end if;
  end if;
  if p_delivery_fee_vnd is not null and p_delivery_fee_vnd < 0 then raise exception 'INVALID_DELIVERY_FEE'; end if;
  if order_row.total_vnd is not null
     and p_delivery_fee_vnd is not null
     and p_delivery_fee_vnd is distinct from order_row.delivery_fee_vnd then
    raise exception 'ORDER_TOTAL_LOCKED';
  end if;

  if p_new_status <> order_row.status then
    if not (
      (order_row.status = 'pending_confirmation' and p_new_status in ('confirmed', 'cancelled')) or
      (order_row.status = 'confirmed' and p_new_status in ('processing', 'cancelled')) or
      (order_row.status = 'processing' and p_new_status in ('out_for_delivery', 'cancelled')) or
      (order_row.status = 'out_for_delivery' and p_new_status = 'delivered')
    ) then raise exception 'INVALID_STATUS_TRANSITION'; end if;

    if p_new_status = 'confirmed' then
      next_fee := coalesce(p_delivery_fee_vnd, order_row.delivery_fee_vnd);
      if next_fee is null then raise exception 'DELIVERY_FEE_REQUIRED'; end if;
      for item_row in select * from public.order_items where order_id = order_row.id loop
        update public.products
          set stock_reserved = stock_reserved + item_row.quantity
          where id = item_row.product_id
            and stock_on_hand is not null
            and stock_on_hand - stock_reserved >= item_row.quantity;
        if not found then raise exception 'INVENTORY_NOT_CONFIGURED_OR_INSUFFICIENT'; end if;
      end loop;
      update public.orders set delivery_fee_vnd = next_fee, total_vnd = subtotal_vnd + next_fee where id = order_row.id;
    elsif p_new_status = 'cancelled' and order_row.status in ('confirmed', 'processing') then
      for item_row in select * from public.order_items where order_id = order_row.id loop
        update public.products set stock_reserved = stock_reserved - item_row.quantity
        where id = item_row.product_id and stock_reserved >= item_row.quantity;
      end loop;
    elsif p_new_status = 'delivered' then
      for item_row in select * from public.order_items where order_id = order_row.id loop
        update public.products
          set stock_on_hand = stock_on_hand - item_row.quantity,
              stock_reserved = stock_reserved - item_row.quantity
          where id = item_row.product_id
            and stock_on_hand >= item_row.quantity
            and stock_reserved >= item_row.quantity;
        if not found then raise exception 'INVENTORY_RESERVATION_MISSING'; end if;
      end loop;
    end if;
  end if;

  next_payment_status := coalesce(p_payment_status, order_row.payment_status);
  if p_new_status = 'delivered' and order_row.payment_method = 'COD' and p_payment_status is null then
    next_payment_status := 'paid';
  end if;
  if next_payment_status = 'paid' and order_row.total_vnd is null and p_new_status <> 'confirmed' then
    raise exception 'ORDER_TOTAL_NOT_CONFIRMED';
  end if;

  update public.orders
    set status = p_new_status,
        payment_status = next_payment_status,
        tracking_number = coalesce(nullif(left(btrim(p_tracking_number), 80), ''), tracking_number),
        delivery_fee_vnd = coalesce(p_delivery_fee_vnd, delivery_fee_vnd),
        total_vnd = case when p_new_status = 'confirmed' then subtotal_vnd + coalesce(p_delivery_fee_vnd, delivery_fee_vnd) else total_vnd end
    where id = order_row.id
    returning * into order_row;

  if order_row.status is distinct from old_status then
    insert into public.order_events (order_id, event_type, message_vi, message_en)
    values (
      order_row.id,
      order_row.status,
      case order_row.status
        when 'confirmed' then 'Shop đã xác nhận đơn và phí giao.'
        when 'processing' then 'Shop đang chuẩn bị đơn hàng.'
        when 'out_for_delivery' then 'Đơn hàng đang được giao.'
        when 'delivered' then 'Đơn hàng đã giao.'
        when 'cancelled' then 'Đơn hàng đã được hủy.'
        else 'Trạng thái đơn hàng đã cập nhật.'
      end,
      case order_row.status
        when 'confirmed' then 'Shop confirmed the order and delivery fee.'
        when 'processing' then 'The shop is preparing the order.'
        when 'out_for_delivery' then 'The order is out for delivery.'
        when 'delivered' then 'The order was delivered.'
        when 'cancelled' then 'The order was cancelled.'
        else 'Order status updated.'
      end
    );
  end if;

  if order_row.payment_status is distinct from old_payment_status then
    insert into public.order_events (order_id, event_type, message_vi, message_en)
    values (
      order_row.id,
      'payment_' || order_row.payment_status,
      case order_row.payment_status
        when 'paid' then 'Shop đã xác nhận thanh toán.'
        when 'refunded' then 'Khoản thanh toán đã được hoàn.'
        when 'failed' then 'Thanh toán không thành công.'
        when 'pending' then 'Đang chờ thanh toán.'
        else 'Trạng thái thanh toán đã cập nhật.'
      end,
      case order_row.payment_status
        when 'paid' then 'The shop confirmed payment.'
        when 'refunded' then 'The payment was refunded.'
        when 'failed' then 'The payment failed.'
        when 'pending' then 'Payment is pending.'
        else 'Payment status updated.'
      end
    );
  end if;

  if order_row.tracking_number is distinct from old_tracking_number then
    insert into public.order_events (order_id, event_type, message_vi, message_en)
    values (order_row.id, 'tracking_updated', 'Shop đã cập nhật mã vận đơn.', 'The shop updated the carrier tracking number.');
  end if;

  if order_row.delivery_fee_vnd is distinct from old_delivery_fee_vnd then
    insert into public.order_events (order_id, event_type, message_vi, message_en)
    values (order_row.id, 'delivery_fee_updated', 'Shop đã cập nhật phí giao.', 'The shop updated the delivery fee.');
  end if;

  return jsonb_build_object(
    'id', order_row.id, 'code', order_row.order_code, 'status', order_row.status,
    'paymentStatus', order_row.payment_status, 'subtotalVnd', order_row.subtotal_vnd,
    'deliveryFeeVnd', order_row.delivery_fee_vnd, 'totalVnd', order_row.total_vnd,
    'trackingNumber', order_row.tracking_number, 'updatedAt', order_row.updated_at
  );
end;
$$;

create or replace function public.admin_update_inventory(p_product_id text, p_stock_on_hand integer)
returns public.products
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare updated_product public.products%rowtype;
begin
  if p_stock_on_hand < 0 then raise exception 'INVALID_STOCK'; end if;
  update public.products set stock_on_hand = p_stock_on_hand
    where id = p_product_id and stock_reserved <= p_stock_on_hand
    returning * into updated_product;
  if not found then raise exception 'PRODUCT_NOT_FOUND_OR_BELOW_RESERVED_STOCK'; end if;
  return updated_product;
end;
$$;

create or replace function public.admin_adjust_confirmed_delivery_fee(
  p_order_id uuid,
  p_new_delivery_fee_vnd bigint,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  order_row public.orders%rowtype;
  clean_reason text := btrim(coalesce(p_reason, ''));
  old_delivery_fee_vnd bigint;
  old_total_vnd bigint;
  adjusted_total bigint;
begin
  if p_new_delivery_fee_vnd is null or p_new_delivery_fee_vnd < 0 then
    raise exception 'INVALID_DELIVERY_FEE';
  end if;
  if length(clean_reason) not between 8 and 500 then
    raise exception 'INVALID_ADJUSTMENT_REASON';
  end if;

  select * into order_row from public.orders where id = p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if order_row.total_vnd is null or order_row.delivery_fee_vnd is null then
    raise exception 'ORDER_TOTAL_NOT_CONFIRMED';
  end if;
  if order_row.status = 'cancelled' then raise exception 'ORDER_NOT_ADJUSTABLE'; end if;
  if order_row.payment_status in ('paid', 'refunded') then
    raise exception 'ORDER_PAYMENT_ALREADY_SETTLED';
  end if;
  if p_new_delivery_fee_vnd = order_row.delivery_fee_vnd then
    raise exception 'NO_ADJUSTMENT_REQUIRED';
  end if;

  old_delivery_fee_vnd := order_row.delivery_fee_vnd;
  old_total_vnd := order_row.total_vnd;
  adjusted_total := order_row.subtotal_vnd + p_new_delivery_fee_vnd;
  update public.orders
    set delivery_fee_vnd = p_new_delivery_fee_vnd,
        total_vnd = adjusted_total
    where id = order_row.id
    returning * into order_row;

  insert into public.order_admin_adjustments (
    order_id, previous_delivery_fee_vnd, new_delivery_fee_vnd,
    previous_total_vnd, new_total_vnd, reason
  ) values (
    order_row.id, old_delivery_fee_vnd, p_new_delivery_fee_vnd,
    old_total_vnd, adjusted_total, clean_reason
  );
  insert into public.order_events (order_id, event_type, message_vi, message_en)
  values (
    order_row.id, 'delivery_fee_updated',
    'Shop đã điều chỉnh phí giao và tổng tiền; vui lòng xem số tiền mới.',
    'The shop adjusted the delivery fee and total; please review the updated amount.'
  );

  return jsonb_build_object(
    'id', order_row.id, 'code', order_row.order_code, 'status', order_row.status,
    'paymentStatus', order_row.payment_status, 'subtotalVnd', order_row.subtotal_vnd,
    'deliveryFeeVnd', order_row.delivery_fee_vnd, 'totalVnd', order_row.total_vnd,
    'trackingNumber', order_row.tracking_number, 'updatedAt', order_row.updated_at
  );
end;
$$;

create or replace function public.admin_login_rate_limit(p_ip_digest text, p_action text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare attempt_row public.admin_login_attempts%rowtype;
begin
  delete from public.admin_login_attempts
    where updated_at < now() - interval '7 days'
      and (locked_until is null or locked_until <= now());
  if p_action is null or p_action not in ('attempt', 'success')
     or p_ip_digest is null or p_ip_digest !~ '^[0-9a-f]{64}$' then
    raise exception 'INVALID_LOGIN_RATE_LIMIT_INPUT';
  end if;
  if p_action = 'success' then
    delete from public.admin_login_attempts where ip_digest = p_ip_digest;
    return true;
  end if;

  insert into public.admin_login_attempts (ip_digest) values (p_ip_digest) on conflict (ip_digest) do nothing;
  select * into attempt_row from public.admin_login_attempts where ip_digest = p_ip_digest for update;
  if attempt_row.locked_until is not null and attempt_row.locked_until > now() then return false; end if;

  if attempt_row.window_started_at < now() - interval '15 minutes' then
    update public.admin_login_attempts
      set attempts = 0, window_started_at = now(), locked_until = null, updated_at = now()
      where ip_digest = p_ip_digest
      returning * into attempt_row;
  end if;

  if attempt_row.attempts >= 5 then
    update public.admin_login_attempts
      set locked_until = coalesce(locked_until, now() + interval '15 minutes'), updated_at = now()
      where ip_digest = p_ip_digest;
    return false;
  end if;

  update public.admin_login_attempts
    set attempts = attempts + 1,
        locked_until = case when attempts + 1 >= 5 then now() + interval '15 minutes' else null end,
        updated_at = now()
    where ip_digest = p_ip_digest;
  return true;
end;
$$;

create or replace function public.create_admin_session(p_session_id_hash text, p_expires_at timestamptz)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_session_id_hash is null or p_session_id_hash !~ '^[0-9a-f]{64}$'
     or p_expires_at is null or p_expires_at <= now()
     or p_expires_at > now() + interval '8 hours 1 minute' then
    raise exception 'INVALID_ADMIN_SESSION';
  end if;
  delete from public.admin_sessions
    where expires_at <= now() or revoked_at < now() - interval '7 days';
  insert into public.admin_sessions (session_id_hash, expires_at)
  values (p_session_id_hash, p_expires_at);
end;
$$;

create or replace function public.admin_session_is_valid(p_session_id_hash text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_session_id_hash is null or p_session_id_hash !~ '^[0-9a-f]{64}$' then return false; end if;
  return exists (
    select 1 from public.admin_sessions
    where session_id_hash = p_session_id_hash
      and expires_at > now()
      and revoked_at is null
  );
end;
$$;

create or replace function public.revoke_admin_session(p_session_id_hash text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_session_id_hash is null or p_session_id_hash !~ '^[0-9a-f]{64}$' then return; end if;
  update public.admin_sessions set revoked_at = now()
    where session_id_hash = p_session_id_hash and revoked_at is null;
end;
$$;

create or replace function public.allow_storefront_order(p_ip_digest text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare attempt_row public.storefront_order_rate_limits%rowtype;
begin
  if p_ip_digest !~ '^[0-9a-f]{64}$' then raise exception 'INVALID_ORDER_RATE_LIMIT_INPUT'; end if;
  delete from public.storefront_order_rate_limits where updated_at < now() - interval '7 days';
  insert into public.storefront_order_rate_limits (ip_digest) values (p_ip_digest) on conflict (ip_digest) do nothing;
  select * into attempt_row from public.storefront_order_rate_limits where ip_digest = p_ip_digest for update;
  if attempt_row.window_started_at < now() - interval '1 hour' then
    update public.storefront_order_rate_limits
      set attempts = 0, window_started_at = now(), updated_at = now()
      where ip_digest = p_ip_digest
      returning * into attempt_row;
  end if;
  if attempt_row.attempts >= 20 then return false; end if;
  update public.storefront_order_rate_limits
    set attempts = attempts + 1, updated_at = now()
    where ip_digest = p_ip_digest;
  return true;
end;
$$;

alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_events enable row level security;
alter table public.order_admin_adjustments enable row level security;
alter table public.payment_attempts enable row level security;
alter table public.admin_login_attempts enable row level security;
alter table public.admin_sessions enable row level security;
alter table public.storefront_order_rate_limits enable row level security;

revoke all on public.products, public.orders, public.order_items, public.order_events, public.order_admin_adjustments, public.payment_attempts, public.admin_login_attempts, public.admin_sessions, public.storefront_order_rate_limits from public, anon, authenticated, service_role;
revoke all on function public.create_storefront_order(text, uuid, text, text, text, text, text, text, boolean, jsonb) from public, anon, authenticated;
revoke all on function public.admin_update_order(uuid, text, bigint, text, text) from public, anon, authenticated;
revoke all on function public.admin_update_inventory(text, integer) from public, anon, authenticated;
revoke all on function public.admin_adjust_confirmed_delivery_fee(uuid, bigint, text) from public, anon, authenticated;
revoke all on function public.admin_login_rate_limit(text, text) from public, anon, authenticated;
revoke all on function public.create_admin_session(text, timestamptz) from public, anon, authenticated;
revoke all on function public.admin_session_is_valid(text) from public, anon, authenticated;
revoke all on function public.revoke_admin_session(text) from public, anon, authenticated;
revoke all on function public.allow_storefront_order(text) from public, anon, authenticated;
grant select on public.products to service_role;
grant select, insert, update on public.orders to service_role;
grant select, insert on public.order_items, public.order_events, public.payment_attempts to service_role;
grant select, insert on public.order_admin_adjustments to service_role;
grant execute on function public.create_storefront_order(text, uuid, text, text, text, text, text, text, boolean, jsonb) to service_role;
grant execute on function public.admin_update_order(uuid, text, bigint, text, text) to service_role;
grant execute on function public.admin_update_inventory(text, integer) to service_role;
grant execute on function public.admin_adjust_confirmed_delivery_fee(uuid, bigint, text) to service_role;
grant execute on function public.admin_login_rate_limit(text, text) to service_role;
grant execute on function public.create_admin_session(text, timestamptz) to service_role;
grant execute on function public.admin_session_is_valid(text) to service_role;
grant execute on function public.revoke_admin_session(text) to service_role;
grant execute on function public.allow_storefront_order(text) to service_role;
