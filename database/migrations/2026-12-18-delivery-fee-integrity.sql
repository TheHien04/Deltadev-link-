-- Apply after database/schema.sql to lock confirmed delivery fees, preserve an audited correction path,
-- enforce payment state transitions, and record each order change in the customer timeline.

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
create index if not exists order_admin_adjustments_order_created_idx
  on public.order_admin_adjustments (order_id, created_at desc);
alter table public.order_admin_adjustments enable row level security;
revoke all on public.order_admin_adjustments from public, anon, authenticated, service_role;
grant select, insert on public.order_admin_adjustments to service_role;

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

revoke all on function public.admin_update_order(uuid, text, bigint, text, text) from public, anon, authenticated;
revoke all on function public.admin_adjust_confirmed_delivery_fee(uuid, bigint, text) from public, anon, authenticated;
grant execute on function public.admin_update_order(uuid, text, bigint, text, text) to service_role;
grant execute on function public.admin_adjust_confirmed_delivery_fee(uuid, bigint, text) to service_role;
