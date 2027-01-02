create table if not exists public.store_products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null,
  category text not null check (category in ('Skin', 'Hair', 'Laser')),
  price numeric(12,2) not null check (price >= 0),
  discount_percent numeric(5,2) not null default 0 check (discount_percent >= 0 and discount_percent <= 100),
  stock integer not null default 0 check (stock >= 0),
  images text[] not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.store_customers (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  email text not null,
  phone text,
  created_at timestamptz not null default now()
);

create table if not exists public.store_addresses (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.store_customers(id) on delete cascade,
  label text not null default 'Home',
  name text not null,
  phone text not null,
  email text not null,
  address text not null,
  pin_code text not null check (pin_code ~ '^3[0-9]{5}$'),
  state text not null default 'Gujarat',
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.store_wishlist (
  customer_id uuid not null references public.store_customers(id) on delete cascade,
  product_id uuid not null references public.store_products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (customer_id, product_id)
);

create table if not exists public.store_coupons (
  code text primary key,
  type text not null check (type in ('percent', 'fixed')),
  value numeric(12,2) not null check (value >= 0),
  min_order numeric(12,2) not null default 0,
  max_discount numeric(12,2),
  expires_at timestamptz,
  active boolean not null default true
);

create table if not exists public.store_orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.store_customers(id),
  invoice_number text not null unique,
  customer_name text not null,
  customer_phone text not null,
  customer_email text not null,
  delivery_address text not null,
  pin_code text not null check (pin_code ~ '^3[0-9]{5}$'),
  state text not null default 'Gujarat',
  subtotal numeric(12,2) not null,
  discount_amount numeric(12,2) not null default 0,
  delivery_charge numeric(12,2) not null,
  total numeric(12,2) not null,
  coupon_code text,
  payment_method text not null default 'cod' check (payment_method in ('cod', 'upi')),
  payment_status text not null default 'pending' check (payment_status in ('pending', 'verified', 'failed')),
  status text not null default 'Pending' check (status in ('Pending', 'Confirmed', 'Packed', 'Shipped', 'Delivered', 'Cancelled', 'Refunded')),
  created_at timestamptz not null default now()
);

create table if not exists public.store_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.store_orders(id) on delete cascade,
  product_id uuid not null references public.store_products(id),
  name text not null,
  price numeric(12,2) not null,
  discount_percent numeric(5,2) not null,
  quantity integer not null check (quantity > 0)
);

alter table public.store_products enable row level security;
alter table public.store_customers enable row level security;
alter table public.store_addresses enable row level security;
alter table public.store_wishlist enable row level security;
alter table public.store_coupons enable row level security;
alter table public.store_orders enable row level security;
alter table public.store_order_items enable row level security;

create or replace function public.handle_new_store_customer()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.store_customers (id, name, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', 'Customer'),
    coalesce(new.email, '')
  )
  on conflict (id) do update
  set name = excluded.name,
      email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_store_customer on auth.users;
create trigger on_auth_user_created_store_customer
after insert on auth.users
for each row execute function public.handle_new_store_customer();

drop policy if exists "Public can read active products" on public.store_products;
create policy "Public can read active products" on public.store_products
for select using (active = true);

drop policy if exists "Customers manage own profile" on public.store_customers;
create policy "Customers manage own profile" on public.store_customers
for all using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "Customers manage own addresses" on public.store_addresses;
create policy "Customers manage own addresses" on public.store_addresses
for all using (auth.uid() = customer_id) with check (auth.uid() = customer_id);

drop policy if exists "Customers manage own wishlist" on public.store_wishlist;
create policy "Customers manage own wishlist" on public.store_wishlist
for all using (auth.uid() = customer_id) with check (auth.uid() = customer_id);

drop policy if exists "Customers read own orders" on public.store_orders;
create policy "Customers read own orders" on public.store_orders
for select using (auth.uid() = customer_id);

drop policy if exists "Customers read own order items" on public.store_order_items;
create policy "Customers read own order items" on public.store_order_items
for select using (
  exists (
    select 1 from public.store_orders
    where store_orders.id = store_order_items.order_id
      and store_orders.customer_id = auth.uid()
  )
);

create or replace function public.place_store_order(
  p_customer_name text,
  p_customer_phone text,
  p_customer_email text,
  p_delivery_address text,
  p_pin_code text,
  p_items jsonb,
  p_coupon_code text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer_id uuid;
  v_item jsonb;
  v_product public.store_products%rowtype;
  v_quantity integer;
  v_subtotal numeric(12,2) := 0;
  v_discount numeric(12,2) := 0;
  v_coupon public.store_coupons%rowtype;
  v_delivery numeric(12,2);
  v_total numeric(12,2);
  v_order_id uuid;
begin
  v_customer_id := auth.uid();
  if v_customer_id is null then
    raise exception 'Sign in to place an order';
  end if;
  if p_pin_code !~ '^3[0-9]{5}$' then
    raise exception 'Delivery is available within Gujarat only';
  end if;
  if coalesce(jsonb_array_length(p_items), 0) = 0 then
    raise exception 'Cart is empty';
  end if;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_quantity := (v_item->>'quantity')::integer;
    select * into v_product from public.store_products
    where id = (v_item->>'product_id')::uuid and active = true
    for update;
    if v_product.id is null then
      raise exception 'Product unavailable';
    end if;
    if v_quantity < 1 or v_product.stock < v_quantity then
      raise exception 'Insufficient stock for %', v_product.name;
    end if;
    v_subtotal := v_subtotal + (v_product.price * (1 - v_product.discount_percent / 100) * v_quantity);
  end loop;

  if p_coupon_code is not null then
    select * into v_coupon from public.store_coupons
    where code = upper(p_coupon_code) and active = true
      and (expires_at is null or expires_at >= now());
    if v_coupon.code is not null and v_subtotal >= v_coupon.min_order then
      v_discount := case
        when v_coupon.type = 'percent' then v_subtotal * v_coupon.value / 100
        else v_coupon.value
      end;
      if v_coupon.max_discount is not null then
        v_discount := least(v_discount, v_coupon.max_discount);
      end if;
      v_discount := least(v_discount, v_subtotal);
    end if;
  end if;

  v_delivery := case when v_subtotal >= 999 then 0 else 79 end;
  v_total := round(v_subtotal - v_discount + v_delivery, 2);
  insert into public.store_orders (
    customer_id, invoice_number, customer_name, customer_phone,
    customer_email, delivery_address, pin_code, state,
    subtotal, discount_amount, delivery_charge, total, coupon_code
  ) values (
    v_customer_id,
    'RC-' || extract(year from now())::text || '-' || upper(substr(md5(random()::text), 1, 8)),
    p_customer_name, p_customer_phone, p_customer_email,
    p_delivery_address, p_pin_code, 'Gujarat',
    v_subtotal, v_discount, v_delivery, v_total, upper(p_coupon_code)
  ) returning id into v_order_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_quantity := (v_item->>'quantity')::integer;
    select * into v_product from public.store_products
    where id = (v_item->>'product_id')::uuid and active = true
    for update;
    insert into public.store_order_items (
      order_id, product_id, name, price, discount_percent, quantity
    ) values (
      v_order_id, v_product.id, v_product.name,
      v_product.price, v_product.discount_percent, v_quantity
    );
    update public.store_products set stock = stock - v_quantity
    where id = v_product.id;
  end loop;
  return v_order_id;
end;
$$;

revoke all on function public.place_store_order(text, text, text, text, text, jsonb, text) from public;
grant execute on function public.place_store_order(text, text, text, text, text, jsonb, text) to authenticated;
